import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { AppError } from '../../src/middleware/errorHandler';
import { listPromptTemplates } from '../../src/services/ai/promptRegistry';
import {
  createReviewerCorrectionSchema,
  recordDecisionSchema,
  reviewerQuestionSchema,
} from '../../src/validators/reviewerValidators';
import { knowledgeRetrieveSchema } from '../../src/validators/adminValidators';

const verificationCitationSchema = z.object({
  chunkId: z.string().min(1),
  documentId: z.string().min(1),
  sourceTitle: z.string().min(1),
  sourceVersion: z.string().min(1),
  effectiveDate: z.string().min(1),
  pageNumber: z.number().int().nullable(),
  sectionTitle: z.string().nullable(),
  locationLabel: z.string().min(1),
  excerpt: z.string().min(1),
  score: z.number(),
});

const verificationCheckSchema = z.object({
  checkName: z.enum([
    'required-document-completeness',
    'applicant-identity-consistency',
    'language-score-requirement',
    'language-certificate-validity',
    'academic-requirements',
  ]),
  status: z.enum(['PASSED', 'FAILED', 'NEEDS_REVIEW', 'UNKNOWN']),
  explanation: z.string().min(1),
  extractedValues: z.record(z.string(), z.unknown()),
  citations: z.array(verificationCitationSchema),
  sourceDocumentReferences: z.array(
    z.object({
      documentId: z.string().min(1),
      documentTypeCode: z.string().min(1),
      originalFilename: z.string().min(1),
      extractionStatus: z.string().nullable(),
    }),
  ),
  modelName: z.string().min(1),
  promptName: z.string().min(1),
  promptVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
});

describe('Phase 3 structured JSON validation', () => {
  it('validates all externalized prompt template JSON files against strict schema', async () => {
    const templates = await listPromptTemplates();
    expect(templates).toHaveLength(5);

    for (const template of templates) {
      expect(template.outputFormat).toBe('json');
      expect(template.promptVersion).toMatch(/^\d+\.\d+\.\d+$/);
      expect(template.requiredVariables.length).toBeGreaterThan(0);
    }
  });

  it('rejects malformed JSON and invalid semver in prompt template files', async () => {
    const badJsonDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docverify-bad-json-'));
    const badSchemaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docverify-bad-schema-'));

    try {
      fs.writeFileSync(path.join(badJsonDir, 'broken.json'), '{ not valid json');
      await expect(listPromptTemplates(badJsonDir)).rejects.toBeInstanceOf(AppError);

      fs.writeFileSync(
        path.join(badSchemaDir, 'invalid-version.json'),
        JSON.stringify({
          promptName: 'document-classification',
          promptVersion: 'v1', // invalid semver
          description: 'Invalid semver test',
          systemPrompt: 'System prompt',
          userPromptTemplate: 'User prompt',
          requiredVariables: ['documentText'],
          outputFormat: 'json',
        }),
      );
      await expect(listPromptTemplates(badSchemaDir)).rejects.toBeInstanceOf(AppError);
    } finally {
      fs.rmSync(badJsonDir, { recursive: true, force: true });
      fs.rmSync(badSchemaDir, { recursive: true, force: true });
    }
  });

  it('validates structured verification check JSON shape and rejects invalid status values', () => {
    const validCheck = verificationCheckSchema.safeParse({
      checkName: 'language-score-requirement',
      status: 'PASSED',
      explanation: 'IELTS 7.5 meets minimum 6.5.',
      extractedValues: { languageTestName: 'IELTS', languageScore: 7.5 },
      citations: [
        {
          chunkId: 'chunk-1',
          documentId: 'ref-1',
          sourceTitle: 'Synthetic Policy',
          sourceVersion: '1.0.0',
          effectiveDate: '2026-01-15T00:00:00.000Z',
          pageNumber: 1,
          sectionTitle: 'Language',
          locationLabel: 'Page 1, Section: Language, chars 0-120',
          excerpt: 'IELTS Academic overall band score of 6.5.',
          score: 0.91,
        },
      ],
      sourceDocumentReferences: [
        {
          documentId: 'doc-1',
          documentTypeCode: 'LANGUAGE_CERTIFICATE',
          originalFilename: 'ielts.pdf',
          extractionStatus: 'COMPLETED',
        },
      ],
      modelName: 'test-model',
      promptName: 'admission-requirement-verification',
      promptVersion: '1.0.0',
    });
    expect(validCheck.success).toBe(true);

    const invalidStatus = verificationCheckSchema.safeParse({
      checkName: 'language-score-requirement',
      status: 'AUTO_REJECTED',
      explanation: 'Invalid status',
      extractedValues: {},
      citations: [],
      sourceDocumentReferences: [],
      modelName: 'test-model',
      promptName: 'admission-requirement-verification',
      promptVersion: '1.0.0',
    });
    expect(invalidStatus.success).toBe(false);
  });

  it('rejects malformed or extra-field payloads on Phase 3 RAG, correction, override, and Q&A validators', () => {
    expect(knowledgeRetrieveSchema.safeParse({ query: '' }).success).toBe(false);
    expect(
      knowledgeRetrieveSchema.safeParse({ query: 'GPA', unexpectedField: true }).success,
    ).toBe(false);

    expect(
      createReviewerCorrectionSchema.safeParse({
        fieldName: 'gpa',
        correctedValue: '3.5',
        reason: 'ok', // too short
      }).success,
    ).toBe(false);

    expect(
      recordDecisionSchema.safeParse({
        decision: 'APPROVED',
        overrideAction: 'OVERRIDDEN_AI',
        overrideReason: 'no', // too short
      }).success,
    ).toBe(false);

    expect(reviewerQuestionSchema.safeParse({ question: 'hi' }).success).toBe(false);
    expect(
      reviewerQuestionSchema.safeParse({ question: 'Which documents are missing?' }).success,
    ).toBe(true);
  });
});
