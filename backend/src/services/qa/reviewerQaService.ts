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
import { parseDocumentFields } from '../verification/fieldParser';
import {
  REQUIRED_ADMISSION_DOCUMENT_TYPES,
  type ApplicationDocumentInput,
  type VerificationCheckResult,
} from '../verification/ragVerificationService';

export type QaCitation =
  | {
      sourceType: 'KNOWLEDGE_BASE';
      chunkId: string;
      documentId: string;
      sourceTitle: string;
      sourceVersion: string;
      locationLabel: string;
      excerpt: string;
      score: number;
    }
  | {
      sourceType: 'APPLICATION_DOCUMENT';
      documentId: string;
      documentTypeCode: string;
      originalFilename: string;
      excerpt: string;
    };

export type ReviewerQaAnswer = {
  id?: string;
  applicationId: string;
  applicationNumber: string;
  question: string;
  answer: string;
  insufficientEvidence: boolean;
  retrievedSourceIds: string[];
  citations: QaCitation[];
  modelName: string;
  promptName: string;
  promptVersion: string;
  askedAt: string;
};

export type AnswerQuestionDataInput = {
  applicationId: string;
  applicationNumber: string;
  question: string;
  documents: ApplicationDocumentInput[];
  latestChecks?: VerificationCheckResult[];
};

export type ReviewerQaServiceOptions = {
  knowledgeBaseService?: KnowledgeBaseService;
  aiService?: AiService;
  promptVersion?: string;
  retrievalLimit?: number;
};

const INSUFFICIENT_EVIDENCE_MESSAGE =
  'Cannot determine the answer from the available application documents and retrieved admissions rules.';

function kbCitation(chunk: RetrievedChunk): QaCitation {
  return {
    sourceType: 'KNOWLEDGE_BASE',
    chunkId: chunk.chunkId,
    documentId: chunk.documentId,
    sourceTitle: chunk.sourceTitle,
    sourceVersion: chunk.sourceVersion,
    locationLabel: chunk.locationLabel,
    excerpt: chunk.content.slice(0, 220),
    score: chunk.score,
  };
}

function docCitation(doc: ApplicationDocumentInput, excerpt?: string): QaCitation {
  return {
    sourceType: 'APPLICATION_DOCUMENT',
    documentId: doc.documentId,
    documentTypeCode: doc.documentTypeCode,
    originalFilename: doc.originalFilename,
    excerpt: (excerpt ?? doc.extractedText ?? 'No extracted text available').slice(0, 220),
  };
}

function uniqueSourceIds(citations: QaCitation[]): string[] {
  const ids = new Set<string>();
  for (const c of citations) {
    ids.add(c.sourceType === 'KNOWLEDGE_BASE' ? c.chunkId : c.documentId);
  }
  return Array.from(ids);
}

export class ReviewerQaService {
  private readonly kb: KnowledgeBaseService;
  private readonly ai: AiService;
  private readonly promptVersion?: string;
  private readonly retrievalLimit: number;

  constructor(options: ReviewerQaServiceOptions = {}) {
    this.kb = options.knowledgeBaseService ?? defaultKnowledgeBaseService;
    this.ai = options.aiService ?? defaultAiService;
    this.promptVersion = options.promptVersion;
    this.retrievalLimit = options.retrievalLimit ?? 4;
  }

  /**
   * Pure grounded Q&A over extracted application data and retrieved approved rules.
   */
  async answerQuestionFromData(input: AnswerQuestionDataInput): Promise<ReviewerQaAnswer> {
    const question = input.question.trim();
    if (!question) {
      throw new AppError('Question must not be empty', 400);
    }

    const retrievedChunks = await this.kb.retrieveRelevantChunks(question, {
      limit: this.retrievalLimit,
    });

    const contextPassages = [
      ...input.documents.map(
        (doc) =>
          `[APP_DOC ${doc.documentTypeCode} (${doc.originalFilename}) status=${doc.extractionStatus ?? 'NONE'}]: ${doc.extractedText ?? '(no text)'}`,
      ),
      ...retrievedChunks.map(
        (chunk) =>
          `[RULE ${chunk.sourceTitle} v${chunk.sourceVersion} ${chunk.locationLabel}]: ${chunk.content}`,
      ),
    ].join('\n\n');

    const prepared = await this.ai.prepareOperation(
      'reviewer-question-answering',
      {
        applicationNumber: input.applicationNumber,
        question,
        contextPassages: contextPassages || '(no context available)',
      },
      this.promptVersion,
    );

    const { modelName, promptName, promptVersion } = prepared.metadata;
    const askedAt = new Date().toISOString();

    const { answer, insufficientEvidence, citations } = this.synthesizeGroundedAnswer(
      question,
      input.documents,
      input.latestChecks ?? [],
      retrievedChunks,
    );

    return {
      applicationId: input.applicationId,
      applicationNumber: input.applicationNumber,
      question,
      answer,
      insufficientEvidence,
      retrievedSourceIds: uniqueSourceIds(citations),
      citations,
      modelName,
      promptName,
      promptVersion,
      askedAt,
    };
  }

