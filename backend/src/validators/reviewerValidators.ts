import { ApplicationStatus, ReviewDecision } from '@prisma/client';
import { z } from 'zod';

export const reviewerApplicationQuerySchema = z.object({
  status: z
    .enum([
      ApplicationStatus.SUBMITTED,
      ApplicationStatus.UNDER_REVIEW,
      ApplicationStatus.NEEDS_INFORMATION,
      ApplicationStatus.COMPLETED,
    ])
    .optional(),
  q: z.string().trim().max(200).optional(),
});

export const recordDecisionSchema = z
  .object({
    decision: z.enum([
      ReviewDecision.APPROVED,
      ReviewDecision.NEEDS_INFORMATION,
      ReviewDecision.REJECTED,
    ]),
    comment: z.string().trim().max(5000, 'Comment must be at most 5000 characters').optional(),
    verificationReportId: z.string().trim().min(1).optional(),
    aiSuggestedStatus: z.string().trim().min(1).max(64).optional(),
    overrideAction: z.enum(['ACCEPTED_AI', 'OVERRIDDEN_AI']).optional(),
    overrideReason: z.string().trim().max(5000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.overrideAction === 'OVERRIDDEN_AI') {
      if (!value.overrideReason || value.overrideReason.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['overrideReason'],
          message: 'An override justification of at least 5 characters is required when overriding the AI suggestion',
        });
      }
    }

    if (value.verificationReportId && (!value.comment || value.comment.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['comment'],
        message: 'A decision justification of at least 5 characters is required',
      });
    }
  });

export const createReviewerCorrectionSchema = z
  .object({
    fieldName: z.string().trim().min(1, 'fieldName is required').max(120),
    originalAiValue: z.string().trim().max(2000).nullable().optional(),
    correctedValue: z.string().trim().min(1, 'correctedValue is required').max(2000),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a correction reason of at least 5 characters')
      .max(2000),
    documentId: z.string().trim().min(1).optional(),
    verificationReportId: z.string().trim().min(1).optional(),
  })
  .strict();

export const reviewerQuestionSchema = z
  .object({
    question: z
      .string()
      .trim()
      .min(3, 'Question must be at least 3 characters')
      .max(1000, 'Question must be at most 1000 characters'),
  })
  .strict();

export const createDocumentRequestSchema = z
  .object({
    documentTypeId: z.string().min(1, 'Document type is required'),
    message: z
      .string()
      .trim()
      .min(10, 'Provide an explanation of at least 10 characters')
      .max(5000, 'Explanation must be at most 5000 characters'),
  })
  .strict();

export const updateReviewerNotesSchema = z
  .object({
    reviewerNotes: z
      .string()
      .trim()
      .max(5000, 'Reviewer notes must be at most 5000 characters')
      .nullable(),
  })
  .strict();

export type ReviewerApplicationQuery = z.infer<typeof reviewerApplicationQuerySchema>;
export type RecordDecisionInput = z.infer<typeof recordDecisionSchema>;
export type CreateDocumentRequestInput = z.infer<typeof createDocumentRequestSchema>;
export type UpdateReviewerNotesInput = z.infer<typeof updateReviewerNotesSchema>;
export type CreateReviewerCorrectionInput = z.infer<typeof createReviewerCorrectionSchema>;
