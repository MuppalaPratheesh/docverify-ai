import fs from 'node:fs';
import path from 'node:path';
import { ExtractionStatus, UserRole } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import { AiService } from '../../src/services/ai/aiService';
import * as auditService from '../../src/services/auditService';
import { ReviewerQaService } from '../../src/services/qa/reviewerQaService';
import type { EmbeddingProvider } from '../../src/services/rag/embeddingProvider';
import { KnowledgeBaseService } from '../../src/services/rag/knowledgeBaseService';
import { InMemoryVectorStore } from '../../src/services/rag/vectorStore';
import { authUser } from '../helpers/fixtures';

class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'fake-test-embedder';
  readonly modelName = 'fake-bow-v1';
  readonly dimensions = 64;

  async embedTexts(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      const vector = new Array<number>(this.dimensions).fill(0);
      const tokens = text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2);
      for (const token of tokens) {
        let hash = 2166136261;
        for (let i = 0; i < token.length; i += 1) {
          hash ^= token.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
        vector[Math.abs(hash) % this.dimensions] += 1;
      }
      const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
      return norm === 0 ? vector : vector.map((val) => val / norm);
    });
  }
}

describe('US-10 Reviewer grounded Q&A', () => {
  const syntheticSource = {
    id: 'ref-synth-qa-1',
    title: 'Synthetic University Graduate Admissions Policy',
    version: '1.0.0',
    effectiveDate: new Date('2026-01-15T00:00:00.000Z'),
    sourceDescription: 'Synthetic rules for Q&A tests.',
    createdAt: new Date('2026-01-15T00:00:00.000Z'),
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function createQaService() {
    jest.spyOn(prisma.referenceSource, 'findUnique').mockResolvedValue(syntheticSource as never);
    jest.spyOn(prisma.knowledgeChunk, 'deleteMany').mockResolvedValue({ count: 0 } as never);
    jest.spyOn(prisma.knowledgeChunk, 'createMany').mockResolvedValue({ count: 0 } as never);
    jest
      .spyOn(prisma, '$transaction')
      .mockImplementation((async (ops: Promise<unknown>[]) => Promise.all(ops)) as never);
    jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);

    const kb = new KnowledgeBaseService({
      embeddingProvider: new FakeEmbeddingProvider(),
      vectorStore: new InMemoryVectorStore(),
      defaultChunking: { maxChunkChars: 900, overlapChars: 80 },
    });

    const content = fs.readFileSync(
      path.resolve(process.cwd(), 'data/synthetic-admissions-rules.v1.md'),
      'utf8',
    );
    await kb.ingestReferenceDocument(authUser('admin-1', UserRole.ADMIN), {
      referenceSourceId: syntheticSource.id,
      inlineText: content,
    });

    const ai = new AiService({
      provider: 'stub',
      modelName: 'test-qa-model-v1',
      timeoutMs: 10_000,
    });

    return new ReviewerQaService({
      knowledgeBaseService: kb,
      aiService: ai,
      promptVersion: '1.0.0',
    });
  }

  it('answers language, transcript Needs Review, missing documents, and GPA questions with citations', async () => {
    const service = await createQaService();

    const documents = [
      {
        documentId: 'doc-tr-1',
        documentTypeCode: 'TRANSCRIPT',
        originalFilename: 'synthetic-transcript.pdf',
        extractionStatus: ExtractionStatus.LOW_CONFIDENCE,
        extractedText: 'Student Name: Sam Synth\nCumulative GPA: 2.85 / 4.0',
      },
      {
        documentId: 'doc-lang-1',
        documentTypeCode: 'LANGUAGE_CERTIFICATE',
        originalFilename: 'synthetic-ielts.pdf',
        extractionStatus: ExtractionStatus.COMPLETED,
        extractedText: 'Candidate Name: Sam Synth\nIELTS Academic\nOverall Band Score: 7.5\nTest Date: 2026-04-10',
      },
    ];

    const latestChecks = [
      {
        checkName: 'academic-requirements' as const,
        status: 'NEEDS_REVIEW' as const,
        explanation: 'Extracted GPA (2.85) falls in the manual-review band (2.7-3.0).',
        extractedValues: { cumulativeGpa: 2.85 },
        citations: [],
        sourceDocumentReferences: [],
        modelName: 'test-qa-model-v1',
        promptName: 'admission-requirement-verification',
        promptVersion: '1.0.0',
      },
    ];

    // 1. Language requirement
    const langAns = await service.answerQuestionFromData({
      applicationId: 'app-qa-1',
      applicationNumber: 'APP-QA-1',
      question: 'Does this applicant meet the language requirement?',
      documents,
      latestChecks,
    });
    expect(langAns.insufficientEvidence).toBe(false);
    expect(langAns.answer).toContain('IELTS');
    expect(langAns.answer).toContain('7.5');
    expect(langAns.citations.some((c) => c.sourceType === 'KNOWLEDGE_BASE')).toBe(true);
    expect(langAns.citations.some((c) => c.sourceType === 'APPLICATION_DOCUMENT')).toBe(true);
    expect(langAns.modelName).toBe('test-qa-model-v1');
    expect(langAns.promptVersion).toBe('1.0.0');

    // 2. Why transcript marked Needs Review
    const reviewAns = await service.answerQuestionFromData({
      applicationId: 'app-qa-1',
      applicationNumber: 'APP-QA-1',
      question: 'Why was this transcript marked Needs Review?',
      documents,
      latestChecks,
    });
    expect(reviewAns.insufficientEvidence).toBe(false);
    expect(reviewAns.answer).toContain('LOW_CONFIDENCE');
    expect(reviewAns.answer).toContain('2.85');
    expect(reviewAns.citations.length).toBeGreaterThan(0);

    // 3. Which documents are missing
    const missingAns = await service.answerQuestionFromData({
      applicationId: 'app-qa-1',
      applicationNumber: 'APP-QA-1',
      question: 'Which documents are missing?',
      documents,
      latestChecks,
    });
    expect(missingAns.insufficientEvidence).toBe(false);
    expect(missingAns.answer).toContain('DEGREE_CERTIFICATE');

    // 4. What GPA requirement applies
    const gpaAns = await service.answerQuestionFromData({
      applicationId: 'app-qa-1',
      applicationNumber: 'APP-QA-1',
      question: 'What GPA requirement applies to this programme?',
      documents,
      latestChecks,
    });
    expect(gpaAns.insufficientEvidence).toBe(false);
    expect(gpaAns.answer).toContain('3.0');
    expect(gpaAns.citations.some((c) => c.sourceType === 'KNOWLEDGE_BASE')).toBe(true);
  });

  it('refuses to guess and clearly reports insufficient evidence when sources do not cover the question', async () => {
    const service = await createQaService();

    const ans = await service.answerQuestionFromData({
      applicationId: 'app-qa-2',
      applicationNumber: 'APP-QA-2',
      question: 'Is on-campus student dormitory parking included in tuition?',
      documents: [],
      latestChecks: [],
    });

    expect(ans.insufficientEvidence).toBe(true);
    expect(ans.answer).toContain('Cannot determine the answer from the available');
    expect(ans.citations).toHaveLength(0);
  });

  it('enforces reviewer-only RBAC and logs question, retrievedSourceIds, model, promptVersion, answer, and time', async () => {
    const service = await createQaService();

    await expect(
      service.askQuestion(authUser('app-1', UserRole.APPLICANT), 'app-qa-1', 'Which documents are missing?'),
    ).rejects.toMatchObject({ statusCode: 403 });

    jest.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app-qa-1',
      applicationNumber: 'APP-QA-1',
      documents: [],
      verificationReports: [],
    } as never);

    const createLogSpy = jest
      .spyOn(prisma.reviewerQuestionLog, 'create')
      .mockResolvedValue({ id: 'qlog-1' } as never);
    const auditSpy = jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);

    const result = await service.askQuestion(
      authUser('rev-1', UserRole.REVIEWER),
      'app-qa-1',
      'Which documents are missing?',
    );

    expect(result.id).toBe('qlog-1');
    expect(createLogSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          applicationId: 'app-qa-1',
          reviewerId: 'rev-1',
          question: 'Which documents are missing?',
          modelName: 'test-qa-model-v1',
          promptName: 'reviewer-question-answering',
          promptVersion: '1.0.0',
        }),
      }),
    );
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'rev-1',
        action: 'REVIEWER_QA_ASKED',
        metadata: expect.objectContaining({
          question: 'Which documents are missing?',
          modelName: 'test-qa-model-v1',
          promptVersion: '1.0.0',
          askedAt: expect.any(String),
        }),
      }),
    );
  });
});
