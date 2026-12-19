import type { Express } from 'express';
import {
  agent,
  getActiveDocumentType,
  loginAs,
  registerApplicant,
  TEST_PASSWORDS,
  uniqueEmail,
} from './fixtures';
import { createSyntheticDigitalPdf, createSyntheticPdf } from './syntheticFiles';

export type TestSession = ReturnType<typeof agent>;

export const DEGREE_LINES = [
  'SYNTHETIC DEGREE CERTIFICATE',
  'Applicant Name: Jordan Synthetic',
  'Date of Birth: 1998-09-20',
  'Degree: Bachelor of Science in Software Engineering',
  'Institution: Synthetic University',
];

export const TRANSCRIPT_LINES = [
  'SYNTHETIC ACADEMIC TRANSCRIPT',
  'Student Name: Jordan Synthetic',
  'Date of Birth: 1998-09-20',
  'Institution: Synthetic Harbor Institute',
  'Cumulative GPA: 3.55 / 4.0',
  'Total ECTS: 180',
];

export const LANGUAGE_LINES = [
  'SYNTHETIC LANGUAGE PROFICIENCY CERTIFICATE',
  'IELTS Academic',
  'Candidate Name: Jordan Synthetic',
  'Date of Birth: 1998-09-20',
  'Overall Band Score: 7.5',
  'Test Date: 2026-04-01',
];

export async function createApplicantSession(app: Express, prefix: string) {
  const email = uniqueEmail(prefix);
  await registerApplicant(app, { email, name: 'Phase 4 Applicant' });
  const { session } = await loginAs(app, { email, password: TEST_PASSWORDS.strong });
  return { email, session };
}

export async function uploadDigitalDocument(
  session: TestSession,
  applicationId: string,
  documentTypeCode: 'DEGREE_CERTIFICATE' | 'TRANSCRIPT' | 'LANGUAGE_CERTIFICATE',
  lines: string[],
  tempFiles: string[],
) {
  const documentType = await getActiveDocumentType(documentTypeCode);
  const filePath = createSyntheticDigitalPdf(lines);
  tempFiles.push(filePath);
  const upload = await session
    .post(`/api/applications/${applicationId}/documents`)
    .field('documentTypeId', documentType.id)
    .attach('file', filePath);
  return { upload, documentType, filePath };
}

export function createMinimalPdfPath(tempFiles: string[]): string {
  const filePath = createSyntheticPdf();
  tempFiles.push(filePath);
  return filePath;
}
