import { ApplicationStatus, ReviewDecision, UserRole } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import * as auditService from '../../src/services/auditService';
import * as authzService from '../../src/services/authorizationService';
import {
  createReviewerCorrection,
  getCitedReferenceSource,
  listReviewerCorrections,
  recordReviewDecision,
} from '../../src/services/reviewerService';
import {
  createReviewerCorrectionSchema,
  recordDecisionSchema,
} from '../../src/validators/reviewerValidators';
import { authUser } from '../helpers/fixtures';

describe('Reviewer verification dashboard workflow (corrections, overrides, citations, history)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('stores reviewer field corrections while preserving the original AI value and writing audit history', async () => {
    const reviewer = authUser('rev-1', UserRole.REVIEWER, 'reviewer@docverify.test');
    jest.spyOn(authzService, 'assertCanAccessApplication').mockResolvedValue(undefined as never);
    jest.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app-1',
      status: ApplicationStatus.UNDER_REVIEW,
    } as never);

    const createSpy = jest.spyOn(prisma.reviewerCorrection, 'create').mockResolvedValue({
      id: 'corr-1',
      applicationId: 'app-1',
      verificationReportId: 'rep-1',
      documentId: 'doc-1',
      reviewerId: 'rev-1',
      fieldName: 'cumulativeGpa',
      originalAiValue: '3.40',
      correctedValue: '3.65',
      reason: 'Verified against official stamped transcript page 2',
      createdAt: new Date('2026-12-11T09:00:00.000Z'),
      reviewer: { id: 'rev-1', name: 'Test Reviewer', email: 'reviewer@docverify.test' },
    } as never);
    const auditSpy = jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);

    const parsed = createReviewerCorrectionSchema.parse({
      fieldName: 'cumulativeGpa',
      originalAiValue: '3.40',
      correctedValue: '3.65',
      reason: 'Verified against official stamped transcript page 2',
      documentId: 'doc-1',
      verificationReportId: 'rep-1',
    });

    const saved = await createReviewerCorrection(reviewer, 'app-1', parsed);

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fieldName: 'cumulativeGpa',
          originalAiValue: '3.40',
          correctedValue: '3.65',
          reason: 'Verified against official stamped transcript page 2',
        }),
      }),
    );
    expect(saved.originalAiValue).toBe('3.40');
    expect(saved.correctedValue).toBe('3.65');
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'rev-1',
        action: 'REVIEWER_FIELD_CORRECTED',
        entityType: 'Application',
        entityId: 'app-1',
        metadata: expect.objectContaining({
          originalAiValue: '3.40',
          correctedValue: '3.65',
        }),
      }),
    );
  });

  it('requires an override reason when overriding the AI suggestion and justification when linked to a report', () => {
    const missingOverrideReason = recordDecisionSchema.safeParse({
      decision: ReviewDecision.APPROVED,
      comment: 'Manual check passed after transcript review.',
      verificationReportId: 'rep-1',
      aiSuggestedStatus: 'NEEDS_REVIEW',
      overrideAction: 'OVERRIDDEN_AI',
    });
    expect(missingOverrideReason.success).toBe(false);

    const missingJustification = recordDecisionSchema.safeParse({
      decision: ReviewDecision.APPROVED,
      verificationReportId: 'rep-1',
      aiSuggestedStatus: 'PASSED',
      overrideAction: 'ACCEPTED_AI',
    });
    expect(missingJustification.success).toBe(false);

    const validOverride = recordDecisionSchema.safeParse({
      decision: ReviewDecision.APPROVED,
      comment: 'Approved after confirming official degree certificate.',
      verificationReportId: 'rep-1',
      aiSuggestedStatus: 'NEEDS_REVIEW',
      overrideAction: 'OVERRIDDEN_AI',
      overrideReason: 'Name spelling difference is a verified middle initial.',
    });
    expect(validOverride.success).toBe(true);
  });

  it('records final decision with override metadata, timestamp, and audit history', async () => {
    const reviewer = authUser('rev-1', UserRole.REVIEWER, 'reviewer@docverify.test');
    jest.spyOn(authzService, 'assertCanAccessApplication').mockResolvedValue(undefined as never);
    jest.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app-1',
      status: ApplicationStatus.UNDER_REVIEW,
    } as never);

    const reviewActionRecord = {
      id: 'ra-1',
      applicationId: 'app-1',
      reviewerId: 'rev-1',
      decision: ReviewDecision.APPROVED,
      comment: 'Verified all three synthetic documents manually.',
      verificationReportId: 'rep-1',
      aiSuggestedStatus: 'NEEDS_REVIEW',
      overrideAction: 'OVERRIDDEN_AI',
      overrideReason: 'Confirmed middle name matches passport and transcript.',
      createdAt: new Date('2026-12-11T09:15:00.000Z'),
      reviewer: { id: 'rev-1', name: 'Test Reviewer', email: 'reviewer@docverify.test' },
    };

    jest.spyOn(prisma, '$transaction').mockImplementation((async (fn: (tx: unknown) => unknown) =>
      fn({
        reviewAction: {
          create: jest.fn().mockResolvedValue(reviewActionRecord),
        },
        application: {
          update: jest.fn().mockResolvedValue({
            id: 'app-1',
            status: ApplicationStatus.COMPLETED,
            reviewActions: [reviewActionRecord],
          }),
        },
      })) as never);

    const auditSpy = jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);

    const result = await recordReviewDecision(reviewer, 'app-1', {
      decision: ReviewDecision.APPROVED,
      comment: 'Verified all three synthetic documents manually.',
      verificationReportId: 'rep-1',
      aiSuggestedStatus: 'NEEDS_REVIEW',
      overrideAction: 'OVERRIDDEN_AI',
      overrideReason: 'Confirmed middle name matches passport and transcript.',
    });

    expect(result.reviewAction.overrideAction).toBe('OVERRIDDEN_AI');
    expect(result.reviewAction.overrideReason).toContain('middle name');
    expect(result.reviewAction.createdAt).toBeInstanceOf(Date);
    expect(result.application.reviewActions).toHaveLength(1);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'REVIEW_DECISION_RECORDED',
        metadata: expect.objectContaining({
          overrideAction: 'OVERRIDDEN_AI',
          verificationReportId: 'rep-1',
          aiSuggestedStatus: 'NEEDS_REVIEW',
        }),
      }),
    );
  });

  it('opens cited admission-rule sources with chunks for reviewers and blocks applicants', async () => {
    const applicant = authUser('app-1', UserRole.APPLICANT);
    await expect(getCitedReferenceSource(applicant, 'ref-1')).rejects.toMatchObject({
      statusCode: 403,
    });

    const reviewer = authUser('rev-1', UserRole.REVIEWER);
    jest.spyOn(prisma.referenceSource, 'findUnique').mockResolvedValue({
      id: 'ref-1',
      title: 'Synthetic University Graduate Admissions Policy',
      version: '1.0.0',
      effectiveDate: new Date('2026-01-15T00:00:00.000Z'),
      chunks: [
        {
          id: 'chunk-1',
          chunkIndex: 0,
          pageNumber: 1,
          sectionTitle: 'Language Certificate Requirements',
          locationLabel: 'Page 1, Section: Language Certificate Requirements, chars 0-200',
          content: 'IELTS Academic overall band score of 6.5.',
        },
      ],
    } as never);

    const source = await getCitedReferenceSource(reviewer, 'ref-1');
    expect(source.title).toBe('Synthetic University Graduate Admissions Policy');
    expect(source.chunks).toHaveLength(1);
    expect(source.chunks[0].content).toContain('IELTS Academic');
  });

  it('lists reviewer corrections history ordered by newest first', async () => {
    const reviewer = authUser('rev-1', UserRole.REVIEWER);
    jest.spyOn(authzService, 'assertCanAccessApplication').mockResolvedValue(undefined as never);
    const findManySpy = jest.spyOn(prisma.reviewerCorrection, 'findMany').mockResolvedValue([] as never);

    await listReviewerCorrections(reviewer, 'app-1');
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { applicationId: 'app-1' },
        orderBy: { createdAt: 'desc' },
      }),
    );
  });
});
