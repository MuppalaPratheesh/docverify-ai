import fs from 'node:fs';
import path from 'node:path';
import { ExtractionStatus, UserRole } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import { AiService } from '../../src/services/ai/aiService';
import * as auditService from '../../src/services/auditService';
import type { EmbeddingProvider } from '../../src/services/rag/embeddingProvider';
import { KnowledgeBaseService } from '../../src/services/rag/knowledgeBaseService';
import { InMemoryVectorStore } from '../../src/services/rag/vectorStore';
import { RagVerificationService } from '../../src/services/verification/ragVerificationService';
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

describe('Phase 3 RAG-based application verification', () => {
  const syntheticSource = {
    id: 'ref-synth-verify-1',
    title: 'Synthetic University Graduate Admissions Policy',
    version: '1.0.0',
    effectiveDate: new Date('2026-01-15T00:00:00.000Z'),
    sourceDescription: 'Synthetic rules for verification tests.',
    createdAt: new Date('2026-01-15T00:00:00.000Z'),
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function createSeededVerificationService(rulesText?: string) {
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

    const content =
      rulesText ??
      fs.readFileSync(
        path.resolve(process.cwd(), 'data/synthetic-admissions-rules.v1.md'),
        'utf8',
      );

    await kb.ingestReferenceDocument(authUser('admin-1', UserRole.ADMIN), {
      referenceSourceId: syntheticSource.id,
      inlineText: content,
    });

    const ai = new AiService({
      provider: 'stub',
      modelName: 'test-verification-model-v1',
      timeoutMs: 10_000,
    });

    return new RagVerificationService({
      knowledgeBaseService: kb,
      aiService: ai,
      promptVersion: '1.0.0',
    });
  }

  it('returns structured PASSED checks with citations and metadata for a complete synthetic application', async () => {
    const service = await createSeededVerificationService();

    const result = await service.verifyApplicationData({
      applicationId: 'app-synth-pass',
      applicationNumber: 'APP-20261211-PASS01',
      referenceDate: new Date('2026-12-11T00:00:00.000Z'),
      documents: [
        {
          documentId: 'doc-deg-1',
          documentTypeCode: 'DEGREE_CERTIFICATE',
          originalFilename: 'synthetic-degree.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: [
            'SYNTHETIC UNIVERSITY DEGREE CERTIFICATE',
            'Applicant Name: Elena Synthetic',
            'Date of Birth: 1999-04-12',
            'Degree: Bachelor of Science in Computer Science',
            'Conferral Date: 2024-06-15',
          ].join('\n'),
        },
        {
          documentId: 'doc-tr-1',
          documentTypeCode: 'TRANSCRIPT',
          originalFilename: 'synthetic-transcript.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: [
            'SYNTHETIC ACADEMIC TRANSCRIPT',
            'Student Name: Elena Synthetic',
            'Date of Birth: 1999-04-12',
            'Cumulative GPA: 3.65 / 4.0',
          ].join('\n'),
        },
        {
          documentId: 'doc-lang-1',
          documentTypeCode: 'LANGUAGE_CERTIFICATE',
          originalFilename: 'synthetic-ielts.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: [
            'SYNTHETIC IELTS ACADEMIC TEST REPORT',
            'Candidate Name: Elena Synthetic',
            'Date of Birth: 1999-04-12',
            'Overall Band Score: 7.5',
            'Test Date: 2026-03-10',
          ].join('\n'),
        },
      ],
    });

    expect(result.overallStatus).toBe('PASSED');
    expect(result.authenticityClaimed).toBe(false);
    expect(result.autoDecisionApplied).toBe(false);
    expect(result.modelName).toBe('test-verification-model-v1');
    expect(result.promptName).toBe('admission-requirement-verification');
    expect(result.promptVersion).toBe('1.0.0');
    expect(result.checks).toHaveLength(5);

    for (const check of result.checks) {
      expect(check.status).toBe('PASSED');
      expect(check.modelName).toBe('test-verification-model-v1');
      expect(check.promptVersion).toBe('1.0.0');
      expect(check.sourceDocumentReferences.length).toBeGreaterThan(0);
    }

    const langScoreCheck = result.checks.find((c) => c.checkName === 'language-score-requirement');
    expect(langScoreCheck?.citations.length).toBeGreaterThan(0);
    expect(langScoreCheck?.citations[0].sourceTitle).toBe(syntheticSource.title);
    expect(langScoreCheck?.extractedValues).toMatchObject({
      languageTestName: 'IELTS',
      languageScore: 7.5,
      retrievedMinimumScore: 6.5,
    });
  });

  it('flags identity mismatches as NEEDS_REVIEW and expired/low language scores as FAILED without auto-rejecting', async () => {
    const service = await createSeededVerificationService();

    const result = await service.verifyApplicationData({
      applicationId: 'app-synth-issues',
      applicationNumber: 'APP-20261211-ISS01',
      referenceDate: new Date('2026-12-11T00:00:00.000Z'),
      documents: [
        {
          documentId: 'doc-deg-2',
          documentTypeCode: 'DEGREE_CERTIFICATE',
          originalFilename: 'degree.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText:
            'Applicant Name: Elena Synthetic\nDate of Birth: 1999-04-12\nDegree: Bachelor of Science in IT',
        },
        {
          documentId: 'doc-tr-2',
          documentTypeCode: 'TRANSCRIPT',
          originalFilename: 'transcript.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText:
            'Student Name: Helena Synthetic\nDate of Birth: 1999-04-13\nCumulative GPA: 2.85 / 4.0',
        },
        {
          documentId: 'doc-lang-2',
          documentTypeCode: 'LANGUAGE_CERTIFICATE',
          originalFilename: 'ielts-old.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText:
            'Candidate Name: Elena Synthetic\nIELTS Academic\nOverall Band Score: 5.5\nTest Date: 2023-01-10',
        },
      ],
    });

    expect(result.autoDecisionApplied).toBe(false);
    expect(result.authenticityClaimed).toBe(false);

    const byName = Object.fromEntries(result.checks.map((c) => [c.checkName, c]));
    expect(byName['applicant-identity-consistency'].status).toBe('NEEDS_REVIEW');
    expect(byName['language-score-requirement'].status).toBe('FAILED');
    expect(byName['language-certificate-validity'].status).toBe('FAILED');
    // 2.85 falls in the 2.7-2.99 manual-review band in synthetic rules
    expect(byName['academic-requirements'].status).toBe('NEEDS_REVIEW');
  });

  it('only evaluates degree, GPA, or ECTS requirements when present in retrieved sources', async () => {
    // Rules containing ONLY language policy — no degree, GPA, or ECTS rules.
    const languageOnlyService = await createSeededVerificationService(
      [
        '# Synthetic Language-Only Policy',
        '## Language Requirements',
        'Applicants must present IELTS Academic overall band score of 6.5.',
      ].join('\n\n'),
    );

    const langOnlyResult = await languageOnlyService.verifyApplicationData({
      applicationId: 'app-synth-langonly',
      applicationNumber: 'APP-20261211-LANG1',
      documents: [
        {
          documentId: 'doc-deg-3',
          documentTypeCode: 'DEGREE_CERTIFICATE',
          originalFilename: 'degree.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: 'Applicant Name: Alex Synth\nDate of Birth: 2000-01-01',
        },
        {
          documentId: 'doc-tr-3',
          documentTypeCode: 'TRANSCRIPT',
          originalFilename: 'transcript.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: 'Student Name: Alex Synth\nDate of Birth: 2000-01-01\nCumulative GPA: 2.1',
        },
        {
          documentId: 'doc-lang-3',
          documentTypeCode: 'LANGUAGE_CERTIFICATE',
          originalFilename: 'ielts.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: 'Candidate Name: Alex Synth\nIELTS Academic\nOverall Band Score: 7.0',
        },
      ],
    });

    const academicCheck = langOnlyResult.checks.find(
      (c) => c.checkName === 'academic-requirements',
    );
    expect(academicCheck?.status).toBe('UNKNOWN');
    expect(academicCheck?.explanation).toContain('No degree, GPA, or ECTS requirements');

    const validityCheck = langOnlyResult.checks.find(
      (c) => c.checkName === 'language-certificate-validity',
    );
    expect(validityCheck?.status).toBe('UNKNOWN');

    // Now test with an explicit ECTS requirement in retrieved sources.
    const ectsService = await createSeededVerificationService(
      [
        '# Synthetic ECTS Policy',
        '## Academic Requirements',
        'Applicants require at least 180 ECTS credits from an accredited undergraduate program.',
      ].join('\n\n'),
    );

    const ectsResult = await ectsService.verifyApplicationData({
      applicationId: 'app-synth-ects',
      applicationNumber: 'APP-20261211-ECTS1',
      documents: [
        {
          documentId: 'doc-tr-4',
          documentTypeCode: 'TRANSCRIPT',
          originalFilename: 'transcript.pdf',
          extractionStatus: ExtractionStatus.COMPLETED,
          extractedText: 'Student Name: Alex Synth\nTotal ECTS: 210',
        },
      ],
    });

    const ectsCheck = ectsResult.checks.find((c) => c.checkName === 'academic-requirements');
    expect(ectsCheck?.status).toBe('PASSED');
    expect(ectsCheck?.extractedValues).toMatchObject({
      ectsCredits: 210,
      retrievedMinimumEcts: 180,
    });
  });

  it('enforces reviewer/admin RBAC, persists VerificationReport, and never mutates Application status', async () => {
    const service = await createSeededVerificationService();

    await expect(
      service.verifyApplication(authUser('app-1', UserRole.APPLICANT), 'app-synth-1'),
    ).rejects.toMatchObject({ statusCode: 403 });

    jest.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app-synth-1',
      applicationNumber: 'APP-20261211-SYN1',
      documents: [],
    } as never);

    const createReportSpy = jest
      .spyOn(prisma.verificationReport, 'create')
      .mockResolvedValue({ id: 'rep-synth-1' } as never);
    const appUpdateSpy = jest.spyOn(prisma.application, 'update');
    const reviewActionSpy = jest.spyOn(prisma.reviewAction, 'create');

    const output = await service.verifyApplication(
      authUser('rev-1', UserRole.REVIEWER),
      'app-synth-1',
    );

    expect(output.reportId).toBe('rep-synth-1');
    expect(output.autoDecisionApplied).toBe(false);
    expect(output.authenticityClaimed).toBe(false);
    expect(createReportSpy).toHaveBeenCalledTimes(1);
    expect(appUpdateSpy).not.toHaveBeenCalled();
    expect(reviewActionSpy).not.toHaveBeenCalled();
  });
});
