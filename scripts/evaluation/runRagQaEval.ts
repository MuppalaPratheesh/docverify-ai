/**
 * Phase 4 US-10 RAG Q&A evaluation.
 * Retrieval and answers come from the existing KnowledgeBaseService and
 * ReviewerQaService. The runner does not invent model outputs.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RagQaQuestion } from './ragQaDataset';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const backendRoot = path.join(repoRoot, 'backend');

process.chdir(backendRoot);
process.env.NODE_ENV = 'development';
process.env.OCR_ADAPTER = process.env.OCR_ADAPTER ?? 'tesseract-local';
process.env.AI_PROMPTS_DIR = process.env.AI_PROMPTS_DIR ?? './prompts';
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR ?? './uploads';

const RETRIEVAL_K = 5;
const QA_RETRIEVAL_K = 4;

type RetrievedRecord = {
  rank: number;
  score: number;
  chunkId: string;
  documentId: string;
  sourceDatasetId: string | null;
  sourceTitle: string;
  sourceVersion: string;
  sectionTitle: string | null;
  locationLabel: string;
  content: string;
  relevant: boolean;
};

type QuestionResult = {
  id: string;
  category: string;
  difficulty: string;
  applicationId: string;
  applicationRecordId: string | null;
  question: string;
  expectedInsufficientEvidence: boolean;
  expectedAnswer: string;
  requiredAnswerFacts: string[];
  goldRelevantSourceIds: string[];
  goldRelevantSectionTitles: string[];
  retrievedAt5: RetrievedRecord[];
  retrievedAt4: RetrievedRecord[];
  precisionAt5: number | null;
  recallAt5: number | null;
  reciprocalRank: number | null;
  contextRelevance: number | null;
  actualAnswer: string | null;
  actualInsufficientEvidence: boolean | null;
  citations: unknown[];
  retrievedSourceIds: string[];
  modelName: string | null;
  promptName: string | null;
  promptVersion: string | null;
  answerRelevance: boolean;
  faithfulness: number | null;
  unsupportedClaims: string[];
  unsupportedAnswer: boolean;
  citationCorrect: boolean;
  citationIssues: string[];
  retrievalFailure: boolean;
  generationFailure: boolean;
  failures: string[];
};

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function escapePdfLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function writeDigitalPdf(lines: string[], filePath: string): void {
  const textCommands = lines
    .map((line, index) => {
      const y = 720 - index * 20;
      return `BT /F1 12 Tf 50 ${y} Td (${escapePdfLiteral(line)}) Tj ET`;
    })
    .join('\n');
  const streamBody = `${textCommands}\n`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}endstream\nendobj\n`,
  ];
  let offset = 9;
  const offsets = [0];
  let body = '%PDF-1.4\n';
  for (const object of objects) {
    offsets.push(offset);
    body += object;
    offset += Buffer.byteLength(object, 'utf8');
  }
  const xrefStart = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  fs.writeFileSync(filePath, body);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

async function main() {
  const requireFromBackend = createRequire(path.join(backendRoot, 'package.json'));
  const request = requireFromBackend('supertest') as typeof import('supertest');
  const { createApp } = await import('../../backend/src/app.ts');
  const { prisma } = await import('../../backend/src/lib/prisma.ts');
  const { KnowledgeBaseService, knowledgeBaseService } = await import(
    '../../backend/src/services/rag/knowledgeBaseService.ts'
  );
  const { InMemoryVectorStore } = await import('../../backend/src/services/rag/vectorStore.ts');
  const { RagVerificationService } = await import(
    '../../backend/src/services/verification/ragVerificationService.ts'
  );
  const { ReviewerQaService } = await import('../../backend/src/services/qa/reviewerQaService.ts');
  const { LexicalBagOfWordsEmbeddingProvider } = await import('./lexicalEmbedding.ts');
  const { RAG_QA_APPLICATIONS, RAG_QA_QUESTIONS, RAG_QA_SOURCES } = await import('./ragQaDataset.ts');
  const { DEGREE_CERTIFICATE_LINES } = await import('./verificationScenarios.ts');
  const {
    claimSupported,
    containsFact,
    extractAnswerClaims,
    formatPercent,
    isInsufficientEvidenceAnswer,
    mean,
    precisionAtK,
    rate,
    reciprocalRank,
    recallAtK,
  } = await import('./ragMetrics.ts');

  const applicantEmail = process.env.SEED_APPLICANT_EMAIL ?? 'applicant@docverify.local';
  const reviewerEmail = process.env.SEED_REVIEWER_EMAIL ?? 'reviewer@docverify.local';
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@docverify.local';
  const applicantPassword = process.env.SEED_APPLICANT_PASSWORD;
  const reviewerPassword = process.env.SEED_REVIEWER_PASSWORD;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!applicantPassword || !reviewerPassword || !adminPassword) {
    throw new Error('Seed passwords are required in backend/.env to run the RAG Q&A evaluation.');
  }

  const app = createApp();
  const applicant = request.agent(app);
  const reviewer = request.agent(app);
  const admin = request.agent(app);

  const applicantLogin = await applicant.post('/api/auth/login').send({
    email: applicantEmail,
    password: applicantPassword,
  });
  const reviewerLogin = await reviewer.post('/api/auth/login').send({
    email: reviewerEmail,
    password: reviewerPassword,
  });
  const adminLogin = await admin.post('/api/auth/login').send({
    email: adminEmail,
    password: adminPassword,
  });
  if (applicantLogin.status !== 200 || reviewerLogin.status !== 200 || adminLogin.status !== 200) {
    throw new Error('Seed user login failed; cannot run the RAG Q&A evaluation.');
  }

  const reviewerUser = await prisma.user.findUniqueOrThrow({ where: { email: reviewerEmail } });
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });

  await prisma.application.deleteMany({
    where: { notes: { startsWith: 'phase4-rag-eval' } },
  });

  const liveRetrievalProbe: { attempted: boolean; ok: boolean; error: string | null; httpStatus: number | null } =
    {
      attempted: true,
      ok: false,
      error: null,
      httpStatus: null,
    };
  try {
    await knowledgeBaseService.retrieveRelevantChunks('minimum IELTS score', { limit: 1 });
    liveRetrievalProbe.ok = true;
  } catch (error) {
    liveRetrievalProbe.error = errorMessage(error);
  }
  const liveRetrieveHttp = await admin.post('/api/admin/knowledge-base/retrieve').send({
    query: 'minimum IELTS score',
    limit: 5,
  });
  liveRetrievalProbe.httpStatus = liveRetrieveHttp.status;
  if (!liveRetrievalProbe.ok && !liveRetrievalProbe.error) {
    liveRetrievalProbe.error =
      liveRetrieveHttp.body?.error?.message ?? liveRetrieveHttp.body?.message ?? `HTTP ${liveRetrieveHttp.status}`;
  }

  const listedSources = await admin.get('/api/admin/reference-sources');
  const existingSources = (listedSources.body?.data?.sources ?? []) as Array<{
    id: string;
    title: string;
    version: string;
  }>;

  const sourceIdByDatasetId = new Map<string, string>();
  const datasetIdBySourceId = new Map<string, string>();
  const sourceContents = new Map<string, string>();
  const ingestedChunks: Array<{
    chunkId: string;
    documentId: string;
    sourceDatasetId: string;
    sectionTitle: string | null;
    content: string;
    locationLabel: string;
  }> = [];

  const layerBKnowledgeBase = new KnowledgeBaseService({
    embeddingProvider: new LexicalBagOfWordsEmbeddingProvider(),
    vectorStore: new InMemoryVectorStore(),
  });

  const liveIngestAttempts: Array<{ sourceId: string; status: number; error: string | null }> = [];

  for (const source of RAG_QA_SOURCES) {
    const content =
      source.relativePath === null
        ? fs.readFileSync(path.join(backendRoot, 'data/synthetic-admissions-rules.v1.md'), 'utf8')
        : fs.readFileSync(path.join(repoRoot, source.relativePath), 'utf8');
    sourceContents.set(source.id, content);

    let referenceSourceId = existingSources.find(
      (item) => item.title === source.title && item.version === source.version,
    )?.id;
    if (!referenceSourceId) {
      const created = await admin.post('/api/admin/reference-sources').send({
        title: source.title,
        version: source.version,
        effectiveDate: '2026-01-15',
        sourceDescription: `Phase 4 RAG evaluation source ${source.id}`,
      });
      if (created.status !== 201) {
        throw new Error(`Failed to create reference source ${source.id}: HTTP ${created.status}`);
      }
      referenceSourceId = created.body.data.source.id as string;
    }

    sourceIdByDatasetId.set(source.id, referenceSourceId);
    datasetIdBySourceId.set(referenceSourceId, source.id);

    const liveIngest = await admin
      .post(`/api/admin/reference-sources/${referenceSourceId}/ingest`)
      .send({ content });
    liveIngestAttempts.push({
      sourceId: source.id,
      status: liveIngest.status,
      error: liveIngest.status === 200 ? null : liveIngest.body?.error?.message ?? liveIngest.body?.message ?? null,
    });

    const ingest = await layerBKnowledgeBase.ingestReferenceDocument(
      {
        id: adminUser.id,
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
        createdAt: adminUser.createdAt,
        updatedAt: adminUser.updatedAt,
      },
      {
        referenceSourceId,
        inlineText: content,
      },
    );

    const storedChunks = await prisma.knowledgeChunk.findMany({
      where: { referenceSourceId },
      orderBy: { chunkIndex: 'asc' },
    });
    for (const chunk of storedChunks) {
      ingestedChunks.push({
        chunkId: chunk.id,
        documentId: referenceSourceId,
        sourceDatasetId: source.id,
        sectionTitle: chunk.sectionTitle,
        content: chunk.content,
        locationLabel: chunk.locationLabel,
      });
    }
    if (ingest.chunkCount !== storedChunks.length) {
      throw new Error(`Ingested chunk count mismatch for ${source.id}`);
    }
  }

  const qaService = new ReviewerQaService({
    knowledgeBaseService: layerBKnowledgeBase,
    retrievalLimit: QA_RETRIEVAL_K,
  });
  const verificationService = new RagVerificationService({
    knowledgeBaseService: layerBKnowledgeBase,
  });

  const typesResponse = await applicant.get('/api/document-types');
  const documentTypes = Object.fromEntries(
    (typesResponse.body.data.documentTypes as Array<{ id: string; code: string }>).map((item) => [
      item.code,
      item.id,
    ]),
  );

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase4-rag-'));
  const degreePath = path.join(tempDir, 'synthetic-degree.pdf');
  writeDigitalPdf(DEGREE_CERTIFICATE_LINES, degreePath);
  const datasetRoot = path.join(backendRoot, 'tests/fixtures/phase-4');

  type PreparedApplication = {
    datasetId: string;
    applicationId: string;
    applicationNumber: string;
    documents: Array<{
      documentId: string;
      documentTypeCode: string;
      originalFilename: string;
      extractionStatus: string | null;
      extractedText: string | null;
    }>;
    latestChecks: Array<{
      checkName: string;
      status: string;
      explanation: string;
    }>;
    setupNotes: string[];
  };

  const preparedApplications = new Map<string, PreparedApplication>();

  for (const application of RAG_QA_APPLICATIONS) {
    const setupNotes: string[] = [];
    const created = await applicant.post('/api/applications').send({
      notes: `phase4-rag-eval ${application.id}`,
    });
    if (created.status !== 201) {
      throw new Error(`Failed to create ${application.id}: HTTP ${created.status}`);
    }
    const applicationId = created.body.data.application.id as string;
    const applicationNumber = created.body.data.application.applicationNumber as string;

    for (const document of application.documents) {
      const filePath =
        document.source === 'generated-degree'
          ? degreePath
          : path.join(datasetRoot, document.relativePath ?? '');
      const upload = await applicant
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', documentTypes[document.documentTypeCode])
        .attach('file', filePath, { filename: document.filename, contentType: document.mimeType });
      if (upload.status !== 201) {
        setupNotes.push(`upload ${document.filename} failed with HTTP ${upload.status}`);
        continue;
      }
      const documentId = upload.body.data.document.id as string;
      if (application.extractDocuments) {
        const extraction = await applicant.post(`/api/documents/${documentId}/extract`);
        if (extraction.status !== 200) {
          setupNotes.push(`extraction ${document.filename} failed with HTTP ${extraction.status}`);
        }
      }
    }

    const submitted = await applicant.post(`/api/applications/${applicationId}/submit`);
    if (submitted.status !== 200) {
      setupNotes.push(`submit failed with HTTP ${submitted.status}`);
    }
    await reviewer.get(`/api/reviewer/applications/${applicationId}`);

    if (application.runVerification) {
      try {
        await verificationService.verifyApplication(
          {
            id: reviewerUser.id,
            name: reviewerUser.name,
            email: reviewerUser.email,
            role: reviewerUser.role,
            createdAt: reviewerUser.createdAt,
            updatedAt: reviewerUser.updatedAt,
          },
          applicationId,
        );
      } catch (error) {
        setupNotes.push(`Layer B verification failed: ${errorMessage(error)}`);
      }
    }

    const stored = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: {
        documents: {
          include: {
            documentType: { select: { code: true } },
            extraction: true,
          },
        },
        verificationReports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    preparedApplications.set(application.id, {
      datasetId: application.id,
      applicationId,
      applicationNumber,
      documents: stored.documents.map((doc) => ({
        documentId: doc.id,
        documentTypeCode: doc.documentType.code,
        originalFilename: doc.originalFilename,
        extractionStatus: doc.extraction?.status ?? null,
        extractedText: doc.extraction?.extractedText ?? null,
      })),
      latestChecks: ((stored.verificationReports[0]?.checks ?? []) as Array<{
        checkName: string;
        status: string;
        explanation: string;
      }>),
      setupNotes,
    });
  }

  function markRetrieved(
    chunks: Array<{
      score: number;
      chunkId: string;
      documentId: string;
      sourceTitle: string;
      sourceVersion: string;
      sectionTitle: string | null;
      locationLabel: string;
      content: string;
    }>,
    question: RagQaQuestion,
  ): RetrievedRecord[] {
    return chunks.map((chunk, index) => {
      const sourceDatasetId = datasetIdBySourceId.get(chunk.documentId) ?? null;
      const sourceMatch =
        sourceDatasetId !== null && question.goldRelevantSourceIds.includes(sourceDatasetId as never);
      const sectionMatch =
        question.goldRelevantSectionTitles.length === 0 ||
        (chunk.sectionTitle !== null && question.goldRelevantSectionTitles.includes(chunk.sectionTitle));
      return {
        rank: index + 1,
        score: chunk.score,
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        sourceDatasetId,
        sourceTitle: chunk.sourceTitle,
        sourceVersion: chunk.sourceVersion,
        sectionTitle: chunk.sectionTitle,
        locationLabel: chunk.locationLabel,
        content: chunk.content,
        relevant: Boolean(sourceMatch && sectionMatch && question.goldRelevantSourceIds.length > 0),
      };
    });
  }

  function totalRelevantChunks(question: RagQaQuestion): number {
    if (question.goldRelevantSourceIds.length === 0) return 0;
    return ingestedChunks.filter((chunk) => {
      if (!question.goldRelevantSourceIds.includes(chunk.sourceDatasetId as never)) return false;
      if (question.goldRelevantSectionTitles.length === 0) return true;
      return chunk.sectionTitle !== null && question.goldRelevantSectionTitles.includes(chunk.sectionTitle);
    }).length;
  }

  const questionResults: QuestionResult[] = [];

  for (const question of RAG_QA_QUESTIONS) {
    const prepared = preparedApplications.get(question.applicationId);
    const failures: string[] = [];
    if (!prepared) {
      questionResults.push({
        id: question.id,
        category: question.category,
        difficulty: question.difficulty,
        applicationId: question.applicationId,
        applicationRecordId: null,
        question: question.question,
        expectedInsufficientEvidence: question.expectedInsufficientEvidence,
        expectedAnswer: question.expectedAnswer,
        requiredAnswerFacts: question.requiredAnswerFacts,
        goldRelevantSourceIds: question.goldRelevantSourceIds,
        goldRelevantSectionTitles: question.goldRelevantSectionTitles,
        retrievedAt5: [],
        retrievedAt4: [],
        precisionAt5: null,
        recallAt5: null,
        reciprocalRank: null,
        contextRelevance: null,
        actualAnswer: null,
        actualInsufficientEvidence: null,
        citations: [],
        retrievedSourceIds: [],
        modelName: null,
        promptName: null,
        promptVersion: null,
        answerRelevance: false,
        faithfulness: null,
        unsupportedClaims: [],
        unsupportedAnswer: true,
        citationCorrect: false,
        citationIssues: ['application setup missing'],
        retrievalFailure: question.retrievalScored,
        generationFailure: true,
        failures: ['application setup missing'],
      });
      continue;
    }

    failures.push(...prepared.setupNotes);

    let retrievedAt5: RetrievedRecord[] = [];
    let retrievedAt4: RetrievedRecord[] = [];
    try {
      retrievedAt5 = markRetrieved(
        await layerBKnowledgeBase.retrieveRelevantChunks(question.question, { limit: RETRIEVAL_K }),
        question,
      );
      retrievedAt4 = markRetrieved(
        await layerBKnowledgeBase.retrieveRelevantChunks(question.question, { limit: QA_RETRIEVAL_K }),
        question,
      );
    } catch (error) {
      failures.push(`Layer B retrieval failed: ${errorMessage(error)}`);
    }

    const relevantWindow = retrievedAt5.map((item) => ({ relevant: item.relevant }));
    const precision = question.retrievalScored ? precisionAtK(relevantWindow, RETRIEVAL_K) : null;
    const recall = question.retrievalScored
      ? recallAtK(relevantWindow, totalRelevantChunks(question), RETRIEVAL_K)
      : null;
    const rr =
      question.retrievalScored && question.goldRelevantSourceIds.length > 0
        ? reciprocalRank(relevantWindow)
        : null;
    const retrievalFailure =
      question.retrievalScored &&
      question.goldRelevantSourceIds.length > 0 &&
      !retrievedAt5.some((item) => item.relevant);

    let actualAnswer: string | null = null;
    let actualInsufficientEvidence: boolean | null = null;
    let citations: Array<Record<string, unknown>> = [];
    let retrievedSourceIds: string[] = [];
    let modelName: string | null = null;
    let promptName: string | null = null;
    let promptVersion: string | null = null;

    try {
      const answer = await qaService.answerQuestionFromData({
        applicationId: prepared.applicationId,
        applicationNumber: prepared.applicationNumber,
        question: question.question,
        documents: prepared.documents,
        latestChecks: prepared.latestChecks as never,
      });
      actualAnswer = answer.answer;
      actualInsufficientEvidence = answer.insufficientEvidence;
      citations = answer.citations as Array<Record<string, unknown>>;
      retrievedSourceIds = answer.retrievedSourceIds;
      modelName = answer.modelName;
      promptName = answer.promptName;
      promptVersion = answer.promptVersion;
    } catch (error) {
      failures.push(`Q&A generation failed: ${errorMessage(error)}`);
    }

    const answerRelevance =
      actualAnswer !== null &&
      actualInsufficientEvidence !== null &&
      (question.expectedInsufficientEvidence
        ? isInsufficientEvidenceAnswer(actualAnswer, actualInsufficientEvidence)
        : actualInsufficientEvidence === false &&
          question.requiredAnswerFacts.every((fact) => containsFact(actualAnswer ?? '', fact)));

    const supportingContext = [
      ...retrievedAt4.flatMap((chunk) => [
        chunk.content,
        chunk.sourceTitle,
        chunk.sourceVersion,
        chunk.locationLabel,
        chunk.sectionTitle ?? '',
      ]),
      ...prepared.documents.map((doc) => doc.extractedText ?? ''),
      ...prepared.latestChecks.map((check) => `${check.checkName} ${check.status} ${check.explanation}`),
      ...prepared.documents.map((doc) => doc.documentTypeCode),
    ].join('\n');

    const claims =
      actualAnswer === null || actualInsufficientEvidence === null
        ? []
        : extractAnswerClaims(actualAnswer, actualInsufficientEvidence);
    const unsupportedClaims = claims.filter((claim) => !claimSupported(claim, supportingContext));
    const faithfulness = claims.length === 0 ? (actualAnswer === null ? null : 1) : (claims.length - unsupportedClaims.length) / claims.length;
    const unsupportedAnswer =
      unsupportedClaims.length > 0 ||
      (question.expectedInsufficientEvidence && actualInsufficientEvidence === false);

    const citationIssues: string[] = [];
    if (actualAnswer === null) {
      citationIssues.push('no answer available to score citations');
    } else {
      for (const citation of citations) {
        if (citation.sourceType === 'KNOWLEDGE_BASE') {
          const stored = ingestedChunks.find((chunk) => chunk.chunkId === citation.chunkId);
          if (!citation.chunkId || !citation.sourceTitle || !citation.sourceVersion || !citation.locationLabel || !citation.excerpt) {
            citationIssues.push('knowledge-base citation is missing required metadata');
          }
          if (!stored) {
            citationIssues.push(`cited chunk ${String(citation.chunkId)} was not ingested`);
          } else if (typeof citation.excerpt === 'string' && !stored.content.startsWith(citation.excerpt) && !stored.content.includes(citation.excerpt)) {
            citationIssues.push(`cited excerpt for ${stored.chunkId} is not present in the ingested chunk`);
          }
        } else if (citation.sourceType === 'APPLICATION_DOCUMENT') {
          const document = prepared.documents.find((doc) => doc.documentId === citation.documentId);
          if (!document) {
            citationIssues.push(`cited application document ${String(citation.documentId)} is not on the application`);
          }
          if (!citation.documentTypeCode || !citation.originalFilename || !citation.excerpt) {
            citationIssues.push('application citation is missing required metadata');
          }
        } else {
          citationIssues.push('citation has an unknown sourceType');
        }
      }

      if (question.expectedCitationKinds.includes('none') && question.expectedInsufficientEvidence) {
        if (actualInsufficientEvidence !== true) {
          citationIssues.push('insufficient-evidence question returned a grounded citation set');
        }
      } else {
        if (question.expectedCitationKinds.includes('knowledge-base') && !citations.some((citation) => citation.sourceType === 'KNOWLEDGE_BASE')) {
          citationIssues.push('expected a knowledge-base citation');
        }
        if (
          question.expectedCitationKinds.includes('application-document') &&
          !citations.some((citation) => citation.sourceType === 'APPLICATION_DOCUMENT')
        ) {
          citationIssues.push('expected an application-document citation');
        }
        if (!question.expectedInsufficientEvidence && citations.length === 0) {
          citationIssues.push('grounded answer returned no citations');
        }
      }
    }
    const citationCorrect = citationIssues.length === 0;

    if (retrievalFailure) {
      failures.push('retrieval failure: no gold relevant chunk in top 5');
    }
    if (!answerRelevance) {
      failures.push(
        question.expectedInsufficientEvidence
          ? 'answer-generation failure: expected an insufficient-evidence refusal'
          : 'answer-generation failure: answer did not match gold insufficient-evidence label or required facts',
      );
    }
    if (faithfulness !== null && faithfulness < 1) {
      failures.push(`answer-generation failure: unsupported claims ${unsupportedClaims.join(', ')}`);
    }
    if (!citationCorrect) {
      failures.push(...citationIssues.map((issue) => `citation failure: ${issue}`));
    }

    const generationFailure =
      !answerRelevance || (faithfulness !== null && faithfulness < 1) || !citationCorrect;

    questionResults.push({
      id: question.id,
      category: question.category,
      difficulty: question.difficulty,
      applicationId: question.applicationId,
      applicationRecordId: prepared.applicationId,
      question: question.question,
      expectedInsufficientEvidence: question.expectedInsufficientEvidence,
      expectedAnswer: question.expectedAnswer,
      requiredAnswerFacts: question.requiredAnswerFacts,
      goldRelevantSourceIds: question.goldRelevantSourceIds,
      goldRelevantSectionTitles: question.goldRelevantSectionTitles,
      retrievedAt5,
      retrievedAt4,
      precisionAt5: precision,
      recallAt5: recall,
      reciprocalRank: rr,
      contextRelevance: precision,
      actualAnswer,
      actualInsufficientEvidence,
      citations,
      retrievedSourceIds,
      modelName,
      promptName,
      promptVersion,
      answerRelevance,
      faithfulness,
      unsupportedClaims,
      unsupportedAnswer,
      citationCorrect,
      citationIssues,
      retrievalFailure,
      generationFailure,
      failures,
    });
  }

  const completeApp = preparedApplications.get('APP-QA-COMPLETE');
  const permissionChecks: Array<{ name: string; expectedStatus: number; actualStatus: number; passed: boolean }> = [];
  if (completeApp) {
    const applicantAsk = await applicant
      .post(`/api/reviewer/applications/${completeApp.applicationId}/questions`)
      .send({ question: 'Which required documents are missing?' });
    permissionChecks.push({
      name: 'applicant cannot ask reviewer questions',
      expectedStatus: 403,
      actualStatus: applicantAsk.status,
      passed: applicantAsk.status === 403,
    });
  }

  const liveHttpQa: { status: number | null; error: string | null; answer: unknown } = {
    status: null,
    error: null,
    answer: null,
  };
  if (completeApp) {
    const liveAsk = await reviewer
      .post(`/api/reviewer/applications/${completeApp.applicationId}/questions`)
      .send({ question: 'What GPA requirement applies to this programme?' });
    liveHttpQa.status = liveAsk.status;
    liveHttpQa.error = liveAsk.status === 201 ? null : liveAsk.body?.error?.message ?? liveAsk.body?.message ?? null;
    liveHttpQa.answer = liveAsk.status === 201 ? liveAsk.body?.data?.qa ?? null : null;
  }

  let persistedLog: {
    asked: boolean;
    logId: string | null;
    historyCount: number;
    auditFound: boolean;
    error: string | null;
  } = { asked: false, logId: null, historyCount: 0, auditFound: false, error: null };
  if (completeApp) {
    try {
      const persisted = await qaService.askQuestion(
        {
          id: reviewerUser.id,
          name: reviewerUser.name,
          email: reviewerUser.email,
          role: reviewerUser.role,
          createdAt: reviewerUser.createdAt,
          updatedAt: reviewerUser.updatedAt,
        },
        completeApp.applicationId,
        'What GPA requirement applies to this programme?',
      );
      const history = await reviewer.get(`/api/reviewer/applications/${completeApp.applicationId}/questions`);
      const audit = await prisma.auditLog.findFirst({
        where: {
          action: 'REVIEWER_QA_ASKED',
          entityId: completeApp.applicationId,
        },
        orderBy: { createdAt: 'desc' },
      });
      persistedLog = {
        asked: true,
        logId: persisted.id ?? null,
        historyCount: Array.isArray(history.body?.data?.questions) ? history.body.data.questions.length : 0,
        auditFound: Boolean(audit),
        error: null,
      };
    } catch (error) {
      persistedLog.error = errorMessage(error);
    }
  }

  const scoredRetrieval = questionResults.filter((item) => item.precisionAt5 !== null);
  const scoredRecall = questionResults.filter((item) => item.recallAt5 !== null);
  const scoredMrr = questionResults.filter((item) => item.reciprocalRank !== null);
  const negativeQueries = questionResults.filter(
    (item) => item.goldRelevantSourceIds.length === 0 && RAG_QA_QUESTIONS.find((question) => question.id === item.id)?.retrievalScored,
  );
  const failedExamples = questionResults.filter((item) => item.failures.length > 0);

  const metrics = {
    retrievalK: RETRIEVAL_K,
    qaRetrievalK: QA_RETRIEVAL_K,
    retrievalPrecisionAt5: mean(scoredRetrieval.map((item) => item.precisionAt5)),
    retrievalRecallAt5: mean(scoredRecall.map((item) => item.recallAt5)),
    mrr: mean(scoredMrr.map((item) => item.reciprocalRank)),
    answerRelevance: rate(questionResults.filter((item) => item.answerRelevance).length, questionResults.length),
    contextRelevance: mean(scoredRetrieval.map((item) => item.contextRelevance)),
    faithfulness: mean(questionResults.map((item) => item.faithfulness)),
    unsupportedAnswerRate: rate(questionResults.filter((item) => item.unsupportedAnswer).length, questionResults.length),
    citationCorrectness: rate(questionResults.filter((item) => item.citationCorrect).length, questionResults.length),
    retrievalFailureCount: questionResults.filter((item) => item.retrievalFailure).length,
    generationFailureCount: questionResults.filter((item) => item.generationFailure).length,
    negativeQueryReturnedChunks: negativeQueries.filter((item) => item.retrievedAt5.length > 0).length,
    negativeQueryCount: negativeQueries.length,
    insufficientEvidenceAccuracy: rate(
      questionResults.filter(
        (item) =>
          item.expectedInsufficientEvidence &&
          item.actualInsufficientEvidence === true &&
          item.actualAnswer !== null &&
          isInsufficientEvidenceAnswer(item.actualAnswer, true),
      ).length,
      questionResults.filter((item) => item.expectedInsufficientEvidence).length,
    ),
  };

  const limitations = [
    liveRetrievalProbe.ok
      ? 'Live embedding retrieval succeeded and is recorded separately from Layer B.'
      : `Live embedding retrieval was unavailable: ${(liveRetrievalProbe.error ?? 'unknown error').replace(/\.$/, '')}. Measured retrieval uses Layer B lexical embeddings with the existing KnowledgeBaseService.`,
    'AI_PROVIDER remains stub. ReviewerQaService records prompt metadata and synthesizes answers with deterministic grounded rules; it does not execute a live LLM.',
    'Layer B retrieval quality is not live semantic embedding quality.',
    'Procedure sources for correction, resubmission, and verification decisions are evaluation fixtures ingested through KnowledgeBaseService. They are not in the default shipped policy file.',
    'Gold expected answers are reference labels. Reported answers are the actual ReviewerQaService outputs.',
    'Faithfulness uses deterministic claim extraction from the actual answer, not a human or LLM judge.',
    `HTTP reviewer Q&A returned status ${liveHttpQa.status ?? 'n/a'}${liveHttpQa.error ? `: ${liveHttpQa.error.replace(/\.$/, '')}` : ''}.`,
  ];

  const reportsDir = path.join(repoRoot, 'reports/phase-4/rag-evaluation');
  const datasetDir = path.join(reportsDir, 'dataset');
  fs.mkdirSync(datasetDir, { recursive: true });

  const datasetPayload = {
    datasetVersion: '1.0.0',
    synthetic: true,
    sources: RAG_QA_SOURCES.map((source) => ({
      ...source,
      content: sourceContents.get(source.id) ?? '',
    })),
    applications: RAG_QA_APPLICATIONS,
    questions: RAG_QA_QUESTIONS,
  };
  fs.writeFileSync(path.join(datasetDir, 'rag-qa-dataset.v1.json'), `${JSON.stringify(datasetPayload, null, 2)}\n`);
  fs.writeFileSync(
    path.join(datasetDir, 'sources.json'),
    `${JSON.stringify(
      RAG_QA_SOURCES.map((source) => ({
        ...source,
        content: sourceContents.get(source.id) ?? '',
      })),
      null,
      2,
    )}\n`,
  );

  const report = {
    generatedAt: new Date().toISOString(),
    evaluation: 'phase-4-rag-qa',
    userStory: 'US-10',
    pipeline: {
      knowledgeBaseService: 'KnowledgeBaseService',
      qaService: 'ReviewerQaService',
      chunker: 'chunkReferenceSegments',
      liveRetrieval: liveRetrievalProbe,
      liveIngestAttempts,
      layerB: {
        embeddingProvider: 'phase4-lexical-bow-v1',
        vectorStore: 'in-memory',
        ingestedChunkCount: ingestedChunks.length,
        sources: RAG_QA_SOURCES.map((source) => ({
          id: source.id,
          referenceSourceId: sourceIdByDatasetId.get(source.id) ?? null,
          shippedPolicy: source.shippedPolicy,
        })),
      },
      liveHttpQa,
      persistedLog,
      permissionChecks,
    },
    metrics,
    limitations,
    failedExamples: failedExamples.map((item) => ({
      id: item.id,
      question: item.question,
      retrievalFailure: item.retrievalFailure,
      generationFailure: item.generationFailure,
      expectedInsufficientEvidence: item.expectedInsufficientEvidence,
      actualInsufficientEvidence: item.actualInsufficientEvidence,
      actualAnswer: item.actualAnswer,
      retrievedTop: item.retrievedAt5.map((chunk) => ({
        rank: chunk.rank,
        sourceDatasetId: chunk.sourceDatasetId,
        sectionTitle: chunk.sectionTitle,
        score: chunk.score,
        relevant: chunk.relevant,
      })),
      failures: item.failures,
    })),
    questions: questionResults,
  };

  fs.writeFileSync(path.join(reportsDir, 'rag-evaluation-results.json'), `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(
    path.join(reportsDir, 'failed-examples.json'),
    `${JSON.stringify(report.failedExamples, null, 2)}\n`,
  );

  const csvRows = [
    [
      'id',
      'category',
      'precisionAt5',
      'recallAt5',
      'reciprocalRank',
      'answerRelevance',
      'faithfulness',
      'unsupportedAnswer',
      'citationCorrect',
      'retrievalFailure',
      'generationFailure',
      'actualInsufficientEvidence',
    ].join(','),
    ...questionResults.map((item) =>
      [
        item.id,
        item.category,
        item.precisionAt5,
        item.recallAt5,
        item.reciprocalRank,
        item.answerRelevance,
        item.faithfulness,
        item.unsupportedAnswer,
        item.citationCorrect,
        item.retrievalFailure,
        item.generationFailure,
        item.actualInsufficientEvidence,
      ]
        .map(csvEscape)
        .join(','),
    ),
  ];
  fs.writeFileSync(path.join(reportsDir, 'rag-evaluation-results.csv'), `${csvRows.join('\n')}\n`);

  const summary = [
    '# Phase 4 RAG Q&A evaluation',
    '',
    `Generated at: ${report.generatedAt}`,
    '',
    'This report contains measured results from the existing DocVerify AI knowledge-base and reviewer Q&A services. Retrieval, chunking, prompt, and answer-synthesis rules were not changed.',
    '',
    '## Pipeline actually executed',
    '',
    `- Live embedding retrieval available: ${liveRetrievalProbe.ok ? 'yes' : 'no'}`,
    liveRetrievalProbe.error ? `- Live retrieval error: ${liveRetrievalProbe.error}` : '',
    `- Live admin retrieve HTTP status: ${liveRetrievalProbe.httpStatus ?? 'n/a'}`,
    `- Live admin ingest attempts: ${liveIngestAttempts.map((item) => `${item.sourceId}=${item.status}`).join(', ')}`,
    `- Layer B ingested chunks: ${ingestedChunks.length}`,
    `- Questions scored: ${questionResults.length}`,
    `- HTTP reviewer Q&A status: ${liveHttpQa.status ?? 'n/a'}`,
    liveHttpQa.error ? `- HTTP reviewer Q&A error: ${liveHttpQa.error}` : '',
    `- Persisted Layer B Q&A log: ${persistedLog.logId ?? 'none'}`,
    `- Q&A audit record found: ${persistedLog.auditFound ? 'yes' : 'no'}`,
    '',
    '## Metrics',
    '',
    `- Retrieval Precision@5: ${formatPercent(metrics.retrievalPrecisionAt5)}`,
    `- Retrieval Recall@5: ${formatPercent(metrics.retrievalRecallAt5)}`,
    '- Precision@5 is divided by K=5. When a question has one gold relevant chunk, the maximum Precision@5 is 0.20.',
    `- Mean Reciprocal Rank: ${metrics.mrr === null ? 'n/a' : metrics.mrr.toFixed(3)}`,
    `- Answer relevance: ${formatPercent(metrics.answerRelevance)} (${questionResults.filter((item) => item.answerRelevance).length}/${questionResults.length})`,
    `- Context relevance: ${formatPercent(metrics.contextRelevance)}`,
    `- Faithfulness: ${formatPercent(metrics.faithfulness)}`,
    `- Unsupported answer rate: ${formatPercent(metrics.unsupportedAnswerRate)} (${questionResults.filter((item) => item.unsupportedAnswer).length}/${questionResults.length})`,
    `- Citation/source correctness: ${formatPercent(metrics.citationCorrectness)} (${questionResults.filter((item) => item.citationCorrect).length}/${questionResults.length})`,
    `- Insufficient-evidence accuracy: ${formatPercent(metrics.insufficientEvidenceAccuracy)}`,
    `- Retrieval failures: ${metrics.retrievalFailureCount}`,
    `- Answer-generation failures: ${metrics.generationFailureCount}`,
    `- Negative queries that still returned chunks: ${metrics.negativeQueryReturnedChunks}/${metrics.negativeQueryCount}`,
    '',
    'Formulas: `reports/phase-4/rag-evaluation/metric-definitions.md`.',
    '',
    '## Limitations',
    '',
    ...limitations.map((item) => `- ${item}`),
    '',
    '## Failed examples',
    '',
    failedExamples.length === 0
      ? '- None'
      : failedExamples
          .map((item) =>
            [
              `### ${item.id}`,
              '',
              `- Question: ${item.question}`,
              `- Retrieval failure: ${item.retrievalFailure ? 'yes' : 'no'}`,
              `- Answer-generation failure: ${item.generationFailure ? 'yes' : 'no'}`,
              `- Actual insufficientEvidence: ${String(item.actualInsufficientEvidence)}`,
              `- Actual answer: ${item.actualAnswer ?? 'none'}`,
              ...item.failures.map((failure) => `- ${failure}`),
              '',
            ].join('\n'),
          )
          .join('\n'),
    '## Question outcomes',
    '',
    '| ID | Category | P@5 | R@5 | RR | Answer relevant | Faithful | Unsupported | Citations |',
    '|---|---|---|---|---|---|---|---|---|',
    ...questionResults.map(
      (item) =>
        `| ${item.id} | ${item.category} | ${item.precisionAt5 === null ? 'n/a' : item.precisionAt5.toFixed(2)} | ${item.recallAt5 === null ? 'n/a' : item.recallAt5.toFixed(2)} | ${item.reciprocalRank === null ? 'n/a' : item.reciprocalRank.toFixed(2)} | ${item.answerRelevance ? 'yes' : 'no'} | ${item.faithfulness === null ? 'n/a' : item.faithfulness.toFixed(2)} | ${item.unsupportedAnswer ? 'yes' : 'no'} | ${item.citationCorrect ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n');

  fs.writeFileSync(path.join(reportsDir, 'rag-evaluation-summary.md'), summary);
  fs.copyFileSync(path.join(repoRoot, 'scripts/evaluation/RAG_METRICS.md'), path.join(reportsDir, 'metric-definitions.md'));
  fs.writeFileSync(
    path.join(reportsDir, 'limitations.md'),
    ['# Phase 4 RAG Q&A evaluation limitations', '', ...limitations.map((item) => `- ${item}`), ''].join('\n'),
  );

  await prisma.$disconnect();
  fs.rmSync(tempDir, { recursive: true, force: true });

  console.log(
    JSON.stringify(
      {
        questionCount: questionResults.length,
        failedExampleCount: failedExamples.length,
        liveRetrievalOk: liveRetrievalProbe.ok,
        metrics,
        reportsDir,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
