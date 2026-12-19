import { ApplicationStatus, ReviewDecision } from '@prisma/client';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { ReviewerQaService } from '../../src/services/qa/reviewerQaService';
import { RagVerificationService } from '../../src/services/verification/ragVerificationService';
import { loginAs } from '../helpers/fixtures';
import { createOfflineKnowledgeBase, getSeededReviewerActor } from '../helpers/offlineKnowledgeBase';
import { cleanupFiles } from '../helpers/syntheticFiles';
import {
  createApplicantSession,
  DEGREE_LINES,
  LANGUAGE_LINES,
  TRANSCRIPT_LINES,
  uploadDigitalDocument,
} from '../helpers/workflow';

const app = createApp();

describe('E2E academic application workflow', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    cleanupFiles(tempFiles.splice(0, tempFiles.length));
  });

  it('registers, submits academic documents, reviews evidence, corrects a field, requests a missing document, answers questions, and records a decision', async () => {
    const { session: applicant, email } = await createApplicantSession(app, 'e2e-academic');
    const created = await applicant.post('/api/applications').send({
      notes: 'Phase 4 end-to-end academic workflow',
    });
    expect(created.status).toBe(201);
    const applicationId = created.body.data.application.id as string;
    expect(created.body.data.application.status).toBe(ApplicationStatus.DRAFT);

    const degree = await uploadDigitalDocument(
      applicant,
      applicationId,
      'DEGREE_CERTIFICATE',
      DEGREE_LINES,
      tempFiles,
    );
    const transcript = await uploadDigitalDocument(
      applicant,
      applicationId,
      'TRANSCRIPT',
      TRANSCRIPT_LINES,
      tempFiles,
    );
    expect(degree.upload.status).toBe(201);
    expect(transcript.upload.status).toBe(201);

    for (const documentId of [
      degree.upload.body.data.document.id,
      transcript.upload.body.data.document.id,
    ]) {
      const extract = await applicant.post(`/api/documents/${documentId}/extract`);
      expect(extract.status).toBe(200);
      expect(extract.body.data.extraction.status).toBe('COMPLETED');
    }

    const submitted = await applicant.post(`/api/applications/${applicationId}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.application.status).toBe(ApplicationStatus.SUBMITTED);

    const applicantStatus = await applicant.get(`/api/applications/${applicationId}`);
    expect(applicantStatus.body.data.application.status).toBe(ApplicationStatus.SUBMITTED);

    const { session: reviewer } = await loginAs(app, 'reviewer');
    const opened = await reviewer.get(`/api/reviewer/applications/${applicationId}`);
    expect(opened.status).toBe(200);
    expect(opened.body.data.application.status).toBe(ApplicationStatus.UNDER_REVIEW);
    expect(opened.body.data.application.applicant.email).toBe(email);

    const stubVerify = await reviewer.post(`/api/reviewer/applications/${applicationId}/verify`);
    expect(stubVerify.status).toBe(503);

    const { knowledgeBase } = await createOfflineKnowledgeBase();
    const reviewerActor = await getSeededReviewerActor();
    const verification = await new RagVerificationService({
      knowledgeBaseService: knowledgeBase,
    }).verifyApplication(reviewerActor, applicationId);
    expect(verification.authenticityClaimed).toBe(false);
    expect(verification.autoDecisionApplied).toBe(false);
    expect(verification.checks.some((check) => check.checkName === 'required-document-completeness')).toBe(
      true,
    );
    expect(
      verification.checks.find((check) => check.checkName === 'required-document-completeness')?.status,
    ).toBe('FAILED');

    const reportResponse = await reviewer.get(`/api/reviewer/applications/${applicationId}/verification`);
    expect(reportResponse.status).toBe(200);
    expect(reportResponse.body.data.report.id).toBe(verification.reportId);
    expect(reportResponse.body.data.report.authenticityClaimed).toBe(false);

    const afterVerify = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    expect(afterVerify.status).toBe(ApplicationStatus.UNDER_REVIEW);

    const correction = await reviewer.post(`/api/reviewer/applications/${applicationId}/corrections`).send({
      fieldName: 'gpa',
      originalAiValue: '3.55',
      correctedValue: '3.55',
      reason: 'Confirmed the extracted GPA against the transcript.',
      documentId: transcript.upload.body.data.document.id,
      verificationReportId: verification.reportId,
    });
    expect(correction.status).toBe(201);
    expect(correction.body.data.correction.originalAiValue).toBe('3.55');

    const languageTypeId = (await prisma.documentType.findUniqueOrThrow({
      where: { code: 'LANGUAGE_CERTIFICATE' },
    })).id;
    const requestDoc = await reviewer.post(`/api/reviewer/applications/${applicationId}/requests`).send({
      documentTypeId: languageTypeId,
      message: 'Please upload the missing language certificate.',
    });
    expect(requestDoc.status).toBe(201);
    expect(requestDoc.body.data.application.status).toBe(ApplicationStatus.NEEDS_INFORMATION);

    const openRequests = await applicant.get(`/api/applications/${applicationId}/requests`);
    expect(openRequests.body.data.requests[0].status).toBe('OPEN');

    const language = await uploadDigitalDocument(
      applicant,
      applicationId,
      'LANGUAGE_CERTIFICATE',
      LANGUAGE_LINES,
      tempFiles,
    );
    expect(language.upload.status).toBe(201);
    const languageExtract = await applicant.post(
      `/api/documents/${language.upload.body.data.document.id}/extract`,
    );
    expect(languageExtract.status).toBe(200);

    const resolved = await prisma.documentRequest.findFirstOrThrow({ where: { applicationId } });
    expect(resolved.status).toBe('RESOLVED');

    const stubQuestion = await reviewer
      .post(`/api/reviewer/applications/${applicationId}/questions`)
      .send({ question: 'Which required documents are missing?' });
    expect(stubQuestion.status).toBe(503);

    const qa = new ReviewerQaService({ knowledgeBaseService: knowledgeBase });
    const missingAnswer = await qa.askQuestion(
      reviewerActor,
      applicationId,
      'Which required documents are missing?',
    );
    expect(missingAnswer.insufficientEvidence).toBe(false);
    expect(missingAnswer.answer).toContain('No required admission documents are missing');

    const unsupported = await qa.askQuestion(
      reviewerActor,
      applicationId,
      'What is the campus housing lottery deadline?',
    );

    const history = await reviewer.get(`/api/reviewer/applications/${applicationId}/questions`);
    expect(history.status).toBe(200);
    expect(history.body.data.questions.length).toBe(2);

    const decision = await reviewer.post(`/api/reviewer/applications/${applicationId}/decisions`).send({
      decision: ReviewDecision.APPROVED,
      comment: 'Manual approval after document completion and review.',
      verificationReportId: verification.reportId,
      aiSuggestedStatus: verification.overallStatus,
      overrideAction: 'OVERRIDDEN_AI',
      overrideReason: 'Completeness originally failed because the language certificate was missing; the replacement was accepted.',
    });
    expect(decision.status).toBe(201);
    expect(decision.body.data.application.status).toBe(ApplicationStatus.COMPLETED);

    const completed = await applicant.get(`/api/applications/${applicationId}`);
    expect(completed.body.data.application.status).toBe(ApplicationStatus.COMPLETED);

    const { session: admin } = await loginAs(app, 'admin');
    const auditLogs = await admin.get('/api/admin/audit-logs?limit=200');
    expect(auditLogs.status).toBe(200);
    const actions = (auditLogs.body.data.auditLogs as Array<{ action: string; entityId: string | null }>).map(
      (log) => log.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        'DOCUMENT_TEXT_EXTRACTED',
        'APPLICATION_VERIFICATION_RUN',
        'REVIEWER_FIELD_CORRECTED',
        'REVIEWER_QA_ASKED',
      ]),
    );

    expect(unsupported.insufficientEvidence).toBe(true);
    expect(unsupported.answer).toContain('Cannot determine the answer');
  });
});
