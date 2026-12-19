import { DocumentStatus, ExtractionStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../middleware/errorHandler';
import type { AuthUser } from '../../types/express';
import { AiService, aiService as defaultAiService } from '../ai/aiService';
import { writeAuditLog } from '../auditService';
import { documentExtractionService } from '../extraction/documentExtractionService';
import {
  KnowledgeBaseService,
  knowledgeBaseService as defaultKnowledgeBaseService,
  type RetrievedChunk,
} from '../rag/knowledgeBaseService';
import {
  normalizePersonName,
  parseDocumentFields,
  type ParsedDocumentFields,
} from './fieldParser';

export const REQUIRED_ADMISSION_DOCUMENT_TYPES = [
  'DEGREE_CERTIFICATE',
  'TRANSCRIPT',
  'LANGUAGE_CERTIFICATE',
] as const;

export type VerificationCheckStatus = 'PASSED' | 'FAILED' | 'NEEDS_REVIEW' | 'UNKNOWN';

export type VerificationCheckName =
  | 'required-document-completeness'
  | 'applicant-identity-consistency'
  | 'language-score-requirement'
  | 'language-certificate-validity'
  | 'academic-requirements';

export type VerificationCitation = {
  chunkId: string;
  documentId: string;
  sourceTitle: string;
  sourceVersion: string;
  effectiveDate: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  locationLabel: string;
  excerpt: string;
  score: number;
};

export type SourceDocumentReference = {
  documentId: string;
  documentTypeCode: string;
  originalFilename: string;
  extractionStatus: ExtractionStatus | null;
};

export type VerificationCheckResult = {
  checkName: VerificationCheckName;
  status: VerificationCheckStatus;
  explanation: string;
  extractedValues: Record<string, unknown>;
  citations: VerificationCitation[];
  sourceDocumentReferences: SourceDocumentReference[];
  modelName: string;
  promptName: string;
  promptVersion: string;
};

export type ApplicationVerificationResult = {
  applicationId: string;
  applicationNumber: string;
  overallStatus: VerificationCheckStatus;
  advisoryNotice: string;
  authenticityClaimed: false;
  autoDecisionApplied: false;
  modelName: string;
  promptName: string;
  promptVersion: string;
  checks: VerificationCheckResult[];
  generatedAt: string;
};

export type ApplicationDocumentInput = {
  documentId: string;
  documentTypeCode: string;
  originalFilename: string;
  extractionStatus: ExtractionStatus | null;
  extractedText: string | null;
};

export type VerifyApplicationDataInput = {
  applicationId: string;
  applicationNumber: string;
  referenceDate?: Date;
  documents: ApplicationDocumentInput[];
};

export type RagVerificationServiceOptions = {
  knowledgeBaseService?: KnowledgeBaseService;
  aiService?: AiService;
  promptVersion?: string;
  retrievalLimit?: number;
};

const ADVISORY_NOTICE =
  'Assistive RAG verification only. This report does not certify document authenticity and does not automatically approve or reject any applicant. Final admission decisions require human reviewer judgment.';

function toCitation(chunk: RetrievedChunk): VerificationCitation {
  return {
    chunkId: chunk.chunkId,
    documentId: chunk.documentId,
    sourceTitle: chunk.sourceTitle,
    sourceVersion: chunk.sourceVersion,
    effectiveDate: chunk.effectiveDate,
    pageNumber: chunk.pageNumber,
    sectionTitle: chunk.sectionTitle,
    locationLabel: chunk.locationLabel,
    excerpt: chunk.content.slice(0, 240),
    score: chunk.score,
  };
}

function toDocRef(doc: ApplicationDocumentInput): SourceDocumentReference {
  return {
    documentId: doc.documentId,
    documentTypeCode: doc.documentTypeCode,
    originalFilename: doc.originalFilename,
    extractionStatus: doc.extractionStatus,
  };
}

function dedupeChunks(chunks: RetrievedChunk[]): RetrievedChunk[] {
  const map = new Map<string, RetrievedChunk>();
  for (const chunk of chunks) {
    const existing = map.get(chunk.chunkId);
    if (!existing || chunk.score > existing.score) {
      map.set(chunk.chunkId, chunk);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.score - a.score);
}

function parseLanguageMinimum(
  chunks: RetrievedChunk[],
  testName: 'IELTS' | 'TOEFL' | 'CAMBRIDGE_C1',
): { minScore: number; chunk: RetrievedChunk } | null {
  for (const chunk of chunks) {
    const text = chunk.content;
    if (testName === 'IELTS') {
      const m =
        /IELTS[^\n.]*?(?:overall\s+band\s+score\s+of|minimum(?:\s+score)?(?:\s+of)?|at\s+least)\s*(\d(?:\.\d)?)/i.exec(
          text,
        );
      if (m) return { minScore: Number(m[1]), chunk };
    } else if (testName === 'TOEFL') {
      const m =
        /TOEFL[^\n.]*?(?:minimum\s+total\s+score\s+of|minimum(?:\s+score)?(?:\s+of)?|at\s+least)\s*(\d{2,3})/i.exec(
          text,
        );
      if (m) return { minScore: Number(m[1]), chunk };
    } else if (testName === 'CAMBRIDGE_C1') {
      const m =
        /Cambridge\s+C1[^\n.]*?(?:minimum\s+overall\s+score\s+of|minimum(?:\s+score)?(?:\s+of)?|at\s+least)\s*(\d{3})/i.exec(
          text,
        );
      if (m) return { minScore: Number(m[1]), chunk };
    }
  }
  return null;
}

function parseLanguageValidityMonths(
  chunks: RetrievedChunk[],
): { maxMonths: number; chunk: RetrievedChunk } | null {
  for (const chunk of chunks) {
    const m =
      /(?:issued\s+within|valid\s+for|within)\s+(\d{1,2})\s+months/i.exec(chunk.content);
    if (m) {
      return { maxMonths: Number(m[1]), chunk };
    }
  }
  return null;
}

function parseAcademicRules(chunks: RetrievedChunk[]): {
  gpaRule: { minGpa: number; reviewBandMin: number | null; chunk: RetrievedChunk } | null;
  ectsRule: { minEcts: number; chunk: RetrievedChunk } | null;
  degreeRule: { requiredLevel: 'bachelor' | 'master'; chunk: RetrievedChunk } | null;
} {
  let gpaRule: { minGpa: number; reviewBandMin: number | null; chunk: RetrievedChunk } | null =
    null;
  let ectsRule: { minEcts: number; chunk: RetrievedChunk } | null = null;
  let degreeRule: { requiredLevel: 'bachelor' | 'master'; chunk: RetrievedChunk } | null = null;

  for (const chunk of chunks) {
    const text = chunk.content;

    if (!gpaRule) {
      const gpaMatch =
        /minimum\s+(?:required\s+)?(?:cumulative\s+)?GPA[^\d]*(\d(?:\.\d{1,2})?)/i.exec(text);
      if (gpaMatch) {
        const reviewBandMatch =
          /GPA\s+between\s+(\d(?:\.\d{1,2})?)\s+and\s+(\d(?:\.\d{1,2})?)/i.exec(text);
        gpaRule = {
          minGpa: Number(gpaMatch[1]),
          reviewBandMin: reviewBandMatch ? Number(reviewBandMatch[1]) : null,
          chunk,
        };
      }
    }

    if (!ectsRule) {
      const ectsMatch =
        /(?:minimum(?:\s+of)?|at\s+least|requires?)\s*(\d{2,3})\s*ECTS/i.exec(text);
      if (ectsMatch) {
        ectsRule = { minEcts: Number(ectsMatch[1]), chunk };
      }
    }

    if (!degreeRule) {
      if (/bachelor(?:'s)?\s+degree/i.test(text)) {
        degreeRule = { requiredLevel: 'bachelor', chunk };
      } else if (/master(?:'s)?\s+degree/i.test(text)) {
        degreeRule = { requiredLevel: 'master', chunk };
      }
    }
  }

  return { gpaRule, ectsRule, degreeRule };
}

function monthsBetween(issueDateIso: string, referenceDate: Date): number {
  const issue = new Date(`${issueDateIso}T00:00:00.000Z`);
  const diffMs = referenceDate.getTime() - issue.getTime();
  return diffMs / (1000 * 60 * 60 * 24 * 30.4375);
}

function computeOverallStatus(checks: VerificationCheckResult[]): VerificationCheckStatus {
  if (checks.some((c) => c.status === 'FAILED')) {
    return 'FAILED';
  }
  if (checks.some((c) => c.status === 'NEEDS_REVIEW')) {
    return 'NEEDS_REVIEW';
  }
  if (checks.some((c) => c.status === 'UNKNOWN')) {
    return 'UNKNOWN';
  }
  return 'PASSED';
}

export class RagVerificationService {
  private readonly kb: KnowledgeBaseService;
  private readonly ai: AiService;
  private readonly promptVersion?: string;
  private readonly retrievalLimit: number;

  constructor(options: RagVerificationServiceOptions = {}) {
    this.kb = options.knowledgeBaseService ?? defaultKnowledgeBaseService;
    this.ai = options.aiService ?? defaultAiService;
    this.promptVersion = options.promptVersion;
    this.retrievalLimit = options.retrievalLimit ?? 5;
  }

  /**
   * Pure, deterministic RAG verification over application documents and retrieved rules.
   */
  async verifyApplicationData(
    input: VerifyApplicationDataInput,
  ): Promise<ApplicationVerificationResult> {
    const referenceDate = input.referenceDate ?? new Date();

    const parsedByDoc = input.documents.map((doc) => ({
      doc,
      fields:
        doc.extractedText && doc.extractionStatus !== ExtractionStatus.FAILED
          ? parseDocumentFields(doc.extractedText)
          : null,
    }));

    // Retrieve relevant approved admission rules from the knowledge base.
    const [languageChunks, academicChunks] = await Promise.all([
      this.kb.retrieveRelevantChunks(
        'English language proficiency certificate IELTS TOEFL Cambridge minimum score validity months',
        { limit: this.retrievalLimit },
      ),
      this.kb.retrieveRelevantChunks(
        'degree certificate bachelor requirement academic transcript minimum cumulative GPA ECTS credits',
        { limit: this.retrievalLimit },
      ),
    ]);

    const allRetrieved = dedupeChunks([...languageChunks, ...academicChunks]);

    // Prepare the versioned prompt so modelName, promptName, and promptVersion are always tracked.
    const prepared = await this.ai.prepareOperation(
      'admission-requirement-verification',
      {
        applicationNumber: input.applicationNumber,
        extractedFieldsJson: JSON.stringify(
          parsedByDoc.map((item) => ({
            documentId: item.doc.documentId,
            documentTypeCode: item.doc.documentTypeCode,
            extractionStatus: item.doc.extractionStatus,
            fields: item.fields,
          })),
        ),
        requirementsText: allRetrieved.map((c) => `[${c.locationLabel}] ${c.content}`).join('\n\n'),
      },
      this.promptVersion,
    );

    const { modelName, promptName, promptVersion } = prepared.metadata;

    const checks: VerificationCheckResult[] = [
      this.checkDocumentCompleteness(parsedByDoc, modelName, promptName, promptVersion),
      this.checkIdentityConsistency(parsedByDoc, modelName, promptName, promptVersion),
      this.checkLanguageScore(parsedByDoc, languageChunks, modelName, promptName, promptVersion),
      this.checkLanguageValidity(
        parsedByDoc,
        languageChunks,
        referenceDate,
        modelName,
        promptName,
        promptVersion,
      ),
      this.checkAcademicRequirements(
        parsedByDoc,
        academicChunks,
        modelName,
        promptName,
        promptVersion,
      ),
    ];

    return {
      applicationId: input.applicationId,
      applicationNumber: input.applicationNumber,
      overallStatus: computeOverallStatus(checks),
      advisoryNotice: ADVISORY_NOTICE,
      authenticityClaimed: false,
      autoDecisionApplied: false,
      modelName,
      promptName,
      promptVersion,
      checks,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Run RAG verification for a persisted Application and store an advisory VerificationReport.
   * Never mutates Application.status or auto-rejects an applicant.
   */
  async verifyApplication(actor: AuthUser, applicationId: string) {
    if (actor.role !== UserRole.REVIEWER && actor.role !== UserRole.ADMIN) {
      throw new AppError('Reviewer or Administrator access required', 403);
    }

    const application = await prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        documents: {
          where: { status: DocumentStatus.ACTIVE },
          include: {
            documentType: { select: { code: true, name: true } },
            extraction: true,
          },
          orderBy: { uploadedAt: 'desc' },
        },
      },
    });

    if (!application) {
      throw new AppError('Application not found', 404);
    }

    await documentExtractionService.ensureExtractionsForApplication(application.id, actor.id);

    const documents = await prisma.document.findMany({
      where: { applicationId: application.id, status: DocumentStatus.ACTIVE },
      include: {
        documentType: { select: { code: true, name: true } },
        extraction: true,
      },
      orderBy: { uploadedAt: 'desc' },
    });

    const result = await this.verifyApplicationData({
      applicationId: application.id,
      applicationNumber: application.applicationNumber,
      documents: documents.map((doc) => ({
        documentId: doc.id,
        documentTypeCode: doc.documentType.code,
        originalFilename: doc.originalFilename,
        extractionStatus: doc.extraction?.status ?? null,
        extractedText: doc.extraction?.extractedText ?? null,
      })),
    });

    const report = await prisma.verificationReport.create({
      data: {
        applicationId: application.id,
        runById: actor.id,
        overallStatus: result.overallStatus,
        advisoryNotice: result.advisoryNotice,
        authenticityClaimed: false,
        autoDecisionApplied: false,
        modelName: result.modelName,
        promptName: result.promptName,
        promptVersion: result.promptVersion,
        checks: result.checks as unknown as Prisma.InputJsonValue,
      },
    });

    await writeAuditLog({
      actorId: actor.id,
      action: 'APPLICATION_VERIFICATION_RUN',
      entityType: 'Application',
      entityId: application.id,
      metadata: {
        reportId: report.id,
        overallStatus: result.overallStatus,
        modelName: result.modelName,
        promptName: result.promptName,
        promptVersion: result.promptVersion,
        checkStatuses: Object.fromEntries(result.checks.map((c) => [c.checkName, c.status])),
      },
    });

    return {
      reportId: report.id,
      ...result,
    };
  }

  async getLatestVerificationReport(actor: AuthUser, applicationId: string) {
    if (actor.role !== UserRole.REVIEWER && actor.role !== UserRole.ADMIN) {
      throw new AppError('Reviewer or Administrator access required', 403);
    }

    return prisma.verificationReport.findFirst({
      where: { applicationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  private checkDocumentCompleteness(
    parsedByDoc: Array<{ doc: ApplicationDocumentInput; fields: ParsedDocumentFields | null }>,
    modelName: string,
    promptName: string,
    promptVersion: string,
  ): VerificationCheckResult {
    const presentTypes = new Set(parsedByDoc.map((item) => item.doc.documentTypeCode));
    const missingTypes = REQUIRED_ADMISSION_DOCUMENT_TYPES.filter(
      (type) => !presentTypes.has(type),
    );
    const failedOrUnextracted = parsedByDoc
      .filter(
        (item) =>
          (REQUIRED_ADMISSION_DOCUMENT_TYPES as readonly string[]).includes(
            item.doc.documentTypeCode,
          ) &&
          (!item.doc.extractedText || item.doc.extractionStatus === ExtractionStatus.FAILED),
      )
      .map((item) => item.doc.documentTypeCode);

    const lowConfidence = parsedByDoc
      .filter((item) => item.doc.extractionStatus === ExtractionStatus.LOW_CONFIDENCE)
      .map((item) => item.doc.documentTypeCode);

    let status: VerificationCheckStatus = 'PASSED';
    let explanation =
      'All required admission documents (degree certificate, academic transcript, and language certificate) are present with extracted text.';

    if (missingTypes.length > 0) {
      status = 'FAILED';
      explanation = `Missing required admission document(s): ${missingTypes.join(', ')}. Reviewer follow-up is required.`;
    } else if (failedOrUnextracted.length > 0) {
      status = 'NEEDS_REVIEW';
      explanation = `Required document(s) lack usable extracted text: ${failedOrUnextracted.join(', ')}. Manual review is required.`;
    } else if (lowConfidence.length > 0) {
      status = 'NEEDS_REVIEW';
      explanation = `All required documents are present, but OCR extraction confidence was low for: ${lowConfidence.join(', ')}.`;
    }

    return {
      checkName: 'required-document-completeness',
      status,
      explanation,
      extractedValues: {
        presentDocumentTypes: Array.from(presentTypes),
        missingDocumentTypes: missingTypes,
        unextractedDocumentTypes: failedOrUnextracted,
        lowConfidenceDocumentTypes: lowConfidence,
      },
      citations: [],
      sourceDocumentReferences: parsedByDoc.map((item) => toDocRef(item.doc)),
      modelName,
      promptName,
      promptVersion,
    };
  }

  private checkIdentityConsistency(
    parsedByDoc: Array<{ doc: ApplicationDocumentInput; fields: ParsedDocumentFields | null }>,
    modelName: string,
    promptName: string,
    promptVersion: string,
  ): VerificationCheckResult {
    const names = parsedByDoc
      .filter((item) => item.fields?.applicantName)
      .map((item) => ({
        documentTypeCode: item.doc.documentTypeCode,
        raw: item.fields!.applicantName!,
        normalized: normalizePersonName(item.fields!.applicantName!),
      }));

    const dobs = parsedByDoc
      .filter((item) => item.fields?.dateOfBirth)
      .map((item) => ({
        documentTypeCode: item.doc.documentTypeCode,
        value: item.fields!.dateOfBirth!,
      }));

    const uniqueNames = new Set(names.map((n) => n.normalized));
    const uniqueDobs = new Set(dobs.map((d) => d.value));

    let status: VerificationCheckStatus;
    let explanation: string;

    if (names.length === 0 && dobs.length === 0) {
      status = 'UNKNOWN';
      explanation =
        'Neither applicant name nor date of birth could be extracted from the uploaded documents. Insufficient evidence to verify identity consistency.';
    } else if (uniqueNames.size > 1 || uniqueDobs.size > 1) {
      status = 'NEEDS_REVIEW';
      const issues: string[] = [];
      if (uniqueNames.size > 1) {
        issues.push(`name mismatch (${names.map((n) => `${n.documentTypeCode}: "${n.raw}"`).join('; ')})`);
      }
      if (uniqueDobs.size > 1) {
        issues.push(`date-of-birth mismatch (${dobs.map((d) => `${d.documentTypeCode}: ${d.value}`).join('; ')})`);
      }
      explanation = `Inconsistent applicant identity details detected across documents: ${issues.join(' and ')}. Manual reviewer verification is required.`;
    } else if (names.length < 2) {
      status = 'NEEDS_REVIEW';
      explanation =
        'Applicant name was extracted from fewer than two documents; cross-document consistency cannot be confirmed automatically.';
    } else if (dobs.length === 0) {
      status = 'NEEDS_REVIEW';
      explanation =
        'Applicant name is consistent across documents, but date of birth was not found on any document for cross-checking.';
    } else {
      status = 'PASSED';
      explanation =
        'Extracted applicant name and date of birth are consistent across the available admission documents.';
    }

    return {
      checkName: 'applicant-identity-consistency',
      status,
      explanation,
      extractedValues: {
        names: names.map((n) => ({ documentTypeCode: n.documentTypeCode, value: n.raw })),
        datesOfBirth: dobs,
      },
      citations: [],
      sourceDocumentReferences: parsedByDoc.map((item) => toDocRef(item.doc)),
      modelName,
      promptName,
      promptVersion,
    };
  }

  private checkLanguageScore(
    parsedByDoc: Array<{ doc: ApplicationDocumentInput; fields: ParsedDocumentFields | null }>,
    languageChunks: RetrievedChunk[],
    modelName: string,
    promptName: string,
    promptVersion: string,
  ): VerificationCheckResult {
    const langDoc = parsedByDoc.find(
      (item) => item.doc.documentTypeCode === 'LANGUAGE_CERTIFICATE',
    );
    const refs = langDoc ? [toDocRef(langDoc.doc)] : [];

    if (!langDoc || !langDoc.fields) {
      return {
        checkName: 'language-score-requirement',
        status: 'NEEDS_REVIEW',
        explanation:
          'No readable language certificate text is available to evaluate against admission language requirements.',
        extractedValues: {},
        citations: languageChunks.slice(0, 2).map(toCitation),
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const { languageTestName, languageScore } = langDoc.fields;
    if (!languageTestName || !languageScore) {
      return {
        checkName: 'language-score-requirement',
        status: 'NEEDS_REVIEW',
        explanation:
          'Language test name or score could not be extracted from the language certificate. Manual review is required.',
        extractedValues: {
          languageTestName,
          languageScore: languageScore?.value ?? null,
        },
        citations: languageChunks.slice(0, 2).map(toCitation),
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const rule = parseLanguageMinimum(languageChunks, languageTestName);
    if (!rule) {
      return {
        checkName: 'language-score-requirement',
        status: 'UNKNOWN',
        explanation: `No minimum ${languageTestName} score requirement was found in the retrieved knowledge base sources.`,
        extractedValues: {
          languageTestName,
          languageScore: languageScore.value,
        },
        citations: languageChunks.slice(0, 2).map(toCitation),
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const passed = languageScore.value >= rule.minScore;
    return {
      checkName: 'language-score-requirement',
      status: passed ? 'PASSED' : 'FAILED',
      explanation: passed
        ? `Extracted ${languageTestName} score (${languageScore.value}) meets the retrieved minimum requirement (${rule.minScore}).`
        : `Extracted ${languageTestName} score (${languageScore.value}) is below the retrieved minimum requirement (${rule.minScore}). Flagged for reviewer evaluation.`,
      extractedValues: {
        languageTestName,
        languageScore: languageScore.value,
        retrievedMinimumScore: rule.minScore,
      },
      citations: [toCitation(rule.chunk)],
      sourceDocumentReferences: refs,
      modelName,
      promptName,
      promptVersion,
    };
  }

  private checkLanguageValidity(
    parsedByDoc: Array<{ doc: ApplicationDocumentInput; fields: ParsedDocumentFields | null }>,
    languageChunks: RetrievedChunk[],
    referenceDate: Date,
    modelName: string,
    promptName: string,
    promptVersion: string,
  ): VerificationCheckResult {
    const langDoc = parsedByDoc.find(
      (item) => item.doc.documentTypeCode === 'LANGUAGE_CERTIFICATE',
    );
    const refs = langDoc ? [toDocRef(langDoc.doc)] : [];

    const validityRule = parseLanguageValidityMonths(languageChunks);
    if (!validityRule) {
      return {
        checkName: 'language-certificate-validity',
        status: 'UNKNOWN',
        explanation:
          'No language certificate expiry or validity-window rule was found in the retrieved knowledge base sources.',
        extractedValues: {
          issueDate: langDoc?.fields?.issueDate ?? null,
        },
        citations: [],
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const issueDate = langDoc?.fields?.issueDate ?? null;
    if (!issueDate) {
      return {
        checkName: 'language-certificate-validity',
        status: 'NEEDS_REVIEW',
        explanation: `Retrieved rules require a language certificate issued within ${validityRule.maxMonths} months, but no issue or test date could be extracted.`,
        extractedValues: {
          issueDate: null,
          maxValidityMonths: validityRule.maxMonths,
        },
        citations: [toCitation(validityRule.chunk)],
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const ageMonths = Number(monthsBetween(issueDate, referenceDate).toFixed(1));
    if (ageMonths < 0) {
      return {
        checkName: 'language-certificate-validity',
        status: 'NEEDS_REVIEW',
        explanation: `Extracted language certificate date (${issueDate}) is in the future relative to the evaluation date. Manual verification is required.`,
        extractedValues: {
          issueDate,
          ageMonths,
          maxValidityMonths: validityRule.maxMonths,
        },
        citations: [toCitation(validityRule.chunk)],
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const valid = ageMonths <= validityRule.maxMonths;
    return {
      checkName: 'language-certificate-validity',
      status: valid ? 'PASSED' : 'FAILED',
      explanation: valid
        ? `Language certificate issued on ${issueDate} (${ageMonths} months old) is within the retrieved ${validityRule.maxMonths}-month validity window.`
        : `Language certificate issued on ${issueDate} (${ageMonths} months old) exceeds the retrieved ${validityRule.maxMonths}-month validity window. Flagged for reviewer follow-up.`,
      extractedValues: {
        issueDate,
        ageMonths,
        maxValidityMonths: validityRule.maxMonths,
      },
      citations: [toCitation(validityRule.chunk)],
      sourceDocumentReferences: refs,
      modelName,
      promptName,
      promptVersion,
    };
  }

  private checkAcademicRequirements(
    parsedByDoc: Array<{ doc: ApplicationDocumentInput; fields: ParsedDocumentFields | null }>,
    academicChunks: RetrievedChunk[],
    modelName: string,
    promptName: string,
    promptVersion: string,
  ): VerificationCheckResult {
    const degreeDoc = parsedByDoc.find(
      (item) => item.doc.documentTypeCode === 'DEGREE_CERTIFICATE',
    );
    const transcriptDoc = parsedByDoc.find(
      (item) => item.doc.documentTypeCode === 'TRANSCRIPT',
    );
    const refs = [degreeDoc, transcriptDoc]
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .map((item) => toDocRef(item.doc));

    const { gpaRule, ectsRule, degreeRule } = parseAcademicRules(academicChunks);

    // Only evaluate degree, GPA, or ECTS when those requirements are present in retrieved sources.
    if (!gpaRule && !ectsRule && !degreeRule) {
      return {
        checkName: 'academic-requirements',
        status: 'UNKNOWN',
        explanation:
          'No degree, GPA, or ECTS requirements were present in the retrieved knowledge base sources; check skipped as UNKNOWN.',
        extractedValues: {},
        citations: [],
        sourceDocumentReferences: refs,
        modelName,
        promptName,
        promptVersion,
      };
    }

    const citations: RetrievedChunk[] = [];
    const findings: string[] = [];
    const subStatuses: VerificationCheckStatus[] = [];
    const extractedValues: Record<string, unknown> = {};

    if (degreeRule) {
      citations.push(degreeRule.chunk);
      const degreeTitle = degreeDoc?.fields?.degreeTitle ?? null;
      extractedValues.degreeTitle = degreeTitle;
      extractedValues.requiredDegreeLevel = degreeRule.requiredLevel;

      if (!degreeTitle) {
        subStatuses.push('NEEDS_REVIEW');
        findings.push(
          `Degree level requirement (${degreeRule.requiredLevel}) is in retrieved sources, but no degree title was extracted.`,
        );
      } else if (new RegExp(degreeRule.requiredLevel, 'i').test(degreeTitle)) {
        subStatuses.push('PASSED');
        findings.push(`Extracted degree ("${degreeTitle}") matches required ${degreeRule.requiredLevel} level.`);
      } else {
        subStatuses.push('NEEDS_REVIEW');
        findings.push(
          `Extracted degree ("${degreeTitle}") does not explicitly match "${degreeRule.requiredLevel}"; manual review needed.`,
        );
      }
    }

    if (gpaRule) {
      citations.push(gpaRule.chunk);
      const gpa = transcriptDoc?.fields?.gpa ?? null;
      extractedValues.cumulativeGpa = gpa?.value ?? null;
      extractedValues.retrievedMinimumGpa = gpaRule.minGpa;

      if (!gpa) {
        subStatuses.push('NEEDS_REVIEW');
        findings.push(
          `Retrieved sources specify a minimum GPA of ${gpaRule.minGpa}, but no GPA was extracted from the transcript.`,
        );
      } else if (gpa.value >= gpaRule.minGpa) {
        subStatuses.push('PASSED');
        findings.push(
          `Extracted GPA (${gpa.value}) meets the retrieved minimum GPA (${gpaRule.minGpa}).`,
        );
      } else if (gpaRule.reviewBandMin !== null && gpa.value >= gpaRule.reviewBandMin) {
        subStatuses.push('NEEDS_REVIEW');
        findings.push(
          `Extracted GPA (${gpa.value}) falls in the manual-review band (${gpaRule.reviewBandMin}-${gpaRule.minGpa}).`,
        );
      } else {
        subStatuses.push('FAILED');
        findings.push(
          `Extracted GPA (${gpa.value}) is below the retrieved minimum GPA (${gpaRule.minGpa}).`,
        );
      }
    }

    if (ectsRule) {
      citations.push(ectsRule.chunk);
      const ects = transcriptDoc?.fields?.ects ?? null;
      extractedValues.ectsCredits = ects?.value ?? null;
      extractedValues.retrievedMinimumEcts = ectsRule.minEcts;

      if (!ects) {
        subStatuses.push('NEEDS_REVIEW');
        findings.push(
          `Retrieved sources specify a minimum of ${ectsRule.minEcts} ECTS, but no ECTS total was extracted from the transcript.`,
        );
      } else if (ects.value >= ectsRule.minEcts) {
        subStatuses.push('PASSED');
        findings.push(
          `Extracted ECTS credits (${ects.value}) meet the retrieved minimum (${ectsRule.minEcts} ECTS).`,
        );
      } else {
        subStatuses.push('FAILED');
        findings.push(
          `Extracted ECTS credits (${ects.value}) are below the retrieved minimum (${ectsRule.minEcts} ECTS).`,
        );
      }
    }

    let status: VerificationCheckStatus = 'PASSED';
    if (subStatuses.includes('FAILED')) {
      status = 'FAILED';
    } else if (subStatuses.includes('NEEDS_REVIEW')) {
      status = 'NEEDS_REVIEW';
    }

    return {
      checkName: 'academic-requirements',
      status,
      explanation: findings.join(' '),
      extractedValues,
      citations: dedupeChunks(citations).map(toCitation),
      sourceDocumentReferences: refs,
      modelName,
      promptName,
      promptVersion,
    };
  }
}

export const ragVerificationService = new RagVerificationService();
