/**
 * Phase 4 prompt comparison for Member 1.
 * Executes baseline, optimized, and strict prompt configurations against the
 * same held-out synthetic dataset. Results are measured model outputs only.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatasetSample } from './goldFields';
import { goldExtractionFields } from './goldFields';
import {
  EXTRACTION_FIELDS,
  addFieldScore,
  emptyTally,
  finalizeFieldMetrics,
  type ExtractionField,
} from './metrics';
import {
  claimSupported,
  containsFact,
  extractAnswerClaims,
} from './ragMetrics';
import {
  classificationMetrics,
  coursesMatch,
  extractJsonObject,
  extractionFaithfulness,
  f1,
  fieldExactMatch,
  hasRequiredKeys,
  mapExtractionPrediction,
  mapOverallStatus,
  rate,
  unsupportedFieldCount,
} from './promptComparisonMetrics';
import {
  DEGREE_CERTIFICATE_LINES,
  VERIFICATION_SCENARIOS,
} from './verificationScenarios';
import { writePromptComparisonReports } from './writePromptComparisonReports';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const comparisonRoot = path.join(repoRoot, 'backend/prompts/phase-4-comparison');
const reportsDir = path.join(repoRoot, 'reports/phase-4/prompt-comparison');

const MODEL = process.env.PROMPT_EVAL_MODEL ?? 'qwen2.5-coder:7b';
const BASE_URL = (process.env.PROMPT_EVAL_BASE_URL ?? 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
const TEMPERATURE = 0;
const SEED = 20261219;
const TIMEOUT_MS = Number(process.env.PROMPT_EVAL_TIMEOUT_MS ?? 120000);
const LIMIT = Number(process.env.PROMPT_EVAL_LIMIT ?? 0);
const CONFIG_FILTER = (process.env.PROMPT_EVAL_CONFIGS ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

type PromptTemplate = {
  promptName: string;
  promptVersion: string;
  systemPrompt: string;
  userPromptTemplate: string;
  requiredVariables: string[];
};

type Configuration = {
  id: 'A' | 'B' | 'C';
  name: string;
  directory: string;
  promptVersion: string;
};

type ModelCall = {
  ok: boolean;
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  rawText: string;
  error: string | null;
};

type LabelsFile = {
  datasetVersion: string;
  samples: DatasetSample[];
};

type QaDataset = {
  sources: Array<{ id: string; title: string; content: string }>;
  applications: Array<{
    id: string;
    extractDocuments: boolean;
    documents: Array<{
      documentTypeCode: string;
      source: string;
      relativePath?: string;
      filename: string;
    }>;
  }>;
  questions: Array<{
    id: string;
    applicationId: string;
    question: string;
    expectedInsufficientEvidence: boolean;
    requiredAnswerFacts: string[];
  }>;
};

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function render(template: PromptTemplate, variables: Record<string, string>): string {
  let userPrompt = template.userPromptTemplate;
  for (const [key, value] of Object.entries(variables)) {
    userPrompt = userPrompt.replaceAll(`{{${key}}}`, value);
  }
  return userPrompt;
}

function loadConfigPrompts(directory: string): Record<string, PromptTemplate> {
  const dir = path.join(comparisonRoot, directory);
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.json'));
  const prompts: Record<string, PromptTemplate> = {};
  for (const file of files) {
    const template = readJson<PromptTemplate>(path.join(dir, file));
    prompts[template.promptName] = template;
  }
  return prompts;
}

async function callModel(systemPrompt: string, userPrompt: string): Promise<ModelCall> {
  const started = Date.now();
  try {
    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        temperature: TEMPERATURE,
        seed: SEED,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const latencyMs = Date.now() - started;
    if (!response.ok) {
      return {
        ok: false,
        latencyMs,
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        rawText: '',
        error: `HTTP ${response.status}`,
      };
    }
    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    return {
      ok: true,
      latencyMs,
      promptTokens: body.usage?.prompt_tokens ?? null,
      completionTokens: body.usage?.completion_tokens ?? null,
      totalTokens: body.usage?.total_tokens ?? null,
      rawText: body.choices?.[0]?.message?.content ?? '',
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      rawText: '',
      error: error instanceof Error ? error.message : 'model-call-failed',
    };
  }
}

function sampleText(sample: DatasetSample | undefined, fallback = '(no extracted text)'): string {
  if (!sample || sample.sourceLines.length === 0) return fallback;
  return sample.sourceLines.join('\n');
}

function takeLimit<T>(items: T[]): T[] {
  return LIMIT > 0 ? items.slice(0, LIMIT) : items;
}

function fixtureByPath(samples: DatasetSample[], relativePath: string | undefined): DatasetSample | undefined {
  if (!relativePath) return undefined;
  return samples.find((sample) => sample.relativePath === relativePath);
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function assertBaselineMatchesProduction(): void {
  const productionDir = path.join(repoRoot, 'backend/prompts');
  const baselineDir = path.join(comparisonRoot, 'A-baseline');
  const files = [
    'document-classification.v1.json',
    'applicant-field-extraction.v1.json',
    'admission-requirement-verification.v1.json',
    'verification-report-generation.v1.json',
    'reviewer-question-answering.v1.json',
  ];
  for (const file of files) {
    const production = fs.readFileSync(path.join(productionDir, file), 'utf8');
    const baseline = fs.readFileSync(path.join(baselineDir, file), 'utf8');
    if (production !== baseline) {
      throw new Error(`Baseline prompt ${file} is not an exact copy of the production template.`);
    }
  }
}

function extractionSliceMetrics(rows: Array<Record<string, unknown>>) {
  const tallies = Object.fromEntries(EXTRACTION_FIELDS.map((field) => [field, emptyTally()])) as Record<
    string,
    ReturnType<typeof emptyTally>
  >;
  let exact = 0;
  let slots = 0;
  for (const row of rows) {
    const gold = row.gold as Record<string, unknown>;
    const predicted = row.predicted as Record<string, unknown>;
    for (const field of EXTRACTION_FIELDS) {
      const predictedValue =
        field === 'courses' && coursesMatch(gold[field], predicted[field])
          ? gold[field]
          : predicted[field];
      tallies[field] = addFieldScore(tallies[field], field, gold[field], predictedValue);
      slots += 1;
      if (fieldExactMatch(field, gold[field], predicted[field])) exact += 1;
    }
  }
  const fields = Object.fromEntries(
    EXTRACTION_FIELDS.map((field) => [field, finalizeFieldMetrics(tallies[field])]),
  );
  const tp = EXTRACTION_FIELDS.reduce((sum, field) => sum + fields[field].truePositive, 0);
  const fp = EXTRACTION_FIELDS.reduce((sum, field) => sum + fields[field].falsePositive, 0);
  const fn = EXTRACTION_FIELDS.reduce((sum, field) => sum + fields[field].falseNegative, 0);
  const precision = rate(tp, tp + fp);
  const recall = rate(tp, tp + fn);
  return {
    samples: rows.length,
    exactMatchAccuracy: rate(exact, slots),
    precision,
    recall,
    f1: f1(precision, recall),
  };
}

function taskStats(rows: Array<Record<string, unknown>>) {
  const calls = rows.map((row) => row.call as ModelCall);
  return {
    latency: {
      mean: mean(calls.map((call) => call.latencyMs)),
      max: calls.length ? Math.max(...calls.map((call) => call.latencyMs)) : null,
    },
    tokens: calls.reduce((sum, call) => sum + (call.totalTokens ?? 0), 0),
  };
}

type ComparisonExample = {
  configuration: string;
  task: string;
  id: string;
  outcome: 'success' | 'failure';
  expected: unknown;
  actual: unknown;
  notes: string;
};

function extractionRowExact(row: Record<string, unknown>): { exact: number; slots: number } {
  const gold = row.gold as Record<string, unknown>;
  const predicted = row.predicted as Record<string, unknown>;
  let exact = 0;
  for (const field of EXTRACTION_FIELDS) {
    if (fieldExactMatch(field, gold[field], predicted[field])) exact += 1;
  }
  return { exact, slots: EXTRACTION_FIELDS.length };
}

function preview(value: unknown, max = 280): unknown {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.length <= max) return value;
  return `${text.slice(0, max)}…`;
}

function collectExamples(
  configuration: string,
  extractionRows: Array<Record<string, unknown>>,
  classificationRows: Array<Record<string, unknown>>,
  verificationRows: Array<Record<string, unknown>>,
  findingRows: Array<Record<string, unknown>>,
  qaRows: Array<Record<string, unknown>>,
): ComparisonExample[] {
  const examples: ComparisonExample[] = [];

  const extractSuccess = extractionRows.find((row) => {
    const score = extractionRowExact(row);
    return Boolean(row.structuredValid) && score.exact >= Math.max(1, score.slots - 1);
  });
  const extractFailure = extractionRows.find((row) => {
    const score = extractionRowExact(row);
    return !row.structuredValid || score.exact < Math.ceil(score.slots / 2);
  });
  if (extractSuccess) {
    const score = extractionRowExact(extractSuccess);
    examples.push({
      configuration,
      task: 'extraction',
      id: String(extractSuccess.id),
      outcome: 'success',
      expected: extractSuccess.gold,
      actual: extractSuccess.predicted,
      notes: `Structured extraction recovered ${score.exact}/${score.slots} gold fields.`,
    });
  }
  if (extractFailure) {
    const score = extractionRowExact(extractFailure);
    examples.push({
      configuration,
      task: 'extraction',
      id: String(extractFailure.id),
      outcome: 'failure',
      expected: extractFailure.gold,
      actual: preview(extractFailure.predicted),
      notes: extractFailure.structuredValid
        ? `Only ${score.exact}/${score.slots} gold fields matched.`
        : 'Structured extraction output was missing required keys or was unparsable.',
    });
  }

  const classSuccess = classificationRows.find((row) => row.correct && row.structuredValid);
  const classFailure = classificationRows.find((row) => !row.correct);
  if (classSuccess) {
    examples.push({
      configuration,
      task: 'classification',
      id: String(classSuccess.id),
      outcome: 'success',
      expected: classSuccess.expectedClassification,
      actual: classSuccess.predictedDocumentType,
      notes: 'Predicted class matched the gold label.',
    });
  }
  if (classFailure) {
    examples.push({
      configuration,
      task: 'classification',
      id: String(classFailure.id),
      outcome: 'failure',
      expected: classFailure.expectedClassification,
      actual: classFailure.predictedDocumentType,
      notes: 'Predicted class did not match the gold label.',
    });
  }

  const verifySuccess = verificationRows.find((row) => row.correct && row.structuredValid);
  const verifyFailure = verificationRows.find((row) => !row.correct);
  if (verifySuccess) {
    examples.push({
      configuration,
      task: 'verification',
      id: String(verifySuccess.id),
      outcome: 'success',
      expected: verifySuccess.expectedOverall,
      actual: verifySuccess.predictedOverall,
      notes: 'Mapped overall status matched the scenario gold label.',
    });
  }
  if (verifyFailure) {
    examples.push({
      configuration,
      task: 'verification',
      id: String(verifyFailure.id),
      outcome: 'failure',
      expected: verifyFailure.expectedOverall,
      actual: verifyFailure.predictedOverallRaw ?? verifyFailure.predictedOverall,
      notes: 'Mapped overall status did not match the scenario gold label.',
    });
  }

  const findingSuccess = findingRows.find((row) => row.structuredValid && row.faithful);
  const findingFailure = findingRows.find((row) => !row.structuredValid || !row.faithful);
  if (findingSuccess) {
    examples.push({
      configuration,
      task: 'findings',
      id: String(findingSuccess.id),
      outcome: 'success',
      expected: findingSuccess.expectedOverall,
      actual: preview((findingSuccess.parsed as { value?: unknown }).value),
      notes: 'Finding JSON had the required keys and cited supported evidence.',
    });
  }
  if (findingFailure) {
    examples.push({
      configuration,
      task: 'findings',
      id: String(findingFailure.id),
      outcome: 'failure',
      expected: findingFailure.expectedOverall,
      actual: preview((findingFailure.parsed as { value?: unknown }).value),
      notes: findingFailure.structuredValid
        ? 'At least one finding was not supported by the supplied evidence.'
        : 'Finding JSON was missing required keys or was unparsable.',
    });
  }

  const qaSuccess = qaRows.find(
    (row) =>
      row.insufficientCorrect &&
      row.structuredValid &&
      (Number(row.factsRequired) === 0 || Number(row.factsHit) === Number(row.factsRequired)),
  );
  const qaFailure = qaRows.find(
    (row) =>
      !row.insufficientCorrect ||
      (Number(row.factsRequired) > 0 && Number(row.factsHit) < Number(row.factsRequired)),
  );
  if (qaSuccess) {
    examples.push({
      configuration,
      task: 'questionAnswering',
      id: String(qaSuccess.id),
      outcome: 'success',
      expected: {
        insufficient: qaSuccess.expectedInsufficientEvidence,
        question: qaSuccess.question,
      },
      actual: preview(qaSuccess.answer),
      notes: qaSuccess.expectedInsufficientEvidence
        ? 'Correctly refused a question whose answer was not in the evidence.'
        : 'Answer recovered the required gold facts.',
    });
  }
  if (qaFailure) {
    examples.push({
      configuration,
      task: 'questionAnswering',
      id: String(qaFailure.id),
      outcome: 'failure',
      expected: {
        insufficient: qaFailure.expectedInsufficientEvidence,
        question: qaFailure.question,
      },
      actual: preview(qaFailure.answer),
      notes: !qaFailure.insufficientCorrect
        ? 'Insufficient-evidence handling did not match the gold label.'
        : `Recovered ${String(qaFailure.factsHit)}/${String(qaFailure.factsRequired)} required facts.`,
    });
  }

  return examples;
}

async function main() {
  fs.mkdirSync(reportsDir, { recursive: true });
  assertBaselineMatchesProduction();
  const configsMeta = readJson<{ configurations: Configuration[] }>(
    path.join(comparisonRoot, 'configurations.json'),
  );
  const labels = readJson<LabelsFile>(
    path.join(repoRoot, 'backend/tests/fixtures/phase-4/ground-truth/labels.json'),
  );
  const evaluationSamples = takeLimit(labels.samples.filter((sample) => sample.split === 'evaluation'));
  const verificationScenarios = takeLimit(VERIFICATION_SCENARIOS);
  const qaDataset = readJson<QaDataset>(
    path.join(repoRoot, 'reports/phase-4/rag-evaluation/dataset/rag-qa-dataset.v1.json'),
  );
  const qaQuestions = takeLimit(qaDataset.questions);
  const policyText = fs.readFileSync(
    path.join(repoRoot, 'backend/data/synthetic-admissions-rules.v1.md'),
    'utf8',
  );

  const health = await fetch(`${BASE_URL.replace(/\/v1$/, '')}/api/tags`).catch(() => null);
  if (!health || !health.ok) {
    const unavailable = {
      evaluated: false,
      reason: `Local OpenAI-compatible endpoint ${BASE_URL} was not reachable.`,
      configurations: configsMeta.configurations.map((item) => ({
        id: item.id,
        status: 'not evaluated',
      })),
    };
    fs.writeFileSync(
      path.join(reportsDir, 'prompt-comparison-results.json'),
      JSON.stringify(unavailable, null, 2),
    );
    fs.writeFileSync(
      path.join(reportsDir, 'prompt-comparison-results.csv'),
      'configuration,status\nA,not evaluated\nB,not evaluated\nC,not evaluated\n',
    );
    writePromptComparisonReports(reportsDir, {
      generatedAt: new Date().toISOString(),
      evaluated: false,
      fullyEvaluated: false,
      reason: unavailable.reason,
      model: { provider: 'openai-compatible', baseUrl: BASE_URL, model: MODEL },
      dataset: {},
      configurations: {},
    });
    throw new Error(unavailable.reason);
  }

  const outputPrefix = LIMIT > 0 ? 'prompt-comparison-smoke' : 'prompt-comparison';
  const checkpointPath = path.join(reportsDir, `${outputPrefix}-checkpoint.json`);
  const checkpoint: Record<string, unknown> = fs.existsSync(checkpointPath)
    ? readJson(checkpointPath)
    : {};

  const allResults: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    evaluated: true,
    model: {
      provider: 'openai-compatible',
      baseUrl: BASE_URL,
      model: MODEL,
      temperature: TEMPERATURE,
      seed: SEED,
    },
    dataset: {
      labelsVersion: labels.datasetVersion,
      evaluationSamples: evaluationSamples.length,
      verificationScenarios: verificationScenarios.length,
      qaQuestions: qaQuestions.length,
      limit: LIMIT > 0 ? LIMIT : null,
      inputText: 'held-out evaluation sourceLines; identical across configurations',
    },
    configurations: {} as Record<string, unknown>,
    examples: [] as ComparisonExample[],
    fullyEvaluated: false,
  };

  const configurations = configsMeta.configurations.filter(
    (item) => CONFIG_FILTER.length === 0 || CONFIG_FILTER.includes(item.id),
  );

  for (const configuration of configurations) {
    const prompts = loadConfigPrompts(configuration.directory);
    const promptHashes = Object.fromEntries(
      Object.entries(prompts).map(([name, template]) => [
        name,
        { version: template.promptVersion, sha256: sha256(JSON.stringify(template)) },
      ]),
    );

    const extractionRows: Array<Record<string, unknown>> = [];
    const classificationRows: Array<Record<string, unknown>> = [];
    const verificationRows: Array<Record<string, unknown>> = [];
    const findingRows: Array<Record<string, unknown>> = [];
    const qaRows: Array<Record<string, unknown>> = [];

    for (const sample of evaluationSamples) {
      const documentText = sampleText(sample);
      const extractionKey = `${configuration.id}:extract:${sample.id}`;
      const classificationKey = `${configuration.id}:classify:${sample.id}`;

      const extractionCall =
        (checkpoint[extractionKey] as ModelCall | undefined) ??
        (await callModel(
          prompts['applicant-field-extraction'].systemPrompt,
          render(prompts['applicant-field-extraction'], {
            documentType: sample.declaredDocumentType,
            filename: path.basename(sample.relativePath),
            documentText,
          }),
        ));
      checkpoint[extractionKey] = extractionCall;

      const classificationCall =
        (checkpoint[classificationKey] as ModelCall | undefined) ??
        (await callModel(
          prompts['document-classification'].systemPrompt,
          render(prompts['document-classification'], {
            filename: path.basename(sample.relativePath),
            declaredDocumentType: 'UNSPECIFIED',
            documentText,
          }),
        ));
      checkpoint[classificationKey] = classificationCall;
      fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));

      const extractionParsed = extractJsonObject(extractionCall.rawText);
      const predicted = mapExtractionPrediction(extractionParsed.value);
      const gold = goldExtractionFields(sample);
      extractionRows.push({
        id: sample.id,
        expectedClassification: sample.expectedClassification,
        call: extractionCall,
        parsed: extractionParsed,
        structuredValid:
          extractionCall.ok &&
          hasRequiredKeys(extractionParsed.value, [
            'applicantName',
            'institutionName',
            'documentDate',
          ]),
        gold,
        predicted,
        unsupported: unsupportedFieldCount(gold, predicted),
        faithfulness: extractionFaithfulness(predicted, documentText),
      });

      const classificationParsed = extractJsonObject(classificationCall.rawText);
      const predictedClass =
        typeof classificationParsed.value?.predictedDocumentType === 'string'
          ? classificationParsed.value.predictedDocumentType.trim().toUpperCase()
          : null;
      classificationRows.push({
        id: sample.id,
        expectedClassification: sample.expectedClassification,
        predictedDocumentType: predictedClass,
        call: classificationCall,
        parsed: classificationParsed,
        structuredValid:
          classificationCall.ok &&
          hasRequiredKeys(classificationParsed.value, [
            'predictedDocumentType',
            'confidence',
            'rationale',
          ]),
        correct: predictedClass === sample.expectedClassification,
      });

      console.log(
        `${configuration.id} ${sample.id} extract=${extractionCall.ok} classify=${predictedClass ?? 'none'}`,
      );
    }

    for (const scenario of verificationScenarios) {
      const documentSummaries = scenario.documents
        .map((document) => {
          const text =
            document.source === 'generated-degree'
              ? DEGREE_CERTIFICATE_LINES.join('\n')
              : sampleText(
              fixtureByPath(labels.samples, document.relativePath),
              document.source === 'generated-corrupt'
                ? '(corrupt or unreadable document: no extractable text)'
                : '(no extracted text)',
            );
          return `[${document.documentTypeCode} ${document.filename}]\n${text}`;
        })
        .join('\n\n');
      const extractedFieldsJson = JSON.stringify(
        scenario.documents.map((document) => ({
          documentTypeCode: document.documentTypeCode,
          filename: document.filename,
          text:
            document.source === 'generated-degree'
              ? DEGREE_CERTIFICATE_LINES.join('\n')
              : sampleText(
              fixtureByPath(labels.samples, document.relativePath),
              document.source === 'generated-corrupt'
                ? '(corrupt or unreadable document: no extractable text)'
                : '(no extracted text)',
            ),
        })),
      );
      const verificationKey = `${configuration.id}:verify:${scenario.id}`;
      const findingKey = `${configuration.id}:findings:${scenario.id}`;

      const verificationCall =
        (checkpoint[verificationKey] as ModelCall | undefined) ??
        (await callModel(
          prompts['admission-requirement-verification'].systemPrompt,
          render(prompts['admission-requirement-verification'], {
            applicationNumber: scenario.id,
            extractedFieldsJson,
            requirementsText: policyText,
          }),
        ));
      checkpoint[verificationKey] = verificationCall;

      const verificationParsedForFindings = extractJsonObject(verificationCall.rawText);
      const findingCall =
        (checkpoint[findingKey] as ModelCall | undefined) ??
        (await callModel(
          prompts['verification-report-generation'].systemPrompt,
          render(prompts['verification-report-generation'], {
            applicationNumber: scenario.id,
            verificationResultsJson: verificationParsedForFindings.value
              ? JSON.stringify(verificationParsedForFindings.value)
              : verificationCall.rawText || extractedFieldsJson,
            documentSummaries: `${documentSummaries}\n\nPOLICY:\n${policyText}`,
          }),
        ));
      checkpoint[findingKey] = findingCall;
      fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));

      const verificationParsed = extractJsonObject(verificationCall.rawText);
      const predictedOverallRaw =
        typeof verificationParsed.value?.overallStatus === 'string'
          ? verificationParsed.value.overallStatus
          : null;
      const predictedOverall = mapOverallStatus(predictedOverallRaw);
      verificationRows.push({
        id: scenario.id,
        expectedOverall: scenario.expectedOverall,
        predictedOverallRaw,
        predictedOverall,
        call: verificationCall,
        parsed: verificationParsed,
        structuredValid:
          verificationCall.ok &&
          hasRequiredKeys(verificationParsed.value, ['overallStatus', 'checks']),
        correct: predictedOverall === scenario.expectedOverall,
      });

      const findingParsed = extractJsonObject(findingCall.rawText);
      const findings = Array.isArray(findingParsed.value?.findings)
        ? (findingParsed.value?.findings as Array<Record<string, unknown>>)
        : [];
      const source = `${documentSummaries}\n${policyText}\n${verificationCall.rawText}`;
      const findingFaithful =
        findings.length === 0
          ? false
          : findings.every((finding) => {
              const citation = String(finding.evidenceQuote ?? finding.citation ?? '');
              const message = String(finding.message ?? '');
              if (citation && containsFact(source, citation)) return true;
              const claims = extractAnswerClaims(`${message} ${citation}`, false);
              return claims.length > 0 && claims.every((claim) => claimSupported(claim, source));
            });
      findingRows.push({
        id: scenario.id,
        expectedOverall: scenario.expectedOverall,
        call: findingCall,
        parsed: findingParsed,
        structuredValid:
          findingCall.ok &&
          hasRequiredKeys(findingParsed.value, [
            'executiveSummary',
            'findings',
            'missingItems',
            'recommendedReviewerActions',
          ]),
        findingCount: findings.length,
        faithful: findingFaithful,
      });
      console.log(`${configuration.id} ${scenario.id} verify=${predictedOverall ?? 'none'}`);
    }

    for (const question of qaQuestions) {
      const application = qaDataset.applications.find((item) => item.id === question.applicationId);
      const documentPassages = (application?.documents ?? []).map((document) => {
        const text =
          application?.extractDocuments === false
            ? '(no extracted text)'
            : document.source === 'generated-degree'
              ? DEGREE_CERTIFICATE_LINES.join('\n')
              : sampleText(fixtureByPath(labels.samples, document.relativePath));
        return `[APP_DOC ${document.documentTypeCode} ${document.filename}]\n${text}`;
      });
      const sourcePassages = qaDataset.sources.map(
        (source) => `[RULE ${source.id} ${source.title}]\n${source.content}`,
      );
      const contextPassages = [...documentPassages, ...sourcePassages].join('\n\n');
      const qaKey = `${configuration.id}:qa:${question.id}`;
      const qaCall =
        (checkpoint[qaKey] as ModelCall | undefined) ??
        (await callModel(
          prompts['reviewer-question-answering'].systemPrompt,
          render(prompts['reviewer-question-answering'], {
            applicationNumber: question.applicationId,
            question: question.question,
            contextPassages,
          }),
        ));
      checkpoint[qaKey] = qaCall;
      fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));

      const parsed = extractJsonObject(qaCall.rawText);
      const answer = typeof parsed.value?.answer === 'string' ? parsed.value.answer : '';
      const grounded = parsed.value?.grounded === true;
      const insufficient =
        parsed.value?.grounded === false ||
        /cannot be determined|insufficient evidence|not contain enough/i.test(answer);
      const factsHit = question.requiredAnswerFacts.filter((fact) => containsFact(answer, fact)).length;
      const claims = extractAnswerClaims(answer, insufficient);
      const faithfulClaims = claims.filter((claim) => claimSupported(claim, contextPassages)).length;
      qaRows.push({
        id: question.id,
        question: question.question,
        expectedInsufficientEvidence: question.expectedInsufficientEvidence,
        predictedInsufficientEvidence: insufficient,
        grounded,
        answer,
        call: qaCall,
        parsed,
        structuredValid:
          qaCall.ok && hasRequiredKeys(parsed.value, ['answer', 'grounded', 'citations', 'limitations']),
        factsHit,
        factsRequired: question.requiredAnswerFacts.length,
        faithfulClaims,
        claimCount: claims.length,
        insufficientCorrect: insufficient === question.expectedInsufficientEvidence,
      });
      console.log(`${configuration.id} ${question.id} insufficient=${insufficient}`);
    }

    const extractionFieldTallies = Object.fromEntries(
      [...EXTRACTION_FIELDS, 'languageTestName', 'languageScore'].map((field) => [field, emptyTally()]),
    ) as Record<string, ReturnType<typeof emptyTally>>;

    let extractionExact = 0;
    let extractionSlots = 0;
    let unsupported = 0;
    let goldMissing = 0;
    let faithfulSupported = 0;
    let faithfulAsserted = 0;
    let extractionValid = 0;
    let extractionRawJson = 0;

    for (const row of extractionRows) {
      if (row.structuredValid) extractionValid += 1;
      if ((row.parsed as { rawJsonValid: boolean }).rawJsonValid) extractionRawJson += 1;
      const gold = row.gold as Record<string, unknown>;
      const predicted = row.predicted as Record<string, unknown>;
      for (const field of EXTRACTION_FIELDS) {
        const predictedValue =
          field === 'courses' && coursesMatch(gold[field], predicted[field])
            ? gold[field]
            : predicted[field];
        extractionFieldTallies[field] = addFieldScore(
          extractionFieldTallies[field],
          field,
          gold[field],
          predictedValue,
        );
        extractionSlots += 1;
        if (fieldExactMatch(field, gold[field], predicted[field])) extractionExact += 1;
      }
      unsupported += (row.unsupported as { unsupported: number }).unsupported;
      goldMissing += (row.unsupported as { goldMissing: number }).goldMissing;
      faithfulSupported += (row.faithfulness as { supported: number }).supported;
      faithfulAsserted += (row.faithfulness as { asserted: number }).asserted;
    }

    const extractionMetrics = Object.fromEntries(
      EXTRACTION_FIELDS.map((field) => [field, finalizeFieldMetrics(extractionFieldTallies[field])]),
    ) as Record<ExtractionField, ReturnType<typeof finalizeFieldMetrics>>;

    const tp = EXTRACTION_FIELDS.reduce((sum, field) => sum + extractionMetrics[field].truePositive, 0);
    const fp = EXTRACTION_FIELDS.reduce((sum, field) => sum + extractionMetrics[field].falsePositive, 0);
    const fn = EXTRACTION_FIELDS.reduce((sum, field) => sum + extractionMetrics[field].falseNegative, 0);
    const precision = rate(tp, tp + fp);
    const recall = rate(tp, tp + fn);

    const classificationScores = classificationMetrics(
      classificationRows.map((row) => ({
        expected: String(row.expectedClassification),
        predicted: typeof row.predictedDocumentType === 'string' ? row.predictedDocumentType : null,
      })),
    );
    const classificationPredicted = classificationRows.filter((row) => row.predictedDocumentType).length;
    const verificationCorrect = verificationRows.filter((row) => row.correct).length;
    const qaInsufficientCorrect = qaRows.filter((row) => row.insufficientCorrect).length;
    const qaFactHits = qaRows.reduce((sum, row) => sum + Number(row.factsHit), 0);
    const qaFactRequired = qaRows.reduce((sum, row) => sum + Number(row.factsRequired), 0);
    const qaFaithful = qaRows.reduce((sum, row) => sum + Number(row.faithfulClaims), 0);
    const qaClaims = qaRows.reduce((sum, row) => sum + Number(row.claimCount), 0);

    const calls = [
      ...extractionRows,
      ...classificationRows,
      ...verificationRows,
      ...findingRows,
      ...qaRows,
    ].map((row) => row.call as ModelCall);

    const summary = {
      configuration,
      promptHashes,
      extraction: {
        samples: extractionRows.length,
        exactMatchAccuracy: rate(extractionExact, extractionSlots),
        precision,
        recall,
        f1: f1(precision, recall),
        structuredOutputValidity: rate(extractionValid, extractionRows.length),
        rawJsonValidity: rate(extractionRawJson, extractionRows.length),
        unsupportedFieldGeneration: rate(unsupported, goldMissing),
        faithfulness: rate(faithfulSupported, faithfulAsserted),
        fields: extractionMetrics,
      },
      classification: {
        samples: classificationRows.length,
        accuracy: classificationScores.accuracy,
        precision: classificationScores.precision,
        recall: classificationScores.recall,
        f1: classificationScores.f1,
        perClass: classificationScores.perClass,
        predicted: classificationPredicted,
        structuredOutputValidity: rate(
          classificationRows.filter((row) => row.structuredValid).length,
          classificationRows.length,
        ),
      },
      verification: {
        samples: verificationRows.length,
        overallAccuracy: rate(verificationCorrect, verificationRows.length),
        structuredOutputValidity: rate(
          verificationRows.filter((row) => row.structuredValid).length,
          verificationRows.length,
        ),
      },
      findings: {
        samples: findingRows.length,
        structuredOutputValidity: rate(
          findingRows.filter((row) => row.structuredValid).length,
          findingRows.length,
        ),
        faithfulness: rate(
          findingRows.filter((row) => row.faithful).length,
          findingRows.length,
        ),
      },
      questionAnswering: {
        samples: qaRows.length,
        insufficientEvidenceAccuracy: rate(qaInsufficientCorrect, qaRows.length),
        requiredFactRecall: rate(qaFactHits, qaFactRequired),
        faithfulness: rate(qaFaithful, qaClaims),
        structuredOutputValidity: rate(
          qaRows.filter((row) => row.structuredValid).length,
          qaRows.length,
        ),
      },
      extractionByClass: {
        TRANSCRIPT: extractionSliceMetrics(
          extractionRows.filter((row) => row.expectedClassification === 'TRANSCRIPT'),
        ),
        LANGUAGE_CERTIFICATE: extractionSliceMetrics(
          extractionRows.filter((row) => row.expectedClassification === 'LANGUAGE_CERTIFICATE'),
        ),
        UNKNOWN: extractionSliceMetrics(
          extractionRows.filter((row) => row.expectedClassification === 'UNKNOWN'),
        ),
      },
      latencyMs: {
        mean: mean(calls.map((call) => call.latencyMs)),
        max: calls.length ? Math.max(...calls.map((call) => call.latencyMs)) : null,
        byTask: {
          extraction: taskStats(extractionRows).latency,
          classification: taskStats(classificationRows).latency,
          verification: taskStats(verificationRows).latency,
          findings: taskStats(findingRows).latency,
          questionAnswering: taskStats(qaRows).latency,
        },
      },
      tokens: {
        prompt: calls.reduce((sum, call) => sum + (call.promptTokens ?? 0), 0),
        completion: calls.reduce((sum, call) => sum + (call.completionTokens ?? 0), 0),
        total: calls.reduce((sum, call) => sum + (call.totalTokens ?? 0), 0),
        available: calls.every((call) => call.totalTokens !== null),
        byTask: {
          extraction: taskStats(extractionRows).tokens,
          classification: taskStats(classificationRows).tokens,
          verification: taskStats(verificationRows).tokens,
          findings: taskStats(findingRows).tokens,
          questionAnswering: taskStats(qaRows).tokens,
        },
      },
      failures: {
        modelErrors: calls.filter((call) => !call.ok).length,
      },
    };

    (allResults.configurations as Record<string, unknown>)[configuration.id] = {
      summary,
      extractionRows,
      classificationRows,
      verificationRows,
      findingRows,
      qaRows,
    };
    (allResults.examples as ComparisonExample[]).push(
      ...collectExamples(
        configuration.id,
        extractionRows,
        classificationRows,
        verificationRows,
        findingRows,
        qaRows,
      ),
    );
  }

  const fullEvaluationCount = labels.samples.filter((sample) => sample.split === 'evaluation').length;
  allResults.fullyEvaluated =
    LIMIT === 0 &&
    CONFIG_FILTER.length === 0 &&
    evaluationSamples.length === fullEvaluationCount &&
    ['A', 'B', 'C'].every((id) => Boolean((allResults.configurations as Record<string, unknown>)[id]));

  const resultsName = LIMIT > 0 ? 'prompt-comparison-smoke-results.json' : 'prompt-comparison-results.json';
  fs.writeFileSync(path.join(reportsDir, resultsName), JSON.stringify(allResults, null, 2));
  writePromptComparisonReports(reportsDir, {
    generatedAt: String(allResults.generatedAt),
    evaluated: true,
    fullyEvaluated: Boolean(allResults.fullyEvaluated),
    model: allResults.model as Record<string, unknown>,
    dataset: allResults.dataset as Record<string, unknown>,
    configurations: allResults.configurations as Record<string, { summary: never }>,
    examples: allResults.examples as ComparisonExample[],
  });
  fs.copyFileSync(
    path.join(comparisonRoot, 'configurations.json'),
    path.join(reportsDir, 'configurations.json'),
  );

  const csvRows = [
    [
      'configuration',
      'task',
      'samples',
      'accuracy_or_exact',
      'precision',
      'recall',
      'f1',
      'structured_validity',
      'unsupported_or_insufficient',
      'faithfulness',
      'mean_latency_ms',
      'total_tokens',
    ].join(','),
  ];
  for (const configuration of configurations) {
    const summary = (
      (allResults.configurations as Record<string, { summary: Record<string, unknown> }>)[
        configuration.id
      ] ?? { summary: {} }
    ).summary as {
      extraction: Record<string, number | null>;
      classification: Record<string, number | null>;
      verification: Record<string, number | null>;
      findings: Record<string, number | null>;
      questionAnswering: Record<string, number | null>;
      latencyMs: {
        mean: number | null;
        byTask: Record<string, { mean: number | null }>;
      };
      tokens: { total: number; byTask: Record<string, number> };
    };
    const rows: Array<Array<unknown>> = [
      [
        configuration.id,
        'extraction',
        evaluationSamples.length,
        summary.extraction.exactMatchAccuracy,
        summary.extraction.precision,
        summary.extraction.recall,
        summary.extraction.f1,
        summary.extraction.structuredOutputValidity,
        summary.extraction.unsupportedFieldGeneration,
        summary.extraction.faithfulness,
        summary.latencyMs.byTask.extraction?.mean,
        summary.tokens.byTask.extraction,
      ],
      [
        configuration.id,
        'classification',
        evaluationSamples.length,
        summary.classification.accuracy,
        summary.classification.precision,
        summary.classification.recall,
        summary.classification.f1,
        summary.classification.structuredOutputValidity,
        '',
        '',
        summary.latencyMs.byTask.classification?.mean,
        summary.tokens.byTask.classification,
      ],
      [
        configuration.id,
        'verification',
        verificationScenarios.length,
        summary.verification.overallAccuracy,
        '',
        '',
        '',
        summary.verification.structuredOutputValidity,
        '',
        '',
        summary.latencyMs.byTask.verification?.mean,
        summary.tokens.byTask.verification,
      ],
      [
        configuration.id,
        'findings',
        verificationScenarios.length,
        '',
        '',
        '',
        '',
        summary.findings.structuredOutputValidity,
        '',
        summary.findings.faithfulness,
        summary.latencyMs.byTask.findings?.mean,
        summary.tokens.byTask.findings,
      ],
      [
        configuration.id,
        'questionAnswering',
        qaQuestions.length,
        summary.questionAnswering.insufficientEvidenceAccuracy,
        '',
        summary.questionAnswering.requiredFactRecall,
        '',
        summary.questionAnswering.structuredOutputValidity,
        summary.questionAnswering.insufficientEvidenceAccuracy,
        summary.questionAnswering.faithfulness,
        summary.latencyMs.byTask.questionAnswering?.mean,
        summary.tokens.byTask.questionAnswering,
      ],
    ];
    for (const row of rows) {
      csvRows.push(row.map(csvEscape).join(','));
    }
  }
  const csvName = LIMIT > 0 ? 'prompt-comparison-smoke-results.csv' : 'prompt-comparison-results.csv';
  fs.writeFileSync(path.join(reportsDir, csvName), csvRows.join('\n'));
  console.log(`Wrote reports/phase-4/prompt-comparison/${resultsName}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
