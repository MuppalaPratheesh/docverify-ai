import fs from 'node:fs';
import path from 'node:path';

type Rate = number | null;

type Summary = {
  configuration: { id: string; name: string; promptVersion: string };
  extraction: {
    samples: number;
    exactMatchAccuracy: Rate;
    precision: Rate;
    recall: Rate;
    f1: Rate;
    structuredOutputValidity: Rate;
    rawJsonValidity: Rate;
    unsupportedFieldGeneration: Rate;
    faithfulness: Rate;
    fields?: Record<
      string,
      {
        precision: Rate;
        recall: Rate;
        f1: Rate;
      }
    >;
  };
  extractionByClass?: Record<
    string,
    {
      samples: number;
      exactMatchAccuracy: Rate;
      precision: Rate;
      recall: Rate;
      f1: Rate;
    }
  >;
  classification: {
    samples: number;
    accuracy: Rate;
    precision: Rate;
    recall: Rate;
    f1: Rate;
    structuredOutputValidity: Rate;
  };
  verification: {
    samples: number;
    overallAccuracy: Rate;
    structuredOutputValidity: Rate;
  };
  findings: {
    samples: number;
    structuredOutputValidity: Rate;
    faithfulness: Rate;
  };
  questionAnswering: {
    samples: number;
    insufficientEvidenceAccuracy: Rate;
    requiredFactRecall: Rate;
    faithfulness: Rate;
    structuredOutputValidity: Rate;
  };
  latencyMs: {
    mean: Rate;
    max: Rate;
    byTask?: Record<string, { mean: Rate; max: Rate }>;
  };
  tokens: {
    prompt: number;
    completion: number;
    total: number;
    available: boolean;
    byTask?: Record<string, number>;
  };
  failures: { modelErrors: number };
};

type Example = {
  configuration: string;
  task: string;
  id: string;
  outcome: 'success' | 'failure';
  expected: unknown;
  actual: unknown;
  notes: string;
};

function pct(value: Rate): string {
  if (value === null || value === undefined) return 'n/a';
  return `${(value * 100).toFixed(1)}%`;
}

function num(value: Rate, digits = 1): string {
  if (value === null || value === undefined) return 'n/a';
  return value.toFixed(digits);
}

