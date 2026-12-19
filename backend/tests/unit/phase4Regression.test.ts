import { registerSchema } from '../../src/validators/authValidators';
import { canUploadDocuments } from '../../src/utils/applicationStatus';
import { ApplicationStatus } from '@prisma/client';
import { reviewerQuestionSchema } from '../../src/validators/reviewerValidators';

describe('Phase 4 regression guards', () => {
  it('keeps public registration closed to client-supplied roles', () => {
    const result = registerSchema.safeParse({
      name: 'Role Injection',
      email: 'role.injection@example.test',
      password: 'SecurePass1',
      role: 'ADMIN',
    });
    expect(result.success).toBe(false);
  });

  it('keeps uploads blocked after submission and review start', () => {
    expect(canUploadDocuments(ApplicationStatus.DRAFT)).toBe(true);
    expect(canUploadDocuments(ApplicationStatus.NEEDS_INFORMATION)).toBe(true);
    expect(canUploadDocuments(ApplicationStatus.SUBMITTED)).toBe(false);
    expect(canUploadDocuments(ApplicationStatus.UNDER_REVIEW)).toBe(false);
    expect(canUploadDocuments(ApplicationStatus.COMPLETED)).toBe(false);
  });

  it('rejects reviewer questions shorter than the API minimum', () => {
    expect(reviewerQuestionSchema.safeParse({ question: 'ab' }).success).toBe(false);
    expect(reviewerQuestionSchema.safeParse({ question: 'GPA?' }).success).toBe(true);
  });
});
