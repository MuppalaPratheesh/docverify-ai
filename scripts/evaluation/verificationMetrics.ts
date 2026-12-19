import { formatPercent, rate, type Rate } from './metrics.ts';

export type VerificationStatus = 'PASSED' | 'FAILED' | 'NEEDS_REVIEW' | 'UNKNOWN';

export type BinaryTally = {
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
};

export type BinaryMetrics = BinaryTally & {
  precision: number | null;
  recall: number | null;
  f1: number | null;
  falseAcceptanceRate: number | null;
  falseRejectionRate: number | null;
};

export function emptyBinaryTally(): BinaryTally {
  return {
    truePositive: 0,
    falsePositive: 0,
    falseNegative: 0,
    trueNegative: 0,
  };
}

/**
 * Positive class is PASSED / accepted as meeting the requirement.
 * Gold or predicted values other than PASSED are treated as not accepted.
 */
export function addAcceptanceScore(
  tally: BinaryTally,
  goldAccepted: boolean,
  predictedAccepted: boolean,
): BinaryTally {
  const next = { ...tally };
  if (goldAccepted && predictedAccepted) next.truePositive += 1;
  else if (!goldAccepted && predictedAccepted) next.falsePositive += 1;
  else if (goldAccepted && !predictedAccepted) next.falseNegative += 1;
  else next.trueNegative += 1;
  return next;
}

export function finalizeBinaryMetrics(tally: BinaryTally): BinaryMetrics {
  const precision = rate(tally.truePositive, tally.truePositive + tally.falsePositive);
  const recall = rate(tally.truePositive, tally.truePositive + tally.falseNegative);
  const f1 =
    precision.value === null || recall.value === null || precision.value + recall.value === 0
      ? null
      : (2 * precision.value * recall.value) / (precision.value + recall.value);

  return {
    ...tally,
    precision: precision.value,
    recall: recall.value,
    f1,
    falseAcceptanceRate: rate(tally.falsePositive, tally.falsePositive + tally.trueNegative).value,
    falseRejectionRate: rate(tally.falseNegative, tally.falseNegative + tally.truePositive).value,
  };
}

export function agreementRate(matches: number, total: number): Rate {
  return rate(matches, total);
}

export { formatPercent, rate };
export type { Rate };
