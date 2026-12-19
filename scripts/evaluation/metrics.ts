import { isMissing, valuesMatch } from './normalize';

export const EXTRACTION_FIELDS = [
  'applicantName',
  'institutionName',
  'registrationOrCertificateId',
  'documentDate',
  'qualification',
  'courses',
  'marksGradesScores',
  'proficiencyLevel',
  'expiryDate',
] as const;

export type ExtractionField = (typeof EXTRACTION_FIELDS)[number];

export type FieldTally = {
  samples: number;
  exactMatches: number;
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
  goldPresent: number;
  goldMissing: number;
  predictedPresent: number;
};

export type FieldMetrics = FieldTally & {
  exactMatchAccuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  missingFieldDetectionRate: number | null;
};

export type Rate = {
  numerator: number;
  denominator: number;
  value: number | null;
};

export function emptyTally(): FieldTally {
  return {
    samples: 0,
    exactMatches: 0,
    truePositive: 0,
    falsePositive: 0,
    falseNegative: 0,
    trueNegative: 0,
    goldPresent: 0,
    goldMissing: 0,
    predictedPresent: 0,
  };
}

export function rate(numerator: number, denominator: number): Rate {
  return {
    numerator,
    denominator,
    value: denominator === 0 ? null : numerator / denominator,
  };
}

export function scoreField(
  field: string,
  gold: unknown,
  predicted: unknown,
): {
  match: boolean;
  outcome: 'TP' | 'FP' | 'FN' | 'TN' | 'MISMATCH';
} {
  const goldMissing = isMissing(gold);
  const predictedMissing = isMissing(predicted);
  const match = valuesMatch(field, gold, predicted);

  if (goldMissing && predictedMissing) {
    return { match: true, outcome: 'TN' };
  }
  if (goldMissing && !predictedMissing) {
    return { match: false, outcome: 'FP' };
  }
  if (!goldMissing && predictedMissing) {
    return { match: false, outcome: 'FN' };
  }
  if (match) {
    return { match: true, outcome: 'TP' };
  }
  return { match: false, outcome: 'MISMATCH' };
}

export function addFieldScore(tally: FieldTally, field: string, gold: unknown, predicted: unknown): FieldTally {
  const scored = scoreField(field, gold, predicted);
  const next = { ...tally, samples: tally.samples + 1 };
  if (scored.match) next.exactMatches += 1;
  if (!isMissing(gold)) next.goldPresent += 1;
  else next.goldMissing += 1;
  if (!isMissing(predicted)) next.predictedPresent += 1;

  if (scored.outcome === 'TP') next.truePositive += 1;
  if (scored.outcome === 'FP') next.falsePositive += 1;
  if (scored.outcome === 'FN') next.falseNegative += 1;
  if (scored.outcome === 'TN') next.trueNegative += 1;
  if (scored.outcome === 'MISMATCH') {
    next.falsePositive += 1;
    next.falseNegative += 1;
  }
  return next;
}

export function finalizeFieldMetrics(tally: FieldTally): FieldMetrics {
  const precision = rate(tally.truePositive, tally.truePositive + tally.falsePositive);
  const recall = rate(tally.truePositive, tally.truePositive + tally.falseNegative);
  const f1 =
    precision.value === null || recall.value === null || precision.value + recall.value === 0
      ? { numerator: 0, denominator: 0, value: null }
      : {
          numerator: 2 * precision.value * recall.value,
          denominator: precision.value + recall.value,
          value: (2 * precision.value * recall.value) / (precision.value + recall.value),
        };

  return {
    ...tally,
    exactMatchAccuracy: rate(tally.exactMatches, tally.samples).value,
    precision: precision.value,
    recall: recall.value,
    f1: f1.value,
    missingFieldDetectionRate: rate(tally.trueNegative, tally.goldMissing).value,
  };
}

export function formatPercent(value: number | null): string {
  if (value === null) return 'n/a';
  return `${(value * 100).toFixed(1)}%`;
}
