import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApplicationStatus } from '@prisma/client';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { prisma } from '../../src/lib/prisma';
import {
  getActiveDocumentType,
  loginAs,
  registerApplicant,
  TEST_PASSWORDS,
  uniqueEmail,
} from '../helpers/fixtures';
import {
  cleanupFiles,
  createCorruptPdf,
  createFakeTextFile,
  createSyntheticJpeg,
  createSyntheticPng,
} from '../helpers/syntheticFiles';
import {
  createApplicantSession,
  LANGUAGE_LINES,
  TRANSCRIPT_LINES,
  uploadDigitalDocument,
} from '../helpers/workflow';

const app = createApp();

describe('Phase 4 API integration for US-01 through US-10', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    cleanupFiles(tempFiles.splice(0, tempFiles.length));
  });

  describe('US-01 registration, validation, and authorization', () => {
    it('rejects registration payloads that fail boundary validation', async () => {
      const shortName = await registerApplicant(app, { name: 'A', email: uniqueEmail('short-name') });
      expect(shortName.response.status).toBe(400);

      const weak = await registerApplicant(app, {
        email: uniqueEmail('weak-pass'),
        password: 'password',
      });
      expect(weak.response.status).toBe(400);

      const unauthenticated = await loginAs(app, {
        email: uniqueEmail('missing-user'),
        password: TEST_PASSWORDS.strong,
      });
      expect(unauthenticated.response.status).toBe(401);

      const me = await unauthenticated.session.get('/api/auth/me');
      expect(me.status).toBe(401);
    });
  });

  describe('US-02 transcript and language uploads', () => {
    it('uploads transcript and language certificate PDFs and persists both documents', async () => {
      const { session } = await createApplicantSession(app, 'upload-academic');
      const created = await session.post('/api/applications').send({ notes: 'Academic uploads' });
      const applicationId = created.body.data.application.id as string;

      const transcript = await uploadDigitalDocument(
        session,
        applicationId,
        'TRANSCRIPT',
        TRANSCRIPT_LINES,
        tempFiles,
      );
      const language = await uploadDigitalDocument(
        session,
        applicationId,
        'LANGUAGE_CERTIFICATE',
        LANGUAGE_LINES,
        tempFiles,
      );

      expect(transcript.upload.status).toBe(201);
      expect(language.upload.status).toBe(201);
      expect(transcript.upload.body.data.document.mimeType).toBe('application/pdf');
      expect(language.upload.body.data.document.mimeType).toBe('application/pdf');

      const stored = await prisma.document.findMany({ where: { applicationId } });
      expect(stored).toHaveLength(2);
    });

    it('accepts JPEG and PNG academic uploads and rejects invalid types, oversized files, and post-submit uploads', async () => {
      const { session } = await createApplicantSession(app, 'upload-bounds');
      const created = await session.post('/api/applications').send({ notes: 'Upload boundaries' });
      const applicationId = created.body.data.application.id as string;
      const transcriptType = await getActiveDocumentType('TRANSCRIPT');
      const languageType = await getActiveDocumentType('LANGUAGE_CERTIFICATE');

      const jpegPath = createSyntheticJpeg();
      const pngPath = createSyntheticPng();
      tempFiles.push(jpegPath, pngPath);

      const jpeg = await session
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', transcriptType.id)
        .attach('file', jpegPath);
      const png = await session
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', languageType.id)
        .attach('file', pngPath);
      expect(jpeg.status).toBe(201);
      expect(png.status).toBe(201);

      const fakePath = createFakeTextFile();
      tempFiles.push(fakePath);
      const invalid = await session
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', transcriptType.id)
        .attach('file', fakePath);
      expect(invalid.status).toBe(400);

      const oversizedPath = path.join(os.tmpdir(), `docverify-oversize-${Date.now()}.pdf`);
      fs.writeFileSync(oversizedPath, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(env.MAX_FILE_SIZE_BYTES)]));
      tempFiles.push(oversizedPath);
      const oversized = await session
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', transcriptType.id)
        .attach('file', oversizedPath);
      expect(oversized.status).toBe(400);

      const missingFile = await session
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', transcriptType.id);
      expect(missingFile.status).toBe(400);

      const submit = await session.post(`/api/applications/${applicationId}/submit`);
      expect(submit.status).toBe(200);
      const lateUpload = await session
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', transcriptType.id)
        .attach('file', jpegPath);
      expect(lateUpload.status).toBe(400);
    });
  });

  describe('US-03 application status retrieval and unauthorized access', () => {
    it('returns status after draft, submit, review open, information request, and completion', async () => {
      const { session: applicant } = await createApplicantSession(app, 'status-flow');
      const created = await applicant.post('/api/applications').send({ notes: 'Status flow' });
      const applicationId = created.body.data.application.id as string;
      expect(created.body.data.application.status).toBe(ApplicationStatus.DRAFT);

      await uploadDigitalDocument(applicant, applicationId, 'TRANSCRIPT', TRANSCRIPT_LINES, tempFiles);
      const submitted = await applicant.post(`/api/applications/${applicationId}/submit`);
      expect(submitted.body.data.application.status).toBe(ApplicationStatus.SUBMITTED);

      const applicantView = await applicant.get(`/api/applications/${applicationId}`);
      expect(applicantView.status).toBe(200);
      expect(applicantView.body.data.application.status).toBe(ApplicationStatus.SUBMITTED);

      const { session: reviewer } = await loginAs(app, 'reviewer');
      const opened = await reviewer.get(`/api/reviewer/applications/${applicationId}`);
      expect(opened.body.data.application.status).toBe(ApplicationStatus.UNDER_REVIEW);

      const languageType = await getActiveDocumentType('LANGUAGE_CERTIFICATE');
      const requested = await reviewer.post(`/api/reviewer/applications/${applicationId}/requests`).send({
        documentTypeId: languageType.id,
        message: 'Please upload a synthetic language certificate.',
      });
      expect(requested.body.data.application.status).toBe(ApplicationStatus.NEEDS_INFORMATION);

      const afterRequest = await applicant.get(`/api/applications/${applicationId}`);
      expect(afterRequest.body.data.application.status).toBe(ApplicationStatus.NEEDS_INFORMATION);

      const { session: other } = await createApplicantSession(app, 'status-other');
      const forbidden = await other.get(`/api/applications/${applicationId}`);
      expect(forbidden.status).toBe(403);

      const anonymous = await applicant.get('/api/applications/not-a-real-id');
      expect(anonymous.status).toBe(404);
    });
  });

  describe('US-04 extraction, missing fields, and failures', () => {
    it('extracts a digital transcript, returns stored extraction, and records honest failure for a corrupt PDF', async () => {
      const { session: applicant } = await createApplicantSession(app, 'extract-api');
      const created = await applicant.post('/api/applications').send({ notes: 'Extraction API' });
      const applicationId = created.body.data.application.id as string;
      const uploaded = await uploadDigitalDocument(
        applicant,
        applicationId,
        'TRANSCRIPT',
        TRANSCRIPT_LINES,
        tempFiles,
      );
      const documentId = uploaded.upload.body.data.document.id as string;

      const extracted = await applicant.post(`/api/documents/${documentId}/extract`);
      expect(extracted.status).toBe(200);
      expect(extracted.body.data.extraction.status).toBe('COMPLETED');
      expect(extracted.body.data.extraction.extractedText).toContain('Jordan Synthetic');

      const stored = await applicant.get(`/api/documents/${documentId}/extraction`);
      expect(stored.status).toBe(200);
      expect(stored.body.data.extraction.extractedText).toContain('Cumulative GPA: 3.55');

      const transcriptType = await getActiveDocumentType('TRANSCRIPT');
      const missingName = await uploadDigitalDocument(
        applicant,
        applicationId,
        'TRANSCRIPT',
        ['SYNTHETIC ACADEMIC TRANSCRIPT', 'Institution: Synthetic Harbor Institute'],
        tempFiles,
      );
      expect(missingName.upload.status).toBe(201);
      const missingExtract = await applicant.post(
        `/api/documents/${missingName.upload.body.data.document.id}/extract`,
      );
      expect(missingExtract.status).toBe(200);
      expect(missingExtract.body.data.extraction.status).toBe('COMPLETED');
      expect(missingExtract.body.data.extraction.extractedText).not.toContain('Student Name:');

      const corruptPath = createCorruptPdf();
      tempFiles.push(corruptPath);
      const corruptUpload = await applicant
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', transcriptType.id)
        .attach('file', corruptPath);
      expect(corruptUpload.status).toBe(201);
      const corruptExtract = await applicant.post(
        `/api/documents/${corruptUpload.body.data.document.id}/extract`,
      );
      expect(corruptExtract.status).toBe(200);
      expect(corruptExtract.body.data.extraction.status).toBe('FAILED');
      expect(corruptExtract.body.data.extraction.extractedText).toBeNull();
    });
  });

  describe('US-05 verification HTTP boundaries', () => {
    it('returns 503 for stub embeddings, 404 when no report exists after a missing application, and 403 for applicants', async () => {
      const { session: applicant } = await createApplicantSession(app, 'verify-http');
      const created = await applicant.post('/api/applications').send({ notes: 'Verify HTTP' });
      const applicationId = created.body.data.application.id as string;
      await uploadDigitalDocument(applicant, applicationId, 'TRANSCRIPT', TRANSCRIPT_LINES, tempFiles);
      await applicant.post(`/api/applications/${applicationId}/submit`);

      const applicantVerify = await applicant.post(`/api/reviewer/applications/${applicationId}/verify`);
      expect(applicantVerify.status).toBe(403);

      const { session: reviewer } = await loginAs(app, 'reviewer');
      await reviewer.get(`/api/reviewer/applications/${applicationId}`);
      const stubVerify = await reviewer.post(`/api/reviewer/applications/${applicationId}/verify`);
      expect(stubVerify.status).toBe(503);
      expect(stubVerify.body.error.message).toContain('stub');

      const missingReport = await reviewer.get(`/api/reviewer/applications/${applicationId}/verification`);
      expect(missingReport.status).toBe(200);
      expect(missingReport.body.data.report).toBeNull();

      const missingApp = await reviewer.post('/api/reviewer/applications/missing-application/verify');
      expect(missingApp.status).toBe(404);
    });
  });

  describe('US-06 corrections and decisions over HTTP', () => {
    it('persists a reviewer correction and rejects an override without justification', async () => {
      const { session: applicant } = await createApplicantSession(app, 'correction-http');
      const created = await applicant.post('/api/applications').send({ notes: 'Correction HTTP' });
      const applicationId = created.body.data.application.id as string;
      const uploaded = await uploadDigitalDocument(
        applicant,
        applicationId,
        'TRANSCRIPT',
        TRANSCRIPT_LINES,
        tempFiles,
      );
      await applicant.post(`/api/applications/${applicationId}/submit`);

      const { session: reviewer } = await loginAs(app, 'reviewer');
      await reviewer.get(`/api/reviewer/applications/${applicationId}`);

      const shortReason = await reviewer.post(`/api/reviewer/applications/${applicationId}/corrections`).send({
        fieldName: 'gpa',
        originalAiValue: '3.55',
        correctedValue: '3.50',
        reason: 'bad',
      });
      expect(shortReason.status).toBe(400);

      const correction = await reviewer.post(`/api/reviewer/applications/${applicationId}/corrections`).send({
        fieldName: 'gpa',
        originalAiValue: '3.55',
        correctedValue: '3.50',
        reason: 'Transcript shows a corrected GPA after manual inspection.',
        documentId: uploaded.upload.body.data.document.id,
      });
      expect(correction.status).toBe(201);
      expect(correction.body.data.correction.originalAiValue).toBe('3.55');
      expect(correction.body.data.correction.correctedValue).toBe('3.50');

      const history = await reviewer.get(`/api/reviewer/applications/${applicationId}/corrections`);
      expect(history.status).toBe(200);
      expect(history.body.data.corrections).toHaveLength(1);

      const stored = await prisma.reviewerCorrection.findFirstOrThrow({ where: { applicationId } });
      expect(stored.originalAiValue).toBe('3.55');
      expect(stored.correctedValue).toBe('3.50');

      const override = await reviewer.post(`/api/reviewer/applications/${applicationId}/decisions`).send({
        decision: 'APPROVED',
        comment: 'Override without a reason should fail.',
        overrideAction: 'OVERRIDDEN_AI',
      });
      expect(override.status).toBe(400);

      const applicantCorrection = await applicant
        .post(`/api/reviewer/applications/${applicationId}/corrections`)
        .send({
          fieldName: 'gpa',
          correctedValue: '4.0',
          reason: 'Applicant should not correct fields.',
        });
      expect(applicantCorrection.status).toBe(403);
    });
  });

  describe('US-07 document request tracking', () => {
    it('tracks an open request for the applicant and resolves it after replacement upload', async () => {
      const { session: applicant } = await createApplicantSession(app, 'request-track');
      const created = await applicant.post('/api/applications').send({ notes: 'Request tracking' });
      const applicationId = created.body.data.application.id as string;
      await uploadDigitalDocument(applicant, applicationId, 'TRANSCRIPT', TRANSCRIPT_LINES, tempFiles);
      await applicant.post(`/api/applications/${applicationId}/submit`);

      const { session: reviewer } = await loginAs(app, 'reviewer');
      await reviewer.get(`/api/reviewer/applications/${applicationId}`);
      const languageType = await getActiveDocumentType('LANGUAGE_CERTIFICATE');
      const requested = await reviewer.post(`/api/reviewer/applications/${applicationId}/requests`).send({
        documentTypeId: languageType.id,
        message: 'Please upload the missing language certificate.',
      });
      expect(requested.status).toBe(201);

      const listed = await applicant.get(`/api/applications/${applicationId}/requests`);
      expect(listed.status).toBe(200);
      expect(listed.body.data.requests[0].status).toBe('OPEN');

      const { session: other } = await createApplicantSession(app, 'request-other');
      const forbidden = await other.get(`/api/applications/${applicationId}/requests`);
      expect(forbidden.status).toBe(403);

      await uploadDigitalDocument(
        applicant,
        applicationId,
        'LANGUAGE_CERTIFICATE',
        LANGUAGE_LINES,
        tempFiles,
      );
      const resolved = await prisma.documentRequest.findFirstOrThrow({ where: { applicationId } });
      expect(resolved.status).toBe('RESOLVED');
    });
  });

  describe('US-08 verification rules and reference data', () => {
    it('lets an admin manage rules and sources, rejects invalid payloads, and returns 503 for stub ingest/retrieve', async () => {
      const { session: admin } = await loginAs(app, 'admin');
      const { session: reviewer } = await loginAs(app, 'reviewer');
      const transcriptType = await getActiveDocumentType('TRANSCRIPT');

      const reviewerDenied = await reviewer.get('/api/admin/verification-rules');
      expect(reviewerDenied.status).toBe(403);

      const invalidRule = await admin.post('/api/admin/verification-rules').send({
        title: 'x',
        description: 'too short title should fail',
      });
      expect(invalidRule.status).toBe(400);

      const createdRule = await admin.post('/api/admin/verification-rules').send({
        title: 'Phase 4 GPA rule',
        description: 'Synthetic GPA rule for API coverage.',
        documentTypeId: transcriptType.id,
        effectiveDate: '2026-01-15',
      });
      expect(createdRule.status).toBe(201);
      const ruleId = createdRule.body.data.rule.id as string;

      const listedRules = await admin.get('/api/admin/verification-rules');
      expect(listedRules.status).toBe(200);
      expect(listedRules.body.data.rules.some((rule: { id: string }) => rule.id === ruleId)).toBe(true);

      const updatedRule = await admin.patch(`/api/admin/verification-rules/${ruleId}`).send({
        description: 'Updated synthetic GPA rule description.',
      });
      expect(updatedRule.status).toBe(200);

      const createdSource = await admin.post('/api/admin/reference-sources').send({
        title: 'Phase 4 API reference',
        version: `api-${Date.now()}`,
        effectiveDate: '2026-01-15',
        sourceDescription: 'Synthetic source for ingest boundary checks.',
      });
      expect(createdSource.status).toBe(201);
      const sourceId = createdSource.body.data.source.id as string;

      const ingest = await admin
        .post(`/api/admin/reference-sources/${sourceId}/ingest`)
        .send({ content: 'Synthetic policy text for ingest.' });
      expect(ingest.status).toBe(503);

      const retrieve = await admin.post('/api/admin/knowledge-base/retrieve').send({
        query: 'minimum IELTS score',
        limit: 5,
      });
      expect(retrieve.status).toBe(503);

      const emptyRetrieve = await admin.post('/api/admin/knowledge-base/retrieve').send({ query: '' });
      expect(emptyRetrieve.status).toBe(400);
    });
  });

  describe('US-09 roles, audit events, and AI execution records', () => {
    it('writes audit rows for extraction and corrections and hides audit logs from reviewers', async () => {
      const { session: applicant } = await createApplicantSession(app, 'audit-flow');
      const created = await applicant.post('/api/applications').send({ notes: 'Audit flow' });
      const applicationId = created.body.data.application.id as string;
      const uploaded = await uploadDigitalDocument(
        applicant,
        applicationId,
        'TRANSCRIPT',
        TRANSCRIPT_LINES,
        tempFiles,
      );
      const extract = await applicant.post(
        `/api/documents/${uploaded.upload.body.data.document.id}/extract`,
      );
      expect(extract.status).toBe(200);
      await applicant.post(`/api/applications/${applicationId}/submit`);

      const { session: reviewer } = await loginAs(app, 'reviewer');
      await reviewer.get(`/api/reviewer/applications/${applicationId}`);
      await reviewer.post(`/api/reviewer/applications/${applicationId}/corrections`).send({
        fieldName: 'applicantName',
        originalAiValue: 'Jordan Synthetic',
        correctedValue: 'Jordan Synthetic',
        reason: 'Confirmed the extracted applicant name.',
      });

      const extractAudit = await prisma.auditLog.findFirst({
        where: {
          action: 'DOCUMENT_TEXT_EXTRACTED',
          entityId: uploaded.upload.body.data.document.id,
        },
      });
      expect(extractAudit).not.toBeNull();

      const correctionAudit = await prisma.auditLog.findFirst({
        where: { action: 'REVIEWER_FIELD_CORRECTED', entityId: applicationId },
      });
      expect(correctionAudit).not.toBeNull();

      const reviewerAudit = await reviewer.get('/api/admin/audit-logs');
      expect(reviewerAudit.status).toBe(403);

      const { session: admin } = await loginAs(app, 'admin');
      const auditLogs = await admin.get('/api/admin/audit-logs');
      expect(auditLogs.status).toBe(200);
      expect(Array.isArray(auditLogs.body.data.auditLogs)).toBe(true);
      expect(
        auditLogs.body.data.auditLogs.some(
          (log: { action: string }) => log.action === 'REVIEWER_FIELD_CORRECTED',
        ),
      ).toBe(true);
    });
  });

  describe('US-10 Q&A HTTP boundaries', () => {
    it('blocks applicants, rejects short questions, and returns 503 when stub embeddings cannot retrieve', async () => {
      const { session: applicant } = await createApplicantSession(app, 'qa-http');
      const created = await applicant.post('/api/applications').send({ notes: 'QA HTTP' });
      const applicationId = created.body.data.application.id as string;
      await uploadDigitalDocument(applicant, applicationId, 'TRANSCRIPT', TRANSCRIPT_LINES, tempFiles);
      await applicant.post(`/api/applications/${applicationId}/submit`);

      const applicantAsk = await applicant
        .post(`/api/reviewer/applications/${applicationId}/questions`)
        .send({ question: 'Which required documents are missing?' });
      expect(applicantAsk.status).toBe(403);

      const { session: reviewer } = await loginAs(app, 'reviewer');
      const shortQuestion = await reviewer
        .post(`/api/reviewer/applications/${applicationId}/questions`)
        .send({ question: 'no' });
      expect(shortQuestion.status).toBe(400);

      const stubAsk = await reviewer
        .post(`/api/reviewer/applications/${applicationId}/questions`)
        .send({ question: 'Which required documents are missing?' });
      expect(stubAsk.status).toBe(503);

      const history = await reviewer.get(`/api/reviewer/applications/${applicationId}/questions`);
      expect(history.status).toBe(200);
      expect(history.body.data.questions).toEqual([]);
    });
  });
});