  /**
   * Reviewer-only persisted Q&A endpoint backing service.
   * Logs question, retrievedSourceIds, modelName, promptVersion, answer, and timestamp.
   */
  async askQuestion(actor: AuthUser, applicationId: string, question: string) {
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
        },
        verificationReports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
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
    });

    const latestChecks = (application.verificationReports[0]?.checks ??
      []) as unknown as VerificationCheckResult[];

    const result = await this.answerQuestionFromData({
      applicationId: application.id,
      applicationNumber: application.applicationNumber,
      question,
      documents: documents.map((doc) => ({
        documentId: doc.id,
        documentTypeCode: doc.documentType.code,
        originalFilename: doc.originalFilename,
        extractionStatus: doc.extraction?.status ?? null,
        extractedText: doc.extraction?.extractedText ?? null,
      })),
      latestChecks,
    });

    const logRow = await prisma.reviewerQuestionLog.create({
      data: {
        applicationId: application.id,
        reviewerId: actor.id,
        question: result.question,
        answer: result.answer,
        insufficientEvidence: result.insufficientEvidence,
        retrievedSourceIds: result.retrievedSourceIds as unknown as Prisma.InputJsonValue,
        citations: result.citations as unknown as Prisma.InputJsonValue,
        modelName: result.modelName,
        promptName: result.promptName,
        promptVersion: result.promptVersion,
      },
    });

    await writeAuditLog({
      actorId: actor.id,
      action: 'REVIEWER_QA_ASKED',
      entityType: 'Application',
      entityId: application.id,
      metadata: {
        questionLogId: logRow.id,
        question: result.question,
        answer: result.answer,
        insufficientEvidence: result.insufficientEvidence,
        retrievedSourceIds: result.retrievedSourceIds,
        modelName: result.modelName,
        promptName: result.promptName,
        promptVersion: result.promptVersion,
        askedAt: result.askedAt,
      },
    });

    return {
      ...result,
      id: logRow.id,
    };
  }

  async listQuestionHistory(actor: AuthUser, applicationId: string) {
    if (actor.role !== UserRole.REVIEWER && actor.role !== UserRole.ADMIN) {
      throw new AppError('Reviewer or Administrator access required', 403);
    }

    return prisma.reviewerQuestionLog.findMany({
      where: { applicationId },
      include: {
        reviewer: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private synthesizeGroundedAnswer(
    question: string,
    documents: ApplicationDocumentInput[],
    latestChecks: VerificationCheckResult[],
    retrievedChunks: RetrievedChunk[],
  ): { answer: string; insufficientEvidence: boolean; citations: QaCitation[] } {
    const q = question.toLowerCase();

    // 1. Missing documents question
    if (/(missing|which documents|required documents|completeness)/i.test(q)) {
      const present = new Set(documents.map((d) => d.documentTypeCode));
      const missing = REQUIRED_ADMISSION_DOCUMENT_TYPES.filter((code) => !present.has(code));
      const citations = documents.map((d) => docCitation(d, `Active document: ${d.documentTypeCode}`));

      if (missing.length === 0) {
        return {
          answer: `No required admission documents are missing. Active documents present: ${Array.from(present).join(', ')}.`,
          insufficientEvidence: false,
          citations,
        };
      }

      return {
        answer: `Missing required admission document(s): ${missing.join(', ')}. Currently uploaded: ${present.size > 0 ? Array.from(present).join(', ') : 'none'}.`,
        insufficientEvidence: false,
        citations,
      };
    }

    // 2. Language requirement question
    if (/(language|ielts|toefl|cambridge|english|proficiency)/i.test(q)) {
      const langDoc = documents.find((d) => d.documentTypeCode === 'LANGUAGE_CERTIFICATE');
      const langRuleChunks = retrievedChunks.filter((c) =>
        /(language|ielts|toefl|cambridge|english)/i.test(c.content),
      );

      if (!langDoc?.extractedText && langRuleChunks.length === 0) {
        return {
          answer: INSUFFICIENT_EVIDENCE_MESSAGE,
          insufficientEvidence: true,
          citations: [],
        };
      }

      const citations: QaCitation[] = [];
      const parts: string[] = [];

      if (langDoc?.extractedText) {
        const fields = parseDocumentFields(langDoc.extractedText);
        citations.push(docCitation(langDoc));
        if (fields.languageTestName && fields.languageScore) {
          parts.push(
            `The applicant's language certificate (${langDoc.originalFilename}) reports ${fields.languageTestName} score ${fields.languageScore.value}${fields.issueDate ? ` (date: ${fields.issueDate})` : ''}.`,
          );
        } else {
          parts.push(
            `A language certificate (${langDoc.originalFilename}) is uploaded, but no numeric score could be extracted.`,
          );
        }
      } else {
        parts.push('No readable language certificate text is available on this application.');
      }

      const langCheck = latestChecks.find((c) => c.checkName === 'language-score-requirement');
      if (langCheck) {
        parts.push(`Latest verification check (${langCheck.status}): ${langCheck.explanation}`);
      }

      if (langRuleChunks.length > 0) {
        citations.push(...langRuleChunks.slice(0, 2).map(kbCitation));
        parts.push(
          `Retrieved rule (${langRuleChunks[0].sourceTitle} v${langRuleChunks[0].sourceVersion}, ${langRuleChunks[0].locationLabel}): "${langRuleChunks[0].content.slice(0, 200)}"`,
        );
      } else {
        return {
          answer: `${parts.join(' ')} ${INSUFFICIENT_EVIDENCE_MESSAGE}`,
          insufficientEvidence: true,
          citations,
        };
      }

      return {
        answer: parts.join(' '),
        insufficientEvidence: !langDoc?.extractedText,
        citations,
      };
    }

    // 3. Why was transcript marked Needs Review?
    if (/(why.*needs review|transcript.*review|marked needs review|flagged)/i.test(q)) {
      const transcriptDoc = documents.find((d) => d.documentTypeCode === 'TRANSCRIPT');
      const relevantChecks = latestChecks.filter(
        (c) =>
          c.status === 'NEEDS_REVIEW' ||
          c.checkName === 'academic-requirements' ||
          c.checkName === 'applicant-identity-consistency',
      );
      const citations: QaCitation[] = [];
      const reasons: string[] = [];

      if (transcriptDoc) {
        citations.push(docCitation(transcriptDoc));
        if (transcriptDoc.extractionStatus === ExtractionStatus.LOW_CONFIDENCE) {
          reasons.push(
            `Transcript (${transcriptDoc.originalFilename}) had LOW_CONFIDENCE OCR extraction.`,
          );
        } else if (transcriptDoc.extractionStatus === ExtractionStatus.FAILED) {
          reasons.push(
            `Transcript (${transcriptDoc.originalFilename}) failed text extraction.`,
          );
        }
      }

      for (const check of relevantChecks) {
        if (check.status === 'NEEDS_REVIEW') {
          reasons.push(`Check "${check.checkName}" returned NEEDS_REVIEW: ${check.explanation}`);
        }
      }

      const gpaChunks = retrievedChunks.filter((c) => /(gpa|transcript|needs_review)/i.test(c.content));
      if (gpaChunks.length > 0) {
        citations.push(kbCitation(gpaChunks[0]));
      }

      if (reasons.length === 0) {
        return {
          answer: INSUFFICIENT_EVIDENCE_MESSAGE,
          insufficientEvidence: true,
          citations,
        };
      }

      return {
        answer: reasons.join(' '),
        insufficientEvidence: false,
        citations,
      };
    }

    // 4. GPA / ECTS / Degree requirement question
    if (/(gpa|ects|grade|degree requirement|programme|program)/i.test(q)) {
      const ruleChunks = retrievedChunks.filter((c) =>
        /(gpa|ects|bachelor|master|degree|transcript)/i.test(c.content),
      );
      const transcriptDoc = documents.find((d) => d.documentTypeCode === 'TRANSCRIPT');

      if (ruleChunks.length === 0) {
        return {
          answer: INSUFFICIENT_EVIDENCE_MESSAGE,
          insufficientEvidence: true,
          citations: [],
        };
      }

      const citations: QaCitation[] = ruleChunks.slice(0, 2).map(kbCitation);
      const parts = [
        `According to ${ruleChunks[0].sourceTitle} (v${ruleChunks[0].sourceVersion}, ${ruleChunks[0].locationLabel}): ${ruleChunks[0].content}`,
      ];

      if (transcriptDoc?.extractedText) {
        const fields = parseDocumentFields(transcriptDoc.extractedText);
        citations.push(docCitation(transcriptDoc));
        if (fields.gpa) {
          parts.push(
            `The applicant's transcript (${transcriptDoc.originalFilename}) shows GPA ${fields.gpa.value}${fields.gpa.scale ? ` / ${fields.gpa.scale}` : ''}.`,
          );
        }
      }

      return {
        answer: parts.join(' '),
        insufficientEvidence: false,
        citations,
      };
    }

    // 5. Any other question: refuse to guess if retrieved chunks do not strongly match.
    const strongChunks = retrievedChunks.filter((c) => c.score >= 0.35);
    if (strongChunks.length === 0) {
      return {
        answer: INSUFFICIENT_EVIDENCE_MESSAGE,
        insufficientEvidence: true,
        citations: [],
      };
    }

    return {
      answer: `Based on ${strongChunks[0].sourceTitle} (v${strongChunks[0].sourceVersion}, ${strongChunks[0].locationLabel}): ${strongChunks[0].content}`,
      insufficientEvidence: false,
      citations: [kbCitation(strongChunks[0])],
    };
  }
}

export const reviewerQaService = new ReviewerQaService();
