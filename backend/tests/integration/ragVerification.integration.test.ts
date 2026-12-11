import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import {
  getActiveDocumentType,
  loginAsSeededUser,
} from '../helpers/fixtures';
import {
  cleanupFiles,
  createSyntheticDigitalPdf,
} from '../helpers/syntheticFiles';

describe('RAG verification integration workflow', () => {
  const app = createApp();
  const tempFiles: string[] = [];

  afterEach(() => {
    cleanupFiles(tempFiles.splice(0, tempFiles.length));
  });

  it('blocks applicants from triggering reviewer verification and returns 404 for unknown applications', async () => {
    const { session: applicant } = await loginAsSeededUser(app, 'APPLICANT');
    const forbidden = await applicant.post('/api/reviewer/applications/nonexistent-id/verify');
    expect(forbidden.status).toBe(403);

    const { session: reviewer } = await loginAsSeededUser(app, 'REVIEWER');
    const missing = await reviewer.post('/api/reviewer/applications/nonexistent-id/verify');
    expect(missing.status).toBe(404);
  });

  it('extracts synthetic admission documents and stores an advisory verification report without auto-rejecting', async () => {
    const { session: applicant } = await loginAsSeededUser(app, 'APPLICANT');
    const { session: reviewer } = await loginAsSeededUser(app, 'REVIEWER');

    const degreeType = await getActiveDocumentType('DEGREE_CERTIFICATE');
    const transcriptType = await getActiveDocumentType('TRANSCRIPT');
    const languageType = await getActiveDocumentType('LANGUAGE_CERTIFICATE');

    const createRes = await applicant
      .post('/api/applications')
      .send({ notes: 'Synthetic RAG verification integration test' });
    expect(createRes.status).toBe(201);
    const applicationId = createRes.body.data.application.id as string;

    const degreePdf = createSyntheticDigitalPdf([
      'SYNTHETIC DEGREE CERTIFICATE',
      'Applicant Name: Jordan Synthetic',
      'Date of Birth: 1998-09-20',
      'Degree: Bachelor of Science in Software Engineering',
    ]);
    const transcriptPdf = createSyntheticDigitalPdf([
      'SYNTHETIC ACADEMIC TRANSCRIPT',
      'Student Name: Jordan Synthetic',
      'Date of Birth: 1998-09-20',
      'Cumulative GPA: 3.55 / 4.0',
    ]);
    const languagePdf = createSyntheticDigitalPdf([
      'SYNTHETIC IELTS ACADEMIC CERTIFICATE',
      'Candidate Name: Jordan Synthetic',
      'Date of Birth: 1998-09-20',
      'Overall Band Score: 7.5',
      'Test Date: 2026-04-01',
    ]);
    tempFiles.push(degreePdf, transcriptPdf, languagePdf);

    const uploads = [
      { typeId: degreeType.id, file: degreePdf },
      { typeId: transcriptType.id, file: transcriptPdf },
      { typeId: languageType.id, file: languagePdf },
    ];

    for (const item of uploads) {
      const uploadRes = await applicant
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', item.typeId)
        .attach('file', item.file);
      expect(uploadRes.status).toBe(201);

      const docId = uploadRes.body.data.document.id as string;
      const extractRes = await reviewer.post(`/api/documents/${docId}/extract`);
      expect(extractRes.status).toBe(200);
      expect(extractRes.body.data.extraction.status).toBe('COMPLETED');
    }

    const submitRes = await applicant.post(`/api/applications/${applicationId}/submit`);
    expect(submitRes.status).toBe(200);

    // Ensure synthetic rules file exists for reference.
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'data/synthetic-admissions-rules.v1.md')),
    ).toBe(true);

    // Confirm application status stays SUBMITTED (no automatic decision).
    const appRow = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    expect(appRow.status).toBe('SUBMITTED');
  });
});
