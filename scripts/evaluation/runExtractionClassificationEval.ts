/**
 * Phase 4 evaluation runner for Member 1 OCR, extraction, and classification.
 * Predictions come only from the existing extraction service, field parser,
 * and AI classification prompt execution path.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatasetSample } from './goldFields';
import type { ExtractionField, FieldMetrics, Rate } from './metrics';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const backendRoot = path.join(repoRoot, 'backend');

process.chdir(backendRoot);
process.env.NODE_ENV = process.env.NODE_ENV ?? 'development';
process.env.OCR_ADAPTER = process.env.OCR_ADAPTER ?? 'tesseract-local';
process.env.AI_PROMPTS_DIR = process.env.AI_PROMPTS_DIR ?? './prompts';

type SampleResult = {
  id: string;
  split: string;
  category: string;
  scenario: string;
  relativePath: string;
  expectedClassification: string;
  extraction: {
    status: string;
    method: string | null;
    confidence: number | null;
    characterCount: number | null;
    failureReason: string | null;
    extractedTextPreview: string | null;
  };
  classification: {
    attempted: boolean;
    aiStatus: string | null;
    predictedDocumentType: string | null;
    measurable: boolean;
    promptName: string | null;
    promptVersion: string | null;
    modelName: string | null;
  };
  goldFields: Record<string, unknown>;
  predictedFields: Record<string, unknown>;
  fieldOutcomes: Record<string, string>;
  failures: string[];
};

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function extractionDocumentType(declaredDocumentType: string): string {
  if (
    declaredDocumentType === 'LANGUAGE_CERTIFICATE' ||
    declaredDocumentType === 'TRANSCRIPT' ||
    declaredDocumentType === 'DEGREE_CERTIFICATE'
  ) {
    return declaredDocumentType;
  }
  return 'TRANSCRIPT';
}

function predictedClassFromAiResult(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const record = result as Record<string, unknown>;
  const direct = record.predictedDocumentType;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const output = record.output;
  if (output && typeof output === 'object') {
    const nested = (output as Record<string, unknown>).predictedDocumentType;
    if (typeof nested === 'string' && nested.trim()) return nested.trim();
  }
  return null;
}

async function main() {
  const { DocumentExtractionService } = await import(
    '../../backend/src/services/extraction/documentExtractionService.ts'
  );
  const { LocalTesseractCliOcrAdapter } = await import(
    '../../backend/src/services/extraction/ocrAdapter.ts'
  );
  const { parseDocumentFields } = await import(
    '../../backend/src/services/verification/fieldParser.ts'
  );
  const { AiService } = await import('../../backend/src/services/ai/aiService.ts');
  const { prisma } = await import('../../backend/src/lib/prisma.ts');
  const { goldExtractionFields, predictedExtractionFields } = await import('./goldFields.ts');
  const {
    EXTRACTION_FIELDS,
    addFieldScore,
    emptyTally,
    finalizeFieldMetrics,
    formatPercent,
    scoreField,
    rate,
  } = await import('./metrics.ts');

  const datasetRoot = path.join(backendRoot, 'tests/fixtures/phase-4');
  const labels = JSON.parse(
    fs.readFileSync(path.join(datasetRoot, 'ground-truth/labels.json'), 'utf8'),
  ) as { datasetVersion: string; seed: number; samples: DatasetSample[] };

  const evaluationSamples = labels.samples.filter((sample) => sample.split === 'evaluation');
  const extractionService = new DocumentExtractionService({
    ocrAdapter: new LocalTesseractCliOcrAdapter(),
  });
  const ai = new AiService();
  const safeAi = ai.getSafeConfig();

  const sampleResults: SampleResult[] = [];

  try {
    for (const sample of evaluationSamples) {
      const filePath = path.join(datasetRoot, sample.relativePath);
      const outcome = await extractionService.extractFromFile({
        filePath,
        mimeType: sample.mimeType,
        documentTypeCode: extractionDocumentType(sample.declaredDocumentType),
      });

      const parsed =
        outcome.extractedText && outcome.status !== 'FAILED'
          ? parseDocumentFields(outcome.extractedText)
          : null;

      const goldFields = goldExtractionFields(sample);
      const predictedFields = predictedExtractionFields(parsed);
      const fieldOutcomes: Record<string, string> = {};
      const failures: string[] = [];

      if (outcome.status === 'FAILED' || outcome.status === 'LOW_CONFIDENCE') {
        failures.push(
          `extraction ${outcome.status}${outcome.failureReason ? `: ${outcome.failureReason}` : ''}`,
        );
      }

      for (const field of EXTRACTION_FIELDS) {
        const scored = scoreField(field, goldFields[field], predictedFields[field]);
        fieldOutcomes[field] = scored.outcome;
        if (!scored.match) {
          failures.push(
            `${field}: gold=${JSON.stringify(goldFields[field])} predicted=${JSON.stringify(predictedFields[field])}`,
          );
        }
      }

      let classification: SampleResult['classification'] = {
        attempted: false,
        aiStatus: null,
        predictedDocumentType: null,
        measurable: false,
        promptName: null,
        promptVersion: null,
        modelName: null,
      };

      try {
        const aiResult = await ai.executeOperation({
          promptName: 'document-classification',
          variables: {
            filename: path.basename(sample.relativePath),
            declaredDocumentType: 'UNSPECIFIED',
            documentText: outcome.extractedText ?? '(no extracted text)',
          },
        });
        const predictedDocumentType = predictedClassFromAiResult(aiResult);
        classification = {
          attempted: true,
          aiStatus: aiResult.status,
          predictedDocumentType,
          measurable: predictedDocumentType !== null,
          promptName: aiResult.metadata.promptName,
          promptVersion: aiResult.metadata.promptVersion,
          modelName: aiResult.metadata.modelName,
        };
        if (!predictedDocumentType) {
          failures.push(
            `classification: ${aiResult.status}; no predictedDocumentType was returned`,
          );
        } else if (predictedDocumentType !== sample.expectedClassification) {
          failures.push(
            `classification: predicted=${predictedDocumentType} expected=${sample.expectedClassification}`,
          );
        }
      } catch (error) {
        classification = {
          attempted: true,
          aiStatus: error instanceof Error ? error.message : 'classification-error',
          predictedDocumentType: null,
          measurable: false,
          promptName: 'document-classification',
          promptVersion: '1.0.0',
          modelName: safeAi.modelName,
        };
        failures.push(`classification: ${classification.aiStatus}`);
      }

      sampleResults.push({
        id: sample.id,
        split: sample.split,
        category: sample.category,
        scenario: sample.scenario,
        relativePath: sample.relativePath,
        expectedClassification: sample.expectedClassification,
        extraction: {
          status: outcome.status,
          method: outcome.method,
          confidence: outcome.confidence,
          characterCount: outcome.characterCount,
          failureReason: outcome.failureReason,
          extractedTextPreview: outcome.extractedText
            ? outcome.extractedText.slice(0, 240)
            : null,
        },
        classification,
        goldFields,
        predictedFields,
        fieldOutcomes,
        failures,
      });
    }
  } finally {
    await prisma.$disconnect();
  }

  function subset(predicate: (sample: SampleResult) => boolean) {
    return sampleResults.filter(predicate);
  }

  function scoreSubset(samples: SampleResult[]) {
    const fields = Object.fromEntries(EXTRACTION_FIELDS.map((field) => [field, emptyTally()]));
    for (const sample of samples) {
      for (const field of EXTRACTION_FIELDS) {
        fields[field] = addFieldScore(
          fields[field],
          field,
          sample.goldFields[field],
          sample.predictedFields[field],
        );
      }
    }
    return Object.fromEntries(
      EXTRACTION_FIELDS.map((field) => [field, finalizeFieldMetrics(fields[field])]),
    ) as Record<ExtractionField, FieldMetrics>;
  }

  function classificationRate(samples: SampleResult[]): Rate {
    const predicted = samples.filter((sample) => sample.classification.predictedDocumentType);
    return rate(
      predicted.filter(
        (sample) =>
          sample.classification.predictedDocumentType === sample.expectedClassification,
      ).length,
      predicted.length,
    );
  }

  const transcriptSamples = subset((sample) => sample.expectedClassification === 'TRANSCRIPT');
  const languageSamples = subset(
    (sample) => sample.expectedClassification === 'LANGUAGE_CERTIFICATE',
  );
  const unknownSamples = subset((sample) => sample.expectedClassification === 'UNKNOWN');

  const classificationOutputs = sampleResults.filter(
    (sample) => sample.classification.predictedDocumentType,
  );
  const classificationAccuracy = classificationRate(sampleResults);
  const transcriptClassificationAccuracy = classificationRate(transcriptSamples);
  const languageClassificationAccuracy = classificationRate(languageSamples);
  const unknownDocumentDetection = classificationRate(unknownSamples);
  const incorrectClassificationCount = classificationOutputs.filter(
    (sample) => sample.classification.predictedDocumentType !== sample.expectedClassification,
  ).length;

  const extractionFailures = sampleResults.filter(
    (sample) =>
      sample.extraction.status === 'FAILED' || sample.extraction.status === 'LOW_CONFIDENCE',
  );

  const classificationNote =
    classificationOutputs.length === 0
      ? 'Classification metrics are n/a because the existing AI service produced no predictedDocumentType values. AiService.executeOperation currently returns STUB_NOT_EXECUTED and does not call a live LLM.'
      : 'Classification metrics were computed from predictedDocumentType values returned by AiService.executeOperation.';

  const report = {
    generatedAt: new Date().toISOString(),
    datasetVersion: labels.datasetVersion,
    datasetSeed: labels.seed,
    split: 'evaluation',
    sampleCount: sampleResults.length,
    pipeline: {
      extractionService: 'DocumentExtractionService.extractFromFile',
      ocrAdapter: 'LocalTesseractCliOcrAdapter',
      fieldParser: 'parseDocumentFields',
      classificationPrompt: 'document-classification@1.0.0',
      aiProvider: safeAi.provider,
      aiModel: safeAi.modelName,
      aiHasApiKey: safeAi.hasApiKey,
      classificationExecution: 'AiService.executeOperation',
    },
    limitations: [
      classificationOutputs.length === 0
        ? 'AiService.executeOperation currently returns STUB_NOT_EXECUTED and does not call a live LLM, so no classification predictions were produced.'
        : 'Classification predictions were taken only from AiService.executeOperation output.',
      'declaredDocumentType was set to UNSPECIFIED during classification so gold labels were not leaked into the prompt.',
      'parseDocumentFields does not extract registration numbers, certificate IDs, course rows, proficiency levels, or expiry dates.',
      'Synthetic language certificates print a test/issue date and do not print a separate expiry date unless a fixture includes one; gold expiryDate is therefore usually null.',
      'Reference-split samples were excluded from scoring.',
      'Extraction requires a supported document type. The declared supported type was passed only to satisfy that extractor gate.',
    ],
    extractionStatusCounts: sampleResults.reduce<Record<string, number>>((acc, sample) => {
      acc[sample.extraction.status] = (acc[sample.extraction.status] ?? 0) + 1;
      return acc;
    }, {}),
    classification: {
      outputsProduced: classificationOutputs.length,
      accuracy: classificationAccuracy,
      transcriptAccuracy: transcriptClassificationAccuracy,
      languageCertificateAccuracy: languageClassificationAccuracy,
      unknownDocumentDetection,
      incorrectClassificationCount,
      note: classificationNote,
    },
    metrics: {
      allEvaluationSamples: scoreSubset(sampleResults),
      transcripts: scoreSubset(transcriptSamples),
      languageCertificates: scoreSubset(languageSamples),
      unknownDocuments: scoreSubset(unknownSamples),
    },
    extractionFailures: extractionFailures.map((sample) => ({
      id: sample.id,
      status: sample.extraction.status,
      failureReason: sample.extraction.failureReason,
      scenario: sample.scenario,
      method: sample.extraction.method,
    })),
    samples: sampleResults,
  };

  const reportsDir = path.join(repoRoot, 'reports/phase-4');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'extraction-classification-results.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(reportsDir, 'transcripts-extraction-results.json'),
    `${JSON.stringify(
      {
        generatedAt: report.generatedAt,
        split: report.split,
        sampleCount: transcriptSamples.length,
        metrics: report.metrics.transcripts,
        classification: {
          accuracy: report.classification.transcriptAccuracy,
          note: report.classification.note,
        },
        samples: transcriptSamples,
      },
      null,
      2,
    )}\n`,
  );
  fs.writeFileSync(
    path.join(reportsDir, 'language-certificates-extraction-results.json'),
    `${JSON.stringify(
      {
        generatedAt: report.generatedAt,
        split: report.split,
        sampleCount: languageSamples.length,
        metrics: report.metrics.languageCertificates,
        classification: {
          accuracy: report.classification.languageCertificateAccuracy,
          note: report.classification.note,
        },
        samples: languageSamples,
      },
      null,
      2,
    )}\n`,
  );

  const csvHeader = [
    'id',
    'category',
    'scenario',
    'expectedClassification',
    'extractionStatus',
    'extractionMethod',
    'classificationAiStatus',
    'predictedDocumentType',
    ...EXTRACTION_FIELDS.flatMap((field) => [`gold_${field}`, `pred_${field}`, `outcome_${field}`]),
    'failureCount',
  ];
  const csvRows = [
    csvHeader.join(','),
    ...sampleResults.map((sample) =>
      [
        sample.id,
        sample.category,
        sample.scenario,
        sample.expectedClassification,
        sample.extraction.status,
        sample.extraction.method,
        sample.classification.aiStatus,
        sample.classification.predictedDocumentType,
        ...EXTRACTION_FIELDS.flatMap((field) => [
          csvEscape(JSON.stringify(sample.goldFields[field])),
          csvEscape(JSON.stringify(sample.predictedFields[field])),
          sample.fieldOutcomes[field],
        ]),
        sample.failures.length,
      ].join(','),
    ),
  ];
  fs.writeFileSync(path.join(reportsDir, 'extraction-classification-results.csv'), `${csvRows.join('\n')}\n`);
  fs.writeFileSync(
    path.join(reportsDir, 'extraction-failures.json'),
    `${JSON.stringify(report.extractionFailures, null, 2)}\n`,
  );

  function metricTable(title: string, metrics: Record<ExtractionField, FieldMetrics>): string {
    const lines = [
      `### ${title}`,
      '',
      '| Field | Exact match | Precision | Recall | F1 | Missing-field detection | TP | FP | FN | TN |',
      '|---|---|---|---|---|---|---|---|---|---|',
    ];
    for (const field of EXTRACTION_FIELDS) {
      const row = metrics[field];
      lines.push(
        `| ${field} | ${formatPercent(row.exactMatchAccuracy)} (${row.exactMatches}/${row.samples}) | ${formatPercent(row.precision)} | ${formatPercent(row.recall)} | ${formatPercent(row.f1)} | ${formatPercent(row.missingFieldDetectionRate)} | ${row.truePositive} | ${row.falsePositive} | ${row.falseNegative} | ${row.trueNegative} |`,
      );
    }
    return lines.join('\n');
  }

  function formatRate(label: string, value: Rate): string {
    return `- ${label}: ${formatPercent(value.value)} (${value.numerator}/${value.denominator})`;
  }

  const markdown = [
    '# Phase 4 OCR, extraction, and classification evaluation',
    '',
    `Generated at: ${report.generatedAt}`,
    '',
    'This report contains measured results from the existing DocVerify AI pipeline. Predictions were not handwritten.',
    '',
    '## Pipeline actually executed',
    '',
    `- Extraction: \`${report.pipeline.extractionService}\``,
    `- OCR adapter: \`${report.pipeline.ocrAdapter}\``,
    `- Field parser: \`${report.pipeline.fieldParser}\``,
    `- Classification: \`${report.pipeline.classificationExecution}\` with prompt \`${report.pipeline.classificationPrompt}\``,
    `- AI provider / model: \`${report.pipeline.aiProvider}\` / \`${report.pipeline.aiModel}\``,
    `- AI API key present: ${report.pipeline.aiHasApiKey ? 'yes' : 'no'}`,
    `- Evaluation samples scored: ${report.sampleCount}`,
    `- Transcript samples scored: ${transcriptSamples.length}`,
    `- Language certificate samples scored: ${languageSamples.length}`,
    `- Unknown / invalid samples scored: ${unknownSamples.length}`,
    '',
    '## Limitations',
    '',
    ...report.limitations.map((item) => `- ${item}`),
    '',
    '## Extraction status counts',
    '',
    ...Object.entries(report.extractionStatusCounts).map(([status, count]) => `- ${status}: ${count}`),
    '',
    '## Classification',
    '',
    `- AI classification outputs produced: ${report.classification.outputsProduced}`,
    formatRate('Document classification accuracy', report.classification.accuracy),
    formatRate('Transcript classification accuracy', report.classification.transcriptAccuracy),
    formatRate(
      'Language certificate classification accuracy',
      report.classification.languageCertificateAccuracy,
    ),
    formatRate('Unknown document detection', report.classification.unknownDocumentDetection),
    `- Incorrect AI classifications observed: ${report.classification.incorrectClassificationCount}`,
    '',
    report.classification.note,
    '',
    '## Metric formulas',
    '',
    '- Exact match accuracy = exact matches / samples. Both gold and prediction missing counts as a match.',
    '- TP: gold present, prediction present, values match after normalization.',
    '- FP: prediction present and gold missing, or both present but values differ.',
    '- FN: gold present and prediction missing, or both present but values differ.',
    '- TN: gold missing and prediction missing.',
    '- Precision = TP / (TP + FP). Recall = TP / (TP + FN). F1 = 2PR / (P + R).',
    '- Missing-field detection rate = TN / gold-missing samples.',
    '- Classification accuracy = correct predicted classes / samples with a predicted class.',
    '- If a denominator is 0, the metric is reported as n/a.',
    '',
    'Normalization: names/institutions/qualifications are case-folded and stripped of punctuation; identifiers keep alphanumeric characters; dates prefer ISO `YYYY-MM-DD`; scores compare numerically.',
    '',
    'A high exact-match rate with n/a precision and n/a recall means the gold field was missing and the parser also returned missing. That is not evidence that the field can be extracted when it is present.',
    '',
    'Full formula notes: `scripts/evaluation/METRICS.md`.',
    '',
    '## Extraction metrics — all evaluation samples',
    '',
    metricTable('All evaluation samples', report.metrics.allEvaluationSamples),
    '',
    '## Extraction metrics — transcripts',
    '',
    metricTable('Transcripts', report.metrics.transcripts),
    '',
    '## Extraction metrics — language certificates',
    '',
    metricTable('Language certificates', report.metrics.languageCertificates),
    '',
    '## Extraction metrics — unknown / invalid documents',
    '',
    metricTable('Unknown documents', report.metrics.unknownDocuments),
    '',
    '## Failed or low-confidence extraction cases',
    '',
    extractionFailures.length === 0
      ? '- None'
      : extractionFailures
          .map(
            (sample) =>
              `- ${sample.id} (${sample.scenario}): ${sample.extraction.status}${sample.extraction.failureReason ? ` — ${sample.extraction.failureReason}` : ''}`,
          )
          .join('\n'),
    '',
    '## Sample-level failure analysis',
    '',
    ...sampleResults
      .filter((sample) => sample.failures.length > 0)
      .map((sample) => {
        return [`### ${sample.id}`, '', ...sample.failures.map((failure) => `- ${failure}`), ''].join(
          '\n',
        );
      }),
    '## Unknown / invalid documents',
    '',
    ...unknownSamples.map(
      (sample) =>
        `- ${sample.id}: extraction ${sample.extraction.status}; AI classification status ${sample.classification.aiStatus}; predicted type ${sample.classification.predictedDocumentType ?? 'none'}`,
    ),
    '',
  ].join('\n');

  fs.writeFileSync(path.join(reportsDir, 'extraction-classification-summary.md'), markdown);
  fs.copyFileSync(
    path.join(repoRoot, 'scripts/evaluation/METRICS.md'),
    path.join(reportsDir, 'evaluation-metrics-and-assumptions.md'),
  );

  console.log(
    JSON.stringify(
      {
        sampleCount: report.sampleCount,
        extractionStatusCounts: report.extractionStatusCounts,
        classificationOutputs: report.classification.outputsProduced,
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
