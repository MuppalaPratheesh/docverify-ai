export type RetrievedRelevance = {
  relevant: boolean;
};

export function precisionAtK(retrieved: RetrievedRelevance[], k: number): number | null {
  if (k <= 0) return null;
  const window = retrieved.slice(0, k);
  if (window.length === 0) return 0;
  const relevantCount = window.filter((item) => item.relevant).length;
  return relevantCount / k;
}

export function recallAtK(
  retrieved: RetrievedRelevance[],
  totalRelevant: number,
  k: number,
): number | null {
  if (totalRelevant <= 0) return null;
  const relevantRetrieved = retrieved.slice(0, k).filter((item) => item.relevant).length;
  return relevantRetrieved / totalRelevant;
}

export function reciprocalRank(retrieved: RetrievedRelevance[]): number {
  const index = retrieved.findIndex((item) => item.relevant);
  return index === -1 ? 0 : 1 / (index + 1);
}

export function mean(values: Array<number | null | undefined>): number | null {
  const present = values.filter((value): value is number => typeof value === 'number');
  if (present.length === 0) return null;
  return present.reduce((sum, value) => sum + value, 0) / present.length;
}

export function rate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return numerator / denominator;
}

export function formatPercent(value: number | null): string {
  return value === null ? 'n/a' : `${(value * 100).toFixed(1)}%`;
}

export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function containsFact(haystack: string, fact: string): boolean {
  if (normalizeText(haystack).includes(normalizeText(fact))) {
    return true;
  }

  if (/^\d+(?:\.\d+)?$/.test(fact.trim())) {
    const expected = Number(fact);
    const tokens = haystack.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
    return tokens.some((token) => Number(token) === expected);
  }

  return false;
}

const INSUFFICIENT_EVIDENCE_MESSAGE =
  'Cannot determine the answer from the available application documents and retrieved admissions rules.';

export function isInsufficientEvidenceAnswer(answer: string, insufficientEvidence: boolean): boolean {
  return insufficientEvidence && containsFact(answer, INSUFFICIENT_EVIDENCE_MESSAGE);
}

export function extractAnswerClaims(answer: string, insufficientEvidence: boolean): string[] {
  if (isInsufficientEvidenceAnswer(answer, true) && insufficientEvidence) {
    return [];
  }

  const claims = new Set<string>();
  const versionStripped = answer.replace(/\bv?\d+\.\d+\.\d+\b/gi, ' ');
  const patterns = [
    /\b\d+\.\d+\b/g,
    /\b(?:DEGREE_CERTIFICATE|TRANSCRIPT|LANGUAGE_CERTIFICATE)\b/g,
    /\b(?:PASSED|FAILED|NEEDS_REVIEW|UNKNOWN|NEEDS_INFORMATION|APPROVED|REJECTED)\b/g,
    /\b(?:IELTS|TOEFL|CAMBRIDGE)\b/gi,
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\b\d+\s+months\b/gi,
  ];

  for (const pattern of patterns) {
    for (const match of versionStripped.match(pattern) ?? []) {
      claims.add(match);
    }
  }

  return Array.from(claims);
}

export function claimSupported(claim: string, context: string): boolean {
  return containsFact(context, claim);
}
