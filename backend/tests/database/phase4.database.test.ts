import { ApplicationStatus, ExtractionMethod, UserRole } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import { RagVerificationService } from '../../src/services/verification/ragVerificationService';
import { ReviewerQaService } from '../../src/services/qa/reviewerQaService';
import { createOfflineKnowledgeBase, getSeededReviewerActor } from '../helpers/offlineKnowledgeBase';
import { hashPassword } from '../../src/utils/password';

describe('Phase 4 database integration', () => {
  it('enforces unique applicant emails at the database layer', async () => {
    const passwordHash = await hashPassword('SecurePass1');
    await prisma.user.create({
      data: {
        name: 'Unique Applicant',
        email: 'unique.phase4@example.test',
        passwordHash,
        role: UserRole.APPLICANT,
      },
    });

    await expect(
      prisma.user.create({
        data: {
          name: 'Duplicate Applicant',
          email: 'unique.phase4@example.test',
          passwordHash,
          role: UserRole.APPLICANT,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('persists verification reports, advisory flags, and knowledge chunks', async () => {
    const applicant = await prisma.user.findFirstOrThrow({ where: { role: UserRole.APPLICANT } });
    const reviewer = await getSeededReviewerActor();
    const transcriptType = await prisma.documentType.findUniqueOrThrow({ where: { code: 'TRANSCRIPT' } });
    const degreeType = await prisma.documentType.findUniqueOrThrow({
      where: { code: 'DEGREE_CERTIFICATE' },
    });
    const languageType = await prisma.documentType.findUniqueOrThrow({
      where: { code: 'LANGUAGE_CERTIFICATE' },
    });

    const application = await prisma.application.create({
      data: {
        applicationNumber: `APP-DB-${Date.now()}`,
        applicantId: applicant.id,
        status: ApplicationStatus.UNDER_REVIEW,
        notes: 'Database verification persistence',
      },
    });

    const docs = [
      {
        typeId: degreeType.id,
        text: 'Applicant Name: Jordan Synthetic\nDate of Birth: 1998-09-20\nDegree: Bachelor of Science in Software Engineering',
      },
      {
        typeId: transcriptType.id,
        text: 'Student Name: Jordan Synthetic\nDate of Birth: 1998-09-20\nCumulative GPA: 3.55 / 4.0',
      },
      {
        typeId: languageType.id,
        text: 'IELTS Academic\nCandidate Name: Jordan Synthetic\nOverall Band Score: 7.5\nTest Date: 2026-04-01',
      },
    ];

    for (const [index, doc] of docs.entries()) {
      const stored = await prisma.document.create({
        data: {
          applicationId: application.id,
          documentTypeId: doc.typeId,
          uploadedById: applicant.id,
          originalFilename: `db-doc-${index}.pdf`,
          storedFilename: `db-doc-${index}.pdf`,
          mimeType: 'application/pdf',
          fileSize: 128,
          storagePath: `db-doc-${index}.pdf`,
        },
      });
      await prisma.documentExtraction.create({
        data: {
          documentId: stored.id,
          status: 'COMPLETED',
          method: ExtractionMethod.PDF_EMBEDDED_TEXT,
          extractedText: doc.text,
          extractedAt: new Date(),
        },
      });
    }

    const { knowledgeBase, referenceSourceId, chunkCount } = await createOfflineKnowledgeBase();
    expect(chunkCount).toBeGreaterThan(0);
    const storedChunks = await prisma.knowledgeChunk.findMany({ where: { referenceSourceId } });
    expect(storedChunks.length).toBe(chunkCount);
    expect(storedChunks[0]?.locationLabel).toBeTruthy();

    const verification = await new RagVerificationService({ knowledgeBaseService: knowledgeBase }).verifyApplication(
      reviewer,
      application.id,
    );
    expect(verification.authenticityClaimed).toBe(false);
    expect(verification.autoDecisionApplied).toBe(false);
    expect(verification.checks.length).toBeGreaterThan(0);

    const report = await prisma.verificationReport.findUniqueOrThrow({
      where: { id: verification.reportId },
    });
    expect(report.applicationId).toBe(application.id);
    expect(report.promptName).toBe('admission-requirement-verification');
    expect(report.modelName).toBeTruthy();

    const unchanged = await prisma.application.findUniqueOrThrow({ where: { id: application.id } });
    expect(unchanged.status).toBe(ApplicationStatus.UNDER_REVIEW);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'APPLICATION_VERIFICATION_RUN', entityId: application.id },
    });
    expect(audit).not.toBeNull();
  });

  it('persists Q&A logs with prompt metadata and insufficient-evidence flags', async () => {
    const applicant = await prisma.user.findFirstOrThrow({ where: { role: UserRole.APPLICANT } });
    const reviewer = await getSeededReviewerActor();
    const application = await prisma.application.create({
      data: {
        applicationNumber: `APP-QA-DB-${Date.now()}`,
        applicantId: applicant.id,
        status: ApplicationStatus.UNDER_REVIEW,
        notes: 'Database Q&A persistence',
      },
    });

    const { knowledgeBase } = await createOfflineKnowledgeBase();
    const qa = new ReviewerQaService({ knowledgeBaseService: knowledgeBase });
    const grounded = await qa.askQuestion(reviewer, application.id, 'What GPA requirement applies to this programme?');
    expect(grounded.insufficientEvidence).toBe(false);
    expect(grounded.citations.length).toBeGreaterThan(0);

    const unsupported = await qa.askQuestion(
      reviewer,
      application.id,
      'What is the campus housing lottery deadline?',
    );

    const logs = await prisma.reviewerQuestionLog.findMany({
      where: { applicationId: application.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs).toHaveLength(2);
    expect(logs[0]?.promptName).toBe('reviewer-question-answering');
    expect(logs[0]?.promptVersion).toBe('1.0.0');
    expect(logs[0]?.modelName).toBeTruthy();

    const audit = await prisma.auditLog.findMany({
      where: { action: 'REVIEWER_QA_ASKED', entityId: application.id },
    });
    expect(audit.length).toBe(2);

    expect(unsupported.insufficientEvidence).toBe(true);
    expect(unsupported.answer).toContain('Cannot determine the answer');
    expect(logs[1]?.insufficientEvidence).toBe(true);
  });
});