export function writePromptComparisonReports(
  reportsDir: string,
  results: {
    generatedAt: string;
    evaluated: boolean;
    fullyEvaluated?: boolean;
    reason?: string;
    model: Record<string, unknown>;
    dataset: Record<string, unknown>;
    configurations: Record<
      string,
      {
        summary: Summary;
      }
    >;
    examples?: Example[];
  },
): void {
  fs.mkdirSync(reportsDir, { recursive: true });

  if (!results.evaluated) {
    const md = [
      '# Phase 4 prompt comparison',
      '',
      'Status: **not evaluated**.',
      '',
      results.reason ?? 'The evaluation endpoint was unavailable.',
      '',
      'No accuracy, precision, recall, F1, faithfulness, latency, or token figures are reported for this run.',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(reportsDir, 'prompt-comparison-summary.md'), md);
    return;
  }

  const ids = ['A', 'B', 'C'].filter((id) => results.configurations[id]);
  const summaries = Object.fromEntries(
    ids.map((id) => [id, results.configurations[id].summary]),
  ) as Record<string, Summary>;

  const lines: string[] = [
    '# Phase 4 prompt comparison — measured results',
    '',
    `Generated: ${results.generatedAt}`,
    `Fully evaluated: ${results.fullyEvaluated === false ? 'no' : 'yes'}`,
    '',
    'These figures are measured model outputs from one held-out synthetic run. They are not estimates.',
    '',
    '## Experiment settings',
    '',
    `- Provider: ${String(results.model.provider)}`,
    `- Model: ${String(results.model.model)}`,
    `- Base URL: ${String(results.model.baseUrl)}`,
    `- Temperature: ${String(results.model.temperature)}`,
    `- Seed: ${String(results.model.seed)}`,
    `- Dataset: ${JSON.stringify(results.dataset)}`,
    '',
    'Production Phase 3 prompts in `backend/prompts/` were not modified. Configuration A is an exact copy of those files.',
    '',
    '## Comparison table',
    '',
    '| Metric | A Baseline 1.0.0 | B Optimized 1.1.0 | C Strict 1.2.0 |',
    '|---|---|---|---|',
  ];

  const rows: Array<[string, (summary: Summary) => string]> = [
    ['Extraction exact-match accuracy', (s) => pct(s.extraction.exactMatchAccuracy)],
    ['Extraction precision', (s) => pct(s.extraction.precision)],
    ['Extraction recall', (s) => pct(s.extraction.recall)],
    ['Extraction F1', (s) => pct(s.extraction.f1)],
    ['Extraction structured-output validity', (s) => pct(s.extraction.structuredOutputValidity)],
    ['Extraction raw JSON validity', (s) => pct(s.extraction.rawJsonValidity)],
    ['Unsupported field generation', (s) => pct(s.extraction.unsupportedFieldGeneration)],
    ['Extraction faithfulness', (s) => pct(s.extraction.faithfulness)],
    ['Classification accuracy', (s) => pct(s.classification.accuracy)],
    ['Classification precision', (s) => pct(s.classification.precision)],
    ['Classification recall', (s) => pct(s.classification.recall)],
    ['Classification F1', (s) => pct(s.classification.f1)],
    ['Classification structured-output validity', (s) => pct(s.classification.structuredOutputValidity)],
    ['Verification overall accuracy', (s) => pct(s.verification.overallAccuracy)],
    ['Verification structured-output validity', (s) => pct(s.verification.structuredOutputValidity)],
    ['Finding structured-output validity', (s) => pct(s.findings.structuredOutputValidity)],
    ['Finding faithfulness', (s) => pct(s.findings.faithfulness)],
    ['Q&A insufficient-evidence accuracy', (s) => pct(s.questionAnswering.insufficientEvidenceAccuracy)],
    ['Q&A required-fact recall', (s) => pct(s.questionAnswering.requiredFactRecall)],
    ['Q&A faithfulness', (s) => pct(s.questionAnswering.faithfulness)],
    ['Q&A structured-output validity', (s) => pct(s.questionAnswering.structuredOutputValidity)],
    ['Mean latency (ms)', (s) => num(s.latencyMs.mean, 0)],
    ['Max latency (ms)', (s) => num(s.latencyMs.max, 0)],
    ['Total tokens', (s) => (s.tokens.available ? String(s.tokens.total) : 'unavailable')],
    ['Model errors', (s) => String(s.failures.modelErrors)],
  ];

  for (const [label, getter] of rows) {
    lines.push(
      `| ${label} | ${ids.includes('A') ? getter(summaries.A) : 'not evaluated'} | ${
        ids.includes('B') ? getter(summaries.B) : 'not evaluated'
      } | ${ids.includes('C') ? getter(summaries.C) : 'not evaluated'} |`,
    );
  }

  lines.push('', '## Extraction field metrics', '');
  lines.push('| Field | Metric | A | B | C |');
  lines.push('|---|---|---|---|---|');
  const fieldNames = [
    'applicantName',
    'institutionName',
    'registrationOrCertificateId',
    'documentDate',
    'qualification',
    'courses',
    'marksGradesScores',
    'proficiencyLevel',
    'expiryDate',
  ];
  for (const field of fieldNames) {
    for (const metric of ['precision', 'recall', 'f1'] as const) {
      const cell = (id: string) => {
        const value = summaries[id]?.extraction.fields?.[field]?.[metric] ?? null;
        return ids.includes(id) ? pct(value) : 'not evaluated';
      };
      lines.push(`| ${field} | ${metric} | ${cell('A')} | ${cell('B')} | ${cell('C')} |`);
    }
  }

  lines.push('', '## Extraction by document class', '');
  lines.push('| Class | Metric | A | B | C |');
  lines.push('|---|---|---|---|---|');
  for (const className of ['TRANSCRIPT', 'LANGUAGE_CERTIFICATE', 'UNKNOWN']) {
    for (const metric of ['exactMatchAccuracy', 'precision', 'recall', 'f1'] as const) {
      const cell = (id: string) => {
        const value = summaries[id]?.extractionByClass?.[className]?.[metric] ?? null;
        return ids.includes(id) ? pct(value) : 'not evaluated';
      };
      lines.push(`| ${className} | ${metric} | ${cell('A')} | ${cell('B')} | ${cell('C')} |`);
    }
  }

  lines.push('', '## Per-task latency and tokens', '');
  lines.push('| Task | Metric | A | B | C |');
  lines.push('|---|---|---|---|---|');
  for (const task of ['extraction', 'classification', 'verification', 'findings', 'questionAnswering']) {
    const latencyCell = (id: string) =>
      ids.includes(id) ? num(summaries[id].latencyMs.byTask?.[task]?.mean ?? null, 0) : 'not evaluated';
    const tokenCell = (id: string) =>
      ids.includes(id)
        ? String(summaries[id].tokens.byTask?.[task] ?? 'n/a')
        : 'not evaluated';
    lines.push(`| ${task} | mean latency ms | ${latencyCell('A')} | ${latencyCell('B')} | ${latencyCell('C')} |`);
    lines.push(`| ${task} | total tokens | ${tokenCell('A')} | ${tokenCell('B')} | ${tokenCell('C')} |`);
  }

  const examples = results.examples ?? [];
  const successes = examples.filter((item) => item.outcome === 'success');
  const failures = examples.filter((item) => item.outcome === 'failure');

  lines.push('', '## Representative successes', '');
  if (successes.length === 0) {
    lines.push('No success examples were recorded.');
  } else {
    for (const example of successes) {
      lines.push(
        `- **${example.configuration} / ${example.task} / ${example.id}**: ${example.notes}`,
      );
    }
  }

  lines.push('', '## Representative failures', '');
  if (failures.length === 0) {
    lines.push('No failure examples were recorded.');
  } else {
    for (const example of failures) {
      lines.push(
        `- **${example.configuration} / ${example.task} / ${example.id}**: ${example.notes}`,
      );
    }
  }

  lines.push(
    '',
    '## How to read these numbers',
    '',
    '- A higher score on this held-out synthetic set is not by itself a reason to replace the production baseline.',
    '- Runtime verification and Q&A still use deterministic services. This comparison evaluates prompt text against a local OpenAI-compatible model; it does not change product runtime behaviour.',
    '- Raw JSON validity counts responses that parse without fence recovery. Structured-output validity allows recovered JSON if the required keys are present.',
    '- Token counts are reported only when the provider returned usage metadata.',
    '- Q&A required-fact recall uses substring matching against gold tokens. A correct paraphrase such as "language certificate" does not match the gold token `LANGUAGE_CERTIFICATE`. A boolean `answer` value is scored as an empty string.',
    '- Classification is scored from held-out `sourceLines`. `TRN-EDGE-SCANPDF-01` has empty source text, so a filename-only transcript cannot be recovered from the supplied text.',
    '- Extraction faithfulness is a lexical check against the source text. A normalised title such as `Discrete Math` can fail even when the printed title is `DiscreteMath`.',
    '- Finding faithfulness prefers `evidenceQuote` when present. A quote that is not an exact substring is scored as unsupported.',
    '- Precision, recall, and F1 are not applicable when a field has no positive gold or predicted values.',
    '',
  );

  fs.writeFileSync(path.join(reportsDir, 'prompt-comparison-summary.md'), lines.join('\n'));
  fs.writeFileSync(
    path.join(reportsDir, 'success-examples.json'),
    JSON.stringify(successes, null, 2),
  );
  fs.writeFileSync(
    path.join(reportsDir, 'failure-examples.json'),
    JSON.stringify(failures, null, 2),
  );
}
