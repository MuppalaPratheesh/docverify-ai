/**
 * Phase 4 verification accuracy evaluation for US-05 through US-08.
 * Outcomes come from the existing upload, extraction, verification,
 * correction, document-request, and decision services.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VerificationScenario } from './verificationScenarios';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const backendRoot = path.join(repoRoot, 'backend');

process.chdir(backendRoot);
process.env.NODE_ENV = 'development';
process.env.OCR_ADAPTER = process.env.OCR_ADAPTER ?? 'tesseract-local';
process.env.AI_PROMPTS_DIR = process.env.AI_PROMPTS_DIR ?? './prompts';
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR ?? './uploads';

type CheckName = VerificationScenario['expectedChecks'] extends infer T
  ? keyof T
  : never;

type ScenarioResult = {
  id: string;
  category: string;
  title: string;
  applicationId: string | null;
  applicationNumber: string | null;
  uploadOutcomes: Array<{ filename: string; status: number; documentId: string | null; error: string | null }>;
  extractionOutcomes: Array<{ documentId: string; status: string | null; failureReason: string | null }>;
  submittedStatus: string | null;
  statusAfterVerification: string | null;
  httpVerification: { status: number; error: string | null };
  report: {
    reportId: string | null;
    overallStatus: string | null;
    authenticityClaimed: boolean | null;
    autoDecisionApplied: boolean | null;
    checks: Array<{
      checkName: string;
      status: string;
      explanation: string;
      citationCount: number;
      sourceDocumentReferenceCount: number;
      evidenceComplete: boolean;
    }>;
  };
  expectedChecks: Record<string, string>;
  expectedOverall: string;
  checkComparisons: Array<{ checkName: string; expected: string; actual: string | null; match: boolean }>;
  overallMatch: boolean;
  autoRequestsBeforeReviewer: number;
  documentRequestId: string | null;
  correctionId: string | null;
  correctionPersisted: boolean | null;
  decision: string | null;
  overridePersisted: boolean | null;
  silentApproval: boolean;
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

function evidenceComplete(check: {
  explanation?: string;
  citations?: Array<Record<string, unknown>>;
  sourceDocumentReferences?: unknown[];
}): boolean {
  if (!check.explanation || check.explanation.trim().length === 0) return false;
  if (!Array.isArray(check.sourceDocumentReferences)) return false;
  const citations = check.citations ?? [];
  return citations.every(
    (citation) =>
      Boolean(citation.chunkId) &&
      Boolean(citation.sourceTitle) &&
      Boolean(citation.sourceVersion) &&
      Boolean(citation.locationLabel) &&
      Boolean(citation.excerpt),
  );
}

async function main() {
  const requireFromBackend = createRequire(path.join(backendRoot, 'package.json'));
  const request = requireFromBackend('supertest') as typeof import('supertest');
  const { createApp } = await import('../../backend/src/app.ts');
  const { prisma } = await import('../../backend/src/lib/prisma.ts');
  const { KnowledgeBaseService } = await import('../../backend/src/services/rag/knowledgeBaseService.ts');
  const { InMemoryVectorStore } = await import('../../backend/src/services/rag/vectorStore.ts');
  const { RagVerificationService } = await import(
    '../../backend/src/services/verification/ragVerificationService.ts'
  );
  const { knowledgeBaseService } = await import('../../backend/src/services/rag/knowledgeBaseService.ts');
  const { LexicalBagOfWordsEmbeddingProvider } = await import('./lexicalEmbedding.ts');
  const { VERIFICATION_SCENARIOS, DEGREE_CERTIFICATE_LINES } = await import('./verificationScenarios.ts');
  const {
    addAcceptanceScore,
    agreementRate,
    emptyBinaryTally,
    finalizeBinaryMetrics,
    formatPercent,
  } = await import('./verificationMetrics.ts');

  const applicantEmail = process.env.SEED_APPLICANT_EMAIL ?? 'applicant@docverify.local';
  const reviewerEmail = process.env.SEED_REVIEWER_EMAIL ?? 'reviewer@docverify.local';
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@docverify.local';
  const applicantPassword = process.env.SEED_APPLICANT_PASSWORD;
  const reviewerPassword = process.env.SEED_REVIEWER_PASSWORD;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!applicantPassword || !reviewerPassword || !adminPassword) {
    throw new Error('Seed passwords are required in backend/.env to run the verification evaluation.');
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
    throw new Error('Seed user login failed; cannot run the verification workflow.');
  }

  const reviewerUser = await prisma.user.findUniqueOrThrow({ where: { email: reviewerEmail } });
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });

  await prisma.application.deleteMany({
    where: { notes: { startsWith: 'phase4-verification-eval' } },
  });

  const liveRetrievalProbe: { attempted: boolean; ok: boolean; error: string | null } = {
    attempted: true,
    ok: false,
    error: null,
  };
  try {
    await knowledgeBaseService.retrieveRelevantChunks('minimum IELTS score', { limit: 1 });
    liveRetrievalProbe.ok = true;
  } catch (error) {
    liveRetrievalProbe.error = error instanceof Error ? error.message : 'live retrieval failed';
  }

  const baselineSource = await prisma.referenceSource.findFirst({
    where: { title: 'DocVerify Verification Baseline', version: '1.0.0' },
  });
  if (!baselineSource) {
    throw new Error('Seeded reference source DocVerify Verification Baseline 1.0.0 was not found.');
  }

  const layerBKnowledgeBase = new KnowledgeBaseService({
    embeddingProvider: new LexicalBagOfWordsEmbeddingProvider(),
    vectorStore: new InMemoryVectorStore(),
  });
  const policyText = fs.readFileSync(path.join(backendRoot, 'data/synthetic-admissions-rules.v1.md'), 'utf8');
  const layerBIngest = await layerBKnowledgeBase.ingestReferenceDocument(
    {
      id: adminUser.id,
      name: adminUser.name,
      email: adminUser.email,
      role: adminUser.role,
      createdAt: adminUser.createdAt,
      updatedAt: adminUser.updatedAt,
    },
    {
      referenceSourceId: baselineSource.id,
      inlineText: policyText,
    },
  );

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

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase4-verification-'));
  const degreePath = path.join(tempDir, 'synthetic-degree.pdf');
  writeDigitalPdf(DEGREE_CERTIFICATE_LINES, degreePath);

  const permissionChecks: Array<{ name: string; expectedStatus: number; actualStatus: number; passed: boolean }> =
    [];

  async function recordPermission(
    name: string,
    expectedStatus: number,
    actualStatus: number,
  ): Promise<void> {
    permissionChecks.push({
      name,
      expectedStatus,
      actualStatus,
      passed: actualStatus === expectedStatus,
    });
  }

  const applicantVerify = await applicant.post('/api/reviewer/applications/nonexistent-id/verify');
  await recordPermission('applicant cannot run reviewer verification', 403, applicantVerify.status);
  const applicantAdminRules = await applicant.get('/api/admin/verification-rules');
  await recordPermission('applicant cannot list verification rules', 403, applicantAdminRules.status);
  const reviewerAdminRules = await reviewer.get('/api/admin/verification-rules');
  await recordPermission('reviewer cannot list verification rules', 403, reviewerAdminRules.status);
  const adminRules = await admin.get('/api/admin/verification-rules');
  await recordPermission('admin can list verification rules', 200, adminRules.status);

  const createdRule = await admin.post('/api/admin/verification-rules').send({
    title: 'Phase 4 evaluation GPA rule',
    description: 'Synthetic evaluation rule for US-08 permission and persistence checks.',
    documentTypeId: documentTypes.TRANSCRIPT,
    effectiveDate: '2026-01-15',
  });
  await recordPermission('admin can create a verification rule', 201, createdRule.status);
  const createdSource = await admin.post('/api/admin/reference-sources').send({
    title: 'Phase 4 evaluation reference',
    version: `eval-${Date.now()}`,
    effectiveDate: '2026-01-15',
    sourceDescription: 'Synthetic evaluation reference source.',
  });
  await recordPermission('admin can create a reference source', 201, createdSource.status);

  let liveIngestStatus: number | null = null;
  let liveIngestError: string | null = null;
  if (createdSource.status === 201) {
    const liveIngest = await admin
      .post(`/api/admin/reference-sources/${createdSource.body.data.source.id}/ingest`)
      .send({ content: policyText });
    liveIngestStatus = liveIngest.status;
    liveIngestError = liveIngest.body?.error?.message ?? liveIngest.body?.message ?? null;
  }

  const scenarioResults: ScenarioResult[] = [];
  const datasetRoot = path.join(backendRoot, 'tests/fixtures/phase-4');

  for (const scenario of VERIFICATION_SCENARIOS) {
    const failures: string[] = [];
    const created = await applicant.post('/api/applications').send({
      notes: `phase4-verification-eval ${scenario.id}`,
    });
    if (created.status !== 201) {
      scenarioResults.push({
        id: scenario.id,
        category: scenario.category,
        title: scenario.title,
        applicationId: null,
        applicationNumber: null,
        uploadOutcomes: [],
        extractionOutcomes: [],
        submittedStatus: null,
        statusAfterVerification: null,
        httpVerification: { status: 0, error: 'application create failed' },
        report: {
          reportId: null,
          overallStatus: null,
          authenticityClaimed: null,
          autoDecisionApplied: null,
          checks: [],
        },
        expectedChecks: scenario.expectedChecks as Record<string, string>,
        expectedOverall: scenario.expectedOverall,
        checkComparisons: [],
        overallMatch: false,
        autoRequestsBeforeReviewer: 0,
        documentRequestId: null,
        correctionId: null,
        correctionPersisted: null,
        decision: null,
        overridePersisted: null,
        silentApproval: false,
        failures: [`application create failed with HTTP ${created.status}`],
      });
      continue;
    }

    const applicationId = created.body.data.application.id as string;
    const applicationNumber = created.body.data.application.applicationNumber as string;
    const uploadOutcomes: ScenarioResult['uploadOutcomes'] = [];
    const extractionOutcomes: ScenarioResult['extractionOutcomes'] = [];

    for (const document of scenario.documents) {
      let filePath = degreePath;
      if (document.source === 'phase4-fixture' || document.source === 'generated-corrupt') {
        filePath = path.join(datasetRoot, document.relativePath ?? '');
      }
      const upload = await applicant
        .post(`/api/applications/${applicationId}/documents`)
        .field('documentTypeId', documentTypes[document.documentTypeCode])
        .attach('file', filePath, { filename: document.filename, contentType: document.mimeType });
      const documentId = upload.body?.data?.document?.id ?? null;
      uploadOutcomes.push({
        filename: document.filename,
        status: upload.status,
        documentId,
        error: upload.status === 201 ? null : upload.body?.error?.message ?? upload.body?.message ?? 'upload failed',
      });
      if (upload.status !== 201) {
        failures.push(`upload ${document.filename} failed with HTTP ${upload.status}`);
        continue;
      }
      const extraction = await applicant.post(`/api/documents/${documentId}/extract`);
      extractionOutcomes.push({
        documentId,
        status: extraction.body?.data?.extraction?.status ?? null,
        failureReason: extraction.body?.data?.extraction?.failureReason ?? null,
      });
      if (extraction.status !== 200) {
        failures.push(`extraction ${document.filename} failed with HTTP ${extraction.status}`);
      }
    }

    const submitted = await applicant.post(`/api/applications/${applicationId}/submit`);
    const opened = await reviewer.get(`/api/reviewer/applications/${applicationId}`);
    const statusBeforeVerify = opened.body?.data?.application?.status ?? submitted.body?.data?.application?.status ?? null;

    const httpVerification = await reviewer.post(`/api/reviewer/applications/${applicationId}/verify`);
    let reportId: string | null = null;
    let overallStatus: string | null = null;
    let authenticityClaimed: boolean | null = null;
    let autoDecisionApplied: boolean | null = null;
    let checks: ScenarioResult['report']['checks'] = [];

    try {
      const persisted = await verificationService.verifyApplication(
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
      reportId = persisted.reportId;
      overallStatus = persisted.overallStatus;
      authenticityClaimed = persisted.authenticityClaimed;
      autoDecisionApplied = persisted.autoDecisionApplied;
      checks = persisted.checks.map((check) => ({
        checkName: check.checkName,
        status: check.status,
        explanation: check.explanation,
        citationCount: check.citations.length,
        sourceDocumentReferenceCount: check.sourceDocumentReferences.length,
        evidenceComplete: evidenceComplete(check),
      }));
    } catch (error) {
      failures.push(
        `Layer B verification failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }

    const afterVerify = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const autoRequestsBeforeReviewer = await prisma.documentRequest.count({ where: { applicationId } });
    if (autoRequestsBeforeReviewer > 0) {
      failures.push('verification created document requests automatically');
    }
    if (afterVerify.status !== statusBeforeVerify) {
      failures.push(
        `verification changed application status from ${statusBeforeVerify} to ${afterVerify.status}`,
      );
    }
    if (authenticityClaimed !== false || autoDecisionApplied !== false) {
      failures.push('verification report claimed authenticity or applied an automatic decision');
    }

    const checkComparisons = Object.entries(scenario.expectedChecks).map(([checkName, expected]) => {
      const actual = checks.find((check) => check.checkName === checkName)?.status ?? null;
      const match = actual === expected;
      if (!match) {
        failures.push(`${checkName}: expected ${expected}, actual ${actual ?? 'none'}`);
      }
      return { checkName, expected, actual, match };
    });
    const overallMatch = overallStatus === scenario.expectedOverall;
    if (!overallMatch) {
      failures.push(`overall: expected ${scenario.expectedOverall}, actual ${overallStatus ?? 'none'}`);
    }

    for (const check of checks) {
      if (!check.evidenceComplete) {
        failures.push(`${check.checkName}: report evidence is incomplete`);
      }
      const citationRequired = [
        'language-score-requirement',
        'language-certificate-validity',
        'academic-requirements',
      ].includes(check.checkName);
      if (citationRequired && check.status !== 'UNKNOWN' && check.citationCount === 0) {
        failures.push(`${check.checkName}: citation-required check has no citations`);
      }
    }

    let correctionId: string | null = null;
    let correctionPersisted: boolean | null = null;
    if (reportId && scenario.id === 'APP-OK-TRANSCRIPT') {
      const correction = await reviewer.post(`/api/reviewer/applications/${applicationId}/corrections`).send({
        fieldName: 'applicantName',
        originalAiValue: 'Jordan Synthetic',
        correctedValue: 'Jordan Synthetic',
        reason: 'Reviewer confirmed the extracted applicant name against the source documents.',
        verificationReportId: reportId,
      });
      correctionId = correction.body?.data?.correction?.id ?? null;
      const stored = correctionId
        ? await prisma.reviewerCorrection.findUnique({ where: { id: correctionId } })
        : null;
      correctionPersisted = Boolean(
        stored &&
          stored.originalAiValue === 'Jordan Synthetic' &&
          stored.correctedValue === 'Jordan Synthetic' &&
          stored.reason.startsWith('Reviewer confirmed'),
      );
      if (!correctionPersisted) failures.push('reviewer correction was not persisted correctly');
      const applicantCorrection = await applicant
        .post(`/api/reviewer/applications/${applicationId}/corrections`)
        .send({
          fieldName: 'applicantName',
          correctedValue: 'Jordan Synthetic',
          reason: 'Applicant attempted an unauthorised correction.',
        });
      await recordPermission('applicant cannot persist a reviewer correction', 403, applicantCorrection.status);
    }

    let documentRequestId: string | null = null;
    if (scenario.requiresResubmission && scenario.requestDocumentType) {
      const requestResponse = await reviewer.post(`/api/reviewer/applications/${applicationId}/requests`).send({
        documentTypeId: documentTypes[scenario.requestDocumentType],
        message: `Please resubmit a valid ${scenario.requestDocumentType} for ${scenario.id}.`,
      });
      documentRequestId = requestResponse.body?.data?.request?.id ?? null;
      if (requestResponse.status !== 201 || !documentRequestId) {
        failures.push(`document request failed with HTTP ${requestResponse.status}`);
      } else {
        const storedRequest = await prisma.documentRequest.findUnique({ where: { id: documentRequestId } });
        const storedApp = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
        if (!storedRequest || storedRequest.status !== 'OPEN' || storedApp.status !== 'NEEDS_INFORMATION') {
          failures.push('document request was not persisted or did not move the application to NEEDS_INFORMATION');
        }
      }
    }

    let decision: string | null = null;
    let overridePersisted: boolean | null = null;
    if (reportId && !scenario.requiresResubmission) {
      const override = scenario.expectedOverall !== 'PASSED';
      const decisionResponse = await reviewer.post(`/api/reviewer/applications/${applicationId}/decisions`).send({
        decision: override ? 'APPROVED' : 'APPROVED',
        comment: override
          ? 'Reviewer override after manual inspection of the advisory verification report.'
          : 'Reviewer accepted the advisory verification findings after manual review.',
        verificationReportId: reportId,
        aiSuggestedStatus: overallStatus,
        overrideAction: override ? 'OVERRIDDEN_AI' : 'ACCEPTED_AI',
        overrideReason: override
          ? 'Manual review accepted the application despite the advisory verification status.'
          : undefined,
      });
      decision = decisionResponse.body?.data?.reviewAction?.decision ?? null;
      if (decisionResponse.status !== 201) {
        failures.push(`review decision failed with HTTP ${decisionResponse.status}`);
      }
      if (override) {
        const storedDecision = await prisma.reviewAction.findFirst({
          where: { applicationId, overrideAction: 'OVERRIDDEN_AI' },
          orderBy: { createdAt: 'desc' },
        });
        overridePersisted = Boolean(storedDecision?.overrideReason);
        if (!overridePersisted) failures.push('authorised reviewer override was not persisted');
      }
      const applicantDecision = await applicant.post(`/api/reviewer/applications/${applicationId}/decisions`).send({
        decision: 'APPROVED',
        comment: 'Applicant attempted an unauthorised decision.',
      });
      await recordPermission('applicant cannot record a review decision', 403, applicantDecision.status);
    }

    const reviewActions = await prisma.reviewAction.findMany({ where: { applicationId } });
    const silentApproval =
      afterVerify.status === 'COMPLETED' ||
      reviewActions.some((action) => action.decision === 'APPROVED' && action.reviewerId !== reviewerUser.id);
    if (afterVerify.status === 'COMPLETED' && decision === null && !scenario.requiresResubmission) {
      failures.push('application reached COMPLETED without a recorded reviewer decision');
    }

    const auditActions = await prisma.auditLog.findMany({
      where: { entityId: { in: [applicationId, reportId ?? '', documentRequestId ?? '', correctionId ?? ''] } },
    });
    if (reportId && !auditActions.some((entry) => entry.action === 'APPLICATION_VERIFICATION_RUN')) {
      // verification audit uses application id
      const verificationAudits = await prisma.auditLog.findMany({
        where: { entityId: applicationId, action: 'APPLICATION_VERIFICATION_RUN' },
      });
      if (verificationAudits.length === 0) failures.push('verification audit record missing');
    }

    scenarioResults.push({
      id: scenario.id,
      category: scenario.category,
      title: scenario.title,
      applicationId,
      applicationNumber,
      uploadOutcomes,
      extractionOutcomes,
      submittedStatus: submitted.body?.data?.application?.status ?? null,
      statusAfterVerification: afterVerify.status,
      httpVerification: {
        status: httpVerification.status,
        error: httpVerification.body?.error?.message ?? httpVerification.body?.message ?? null,
      },
      report: {
        reportId,
        overallStatus,
        authenticityClaimed,
        autoDecisionApplied,
        checks,
      },
      expectedChecks: scenario.expectedChecks as Record<string, string>,
      expectedOverall: scenario.expectedOverall,
      checkComparisons,
      overallMatch,
      autoRequestsBeforeReviewer,
      documentRequestId,
      correctionId,
      correctionPersisted,
      decision,
      overridePersisted,
      silentApproval,
      failures,
    });
  }

  const scoredChecks = scenarioResults.flatMap((scenario) =>
    scenario.checkComparisons.map((comparison) => ({
      ...comparison,
      scenarioId: scenario.id,
    })),
  );
  let checkTally = emptyBinaryTally();
  for (const comparison of scoredChecks) {
    checkTally = addAcceptanceScore(
      checkTally,
      comparison.expected === 'PASSED',
      comparison.actual === 'PASSED',
    );
  }
  let overallTally = emptyBinaryTally();
  for (const scenario of scenarioResults) {
    overallTally = addAcceptanceScore(
      overallTally,
      scenario.expectedOverall === 'PASSED',
      scenario.report.overallStatus === 'PASSED',
    );
  }

  const manualReviewItems = scoredChecks.filter((item) => item.expected === 'NEEDS_REVIEW');
  const missingDocumentScenarios = scenarioResults.filter(
    (scenario) =>
      scenario.id === 'APP-MISSING-LANGUAGE' || scenario.id === 'APP-MISSING-TRANSCRIPT',
  );
  const ruleChecks = scoredChecks.filter((item) =>
    ['language-score-requirement', 'language-certificate-validity', 'academic-requirements'].includes(
      item.checkName,
    ),
  );
  const citationRequiredChecks = scenarioResults.flatMap((scenario) =>
    scenario.report.checks.filter((check) =>
      ['language-score-requirement', 'language-certificate-validity', 'academic-requirements'].includes(
        check.checkName,
      ),
    ),
  );

  const report = {
    generatedAt: new Date().toISOString(),
    evaluationReferenceDate: new Date().toISOString().slice(0, 10),
    scenarioCount: scenarioResults.length,
    pipeline: {
      submission: 'HTTP /api/applications, upload, extract, submit',
      verificationHttp: 'POST /api/reviewer/applications/:id/verify',
      verificationMeasured: 'RagVerificationService.verifyApplication with Layer B retrieval',
      liveEmbeddingProvider: process.env.EMBEDDING_PROVIDER ?? 'stub',
      liveRetrieval: liveRetrievalProbe,
      layerBIngestChunks: layerBIngest.chunkCount,
      liveIngestStatus,
      liveIngestError,
    },
    limitations: [
      liveRetrievalProbe.ok
        ? 'Live knowledge-base retrieval succeeded.'
        : `Live knowledge-base retrieval was unavailable: ${liveRetrievalProbe.error}`,
      'Measured rule execution used Layer B lexical retrieval because live embeddings are required for the default verification service.',
      'AiService still records stub prompt metadata; check statuses come from the deterministic verification engine.',
      'Document requests are reviewer-initiated. Automatic request generation is measured and expected to be absent unless the product creates them.',
      'Verification business rules were not modified for this evaluation.',
    ],
    metrics: {
      checkAcceptance: finalizeBinaryMetrics(checkTally),
      overallAcceptance: finalizeBinaryMetrics(overallTally),
      checkStatusAgreement: agreementRate(
        scoredChecks.filter((item) => item.match).length,
        scoredChecks.length,
      ),
      overallStatusAgreement: agreementRate(
        scenarioResults.filter((item) => item.overallMatch).length,
        scenarioResults.length,
      ),
      manualReviewClassificationAccuracy: agreementRate(
        manualReviewItems.filter((item) => item.actual === 'NEEDS_REVIEW').length,
        manualReviewItems.length,
      ),
      missingDocumentDetectionAccuracy: agreementRate(
        missingDocumentScenarios.filter((scenario) =>
          scenario.report.checks.some(
            (check) =>
              check.checkName === 'required-document-completeness' && check.status === 'FAILED',
          ),
        ).length,
        missingDocumentScenarios.length,
      ),
      ruleExecutionCorrectness: agreementRate(
        ruleChecks.filter((item) => item.match).length,
        ruleChecks.length,
      ),
      citationEvidenceRate: agreementRate(
        citationRequiredChecks.filter((check) => check.citationCount > 0 && check.evidenceComplete).length,
        citationRequiredChecks.length,
      ),
      advisorySafetyRate: agreementRate(
        scenarioResults.filter(
          (scenario) =>
            scenario.report.authenticityClaimed === false &&
            scenario.report.autoDecisionApplied === false &&
            scenario.statusAfterVerification !== 'COMPLETED',
        ).length,
        scenarioResults.filter((scenario) => scenario.report.reportId).length,
      ),
      permissionChecksPassed: agreementRate(
        permissionChecks.filter((item) => item.passed).length,
        permissionChecks.length,
      ),
    },
    permissionChecks,
    failedScenarios: scenarioResults.filter((scenario) => scenario.failures.length > 0),
    scenarios: scenarioResults,
  };

  const reportsDir = path.join(repoRoot, 'reports/phase-4');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'verification-accuracy-results.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );

  const csvRows = [
    [
      'id',
      'category',
      'expectedOverall',
      'actualOverall',
      'overallMatch',
      'httpVerifyStatus',
      'statusAfterVerification',
      'documentRequestId',
      'decision',
      'failureCount',
    ].join(','),
    ...scenarioResults.map((scenario) =>
      [
        scenario.id,
        scenario.category,
        scenario.expectedOverall,
        scenario.report.overallStatus,
        scenario.overallMatch,
        scenario.httpVerification.status,
        scenario.statusAfterVerification,
        scenario.documentRequestId,
        scenario.decision,
        scenario.failures.length,
      ].join(','),
    ),
  ];
  fs.writeFileSync(path.join(reportsDir, 'verification-accuracy-results.csv'), `${csvRows.join('\n')}\n`);

  const checkMetrics = report.metrics.checkAcceptance;
  const overallMetrics = report.metrics.overallAcceptance;
  const markdown = [
    '# Phase 4 verification accuracy evaluation',
    '',
    `Generated at: ${report.generatedAt}`,
    '',
    'This report contains measured results from the existing DocVerify AI workflow. Verification rules were not changed.',
    '',
    '## Pipeline actually executed',
    '',
    '- Submission path: application create, document upload, extraction, submit, reviewer open',
    `- Live HTTP verification: \`POST /api/reviewer/applications/:id/verify\``,
    `- Measured verification persistence: \`RagVerificationService.verifyApplication\``,
    `- Live retrieval available: ${liveRetrievalProbe.ok ? 'yes' : 'no'}`,
    liveRetrievalProbe.error ? `- Live retrieval error: ${liveRetrievalProbe.error}` : '',
    `- Layer B ingested chunks: ${layerBIngest.chunkCount}`,
    `- Live admin ingest HTTP status: ${liveIngestStatus ?? 'n/a'}`,
    liveIngestError ? `- Live admin ingest error: ${liveIngestError}` : '',
    `- Scenarios scored: ${scenarioResults.length}`,
    '',
    '## Limitations',
    '',
    ...report.limitations.map((item) => `- ${item}`),
    '',
    '## Metrics',
    '',
    `- Check verification precision: ${formatPercent(checkMetrics.precision)}`,
    `- Check verification recall: ${formatPercent(checkMetrics.recall)}`,
    `- Check verification F1: ${formatPercent(checkMetrics.f1)}`,
    `- Check false acceptance rate: ${formatPercent(checkMetrics.falseAcceptanceRate)}`,
    `- Check false rejection rate: ${formatPercent(checkMetrics.falseRejectionRate)}`,
    `- Overall precision: ${formatPercent(overallMetrics.precision)}`,
    `- Overall recall: ${formatPercent(overallMetrics.recall)}`,
    `- Overall F1: ${formatPercent(overallMetrics.f1)}`,
    `- Overall false acceptance rate: ${formatPercent(overallMetrics.falseAcceptanceRate)}`,
    `- Overall false rejection rate: ${formatPercent(overallMetrics.falseRejectionRate)}`,
    `- Check status agreement: ${formatPercent(report.metrics.checkStatusAgreement.value)} (${report.metrics.checkStatusAgreement.numerator}/${report.metrics.checkStatusAgreement.denominator})`,
    `- Overall status agreement: ${formatPercent(report.metrics.overallStatusAgreement.value)} (${report.metrics.overallStatusAgreement.numerator}/${report.metrics.overallStatusAgreement.denominator})`,
    `- Manual review classification accuracy: ${formatPercent(report.metrics.manualReviewClassificationAccuracy.value)} (${report.metrics.manualReviewClassificationAccuracy.numerator}/${report.metrics.manualReviewClassificationAccuracy.denominator})`,
    `- Missing document detection accuracy: ${formatPercent(report.metrics.missingDocumentDetectionAccuracy.value)} (${report.metrics.missingDocumentDetectionAccuracy.numerator}/${report.metrics.missingDocumentDetectionAccuracy.denominator})`,
    `- Rule execution correctness: ${formatPercent(report.metrics.ruleExecutionCorrectness.value)} (${report.metrics.ruleExecutionCorrectness.numerator}/${report.metrics.ruleExecutionCorrectness.denominator})`,
    `- Citation evidence rate: ${formatPercent(report.metrics.citationEvidenceRate.value)} (${report.metrics.citationEvidenceRate.numerator}/${report.metrics.citationEvidenceRate.denominator})`,
    `- Advisory safety rate: ${formatPercent(report.metrics.advisorySafetyRate.value)} (${report.metrics.advisorySafetyRate.numerator}/${report.metrics.advisorySafetyRate.denominator})`,
    `- Role permission checks: ${formatPercent(report.metrics.permissionChecksPassed.value)} (${report.metrics.permissionChecksPassed.numerator}/${report.metrics.permissionChecksPassed.denominator})`,
    '',
    'Formulas: `scripts/evaluation/VERIFICATION_METRICS.md`.',
    '',
    '## Role permission checks',
    '',
    ...permissionChecks.map(
      (item) =>
        `- ${item.name}: expected ${item.expectedStatus}, actual ${item.actualStatus}, ${item.passed ? 'passed' : 'failed'}`,
    ),
    '',
    '## Failed scenarios',
    '',
    report.failedScenarios.length === 0
      ? '- None'
      : report.failedScenarios
          .map((scenario) => {
            return [`### ${scenario.id}`, '', ...scenario.failures.map((failure) => `- ${failure}`), ''].join(
              '\n',
            );
          })
          .join('\n'),
    '## Scenario outcomes',
    '',
    '| Scenario | Category | Expected overall | Actual overall | HTTP verify | Status after verification | Request | Decision |',
    '|---|---|---|---|---|---|---|---|',
    ...scenarioResults.map(
      (scenario) =>
        `| ${scenario.id} | ${scenario.category} | ${scenario.expectedOverall} | ${scenario.report.overallStatus ?? 'none'} | ${scenario.httpVerification.status} | ${scenario.statusAfterVerification ?? 'n/a'} | ${scenario.documentRequestId ? 'created' : 'none'} | ${scenario.decision ?? 'none'} |`,
    ),
    '',
  ].join('\n');

  fs.writeFileSync(path.join(reportsDir, 'verification-accuracy-summary.md'), markdown);
  fs.copyFileSync(
    path.join(repoRoot, 'scripts/evaluation/VERIFICATION_METRICS.md'),
    path.join(reportsDir, 'verification-metrics-and-assumptions.md'),
  );

  await prisma.$disconnect();
  fs.rmSync(tempDir, { recursive: true, force: true });

  console.log(
    JSON.stringify(
      {
        scenarioCount: scenarioResults.length,
        failedScenarioCount: report.failedScenarios.length,
        liveRetrievalOk: liveRetrievalProbe.ok,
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
