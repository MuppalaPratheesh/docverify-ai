import { isMissing, normalizeText, valuesMatch } from './normalize';

export type JsonParseResult = {
  rawJsonValid: boolean;
  recoveredJson: boolean;
  value: Record<string, unknown> | null;
  parseError: string | null;
};

export function extractJsonObject(raw: string): JsonParseResult {
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        rawJsonValid: true,
        recoveredJson: false,
        value: parsed as Record<string, unknown>,
        parseError: null,
      };
    }
    return {
      rawJsonValid: false,
      recoveredJson: false,
      value: null,
      parseError: 'JSON root is not an object',
    };
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced?.[1]?.trim() ?? trimmed.slice(trimmed.indexOf('{'), trimmed.lastIndexOf('}') + 1);
    if (!candidate) {
      return {
        rawJsonValid: false,
        recoveredJson: false,
        value: null,
        parseError: 'No JSON object found',
      };
    }
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          rawJsonValid: false,
          recoveredJson: true,
          value: parsed as Record<string, unknown>,
          parseError: 'Response was not raw JSON',
        };
      }
    } catch (error) {
      return {
        rawJsonValid: false,
        recoveredJson: false,
        value: null,
        parseError: error instanceof Error ? error.message : 'Invalid JSON',
      };
    }
    return {
      rawJsonValid: false,
      recoveredJson: false,
      value: null,
      parseError: 'Recovered payload is not a JSON object',
    };
  }
}

export function hasRequiredKeys(value: Record<string, unknown> | null, keys: string[]): boolean {
  if (!value) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function firstPresent(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(record, key) && !isMissing(record[key])) {
      return record[key];
    }
  }
  const additional = record.additionalFields;
  if (additional && typeof additional === 'object' && !Array.isArray(additional)) {
    const extra = additional as Record<string, unknown>;
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(extra, key) && !isMissing(extra[key])) {
        return extra[key];
      }
    }
  }
  return null;
}

function firstNumericOrPresent(record: Record<string, unknown>, keys: string[]): unknown {
  let fallback: unknown = null;
  for (const key of keys) {
    const value = firstPresent(record, [key]);
    if (isMissing(value)) continue;
    const parsed = parseNumericScore(value);
    if (typeof parsed === 'number') return parsed;
    if (fallback === null) fallback = value;
  }
  return fallback;
}

export function parseNumericScore(value: unknown): unknown {
  if (isMissing(value)) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return parseNumericScore((value as { value: unknown }).value);
  }
  const match = String(value).match(/(\d+(?:\.\d+)?)/);
  if (!match) return value;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : value;
}

export function mapExtractionPrediction(record: Record<string, unknown> | null): Record<string, unknown> {
  if (!record) {
    return {
      applicantName: null,
      institutionName: null,
      registrationOrCertificateId: null,
      documentDate: null,
      qualification: null,
      courses: null,
      marksGradesScores: null,
      languageTestName: null,
      languageScore: null,
      proficiencyLevel: null,
      expiryDate: null,
    };
  }

  const scoreKeys = [
    'marksGradesScores',
    'gpaOrGrade',
    'languageScore',
    'gpa',
    'cumulativeGPA',
    'overallScore',
  ];
  const marks = firstNumericOrPresent(record, scoreKeys);
  const languageScore = firstNumericOrPresent(record, ['languageScore', 'overallScore']);

  return {
    applicantName: firstPresent(record, ['applicantName']),
    institutionName: firstPresent(record, ['institutionName']),
    registrationOrCertificateId: firstPresent(record, [
      'registrationOrCertificateId',
      'registrationNumber',
      'certificateId',
    ]),
    documentDate: firstPresent(record, ['documentDate', 'issueDate', 'testDate']),
    qualification: firstPresent(record, ['qualification', 'degreeTitle']),
    courses: firstPresent(record, ['courses']),
    marksGradesScores: parseNumericScore(marks),
    languageTestName: firstPresent(record, ['languageTestName']),
    languageScore: parseNumericScore(languageScore),
    proficiencyLevel: firstPresent(record, ['proficiencyLevel']),
    expiryDate: firstPresent(record, ['expiryDate']),
  };
}

export function mapOverallStatus(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  if (normalized === 'PASS' || normalized === 'PASSED') return 'PASSED';
  if (normalized === 'FAIL' || normalized === 'FAILED') return 'FAILED';
  if (normalized === 'NEEDS_REVIEW' || normalized === 'INSUFFICIENT_EVIDENCE') return 'NEEDS_REVIEW';
  return normalized || null;
}

const CLASS_LABELS = [
  'DEGREE_CERTIFICATE',
  'TRANSCRIPT',
  'LANGUAGE_CERTIFICATE',
  'UNKNOWN',
] as const;

export function classificationMetrics(
  rows: Array<{ expected: string; predicted: string | null }>,
): {
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1: number | null;
  perClass: Record<string, { precision: number | null; recall: number | null; f1: number | null }>;
} {
  const perClass: Record<
    string,
    { precision: number | null; recall: number | null; f1: number | null }
  > = {};
  const precisions: number[] = [];
  const recalls: number[] = [];

  for (const label of CLASS_LABELS) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const row of rows) {
      const predicted = row.predicted;
      if (row.expected === label && predicted === label) tp += 1;
      if (row.expected !== label && predicted === label) fp += 1;
      if (row.expected === label && predicted !== label) fn += 1;
    }
    const precision = rate(tp, tp + fp);
    const recall = rate(tp, tp + fn);
    const score = f1(precision, recall);
    perClass[label] = { precision, recall, f1: score };
    if (precision !== null) precisions.push(precision);
    if (recall !== null) recalls.push(recall);
  }

  const precision = precisions.length
    ? precisions.reduce((sum, value) => sum + value, 0) / precisions.length
    : null;
  const recall = recalls.length
    ? recalls.reduce((sum, value) => sum + value, 0) / recalls.length
    : null;
  const correct = rows.filter((row) => row.predicted === row.expected).length;

  return {
    accuracy: rate(correct, rows.length),
    precision,
    recall,
    f1: f1(precision, recall),
    perClass,
  };
}

export function unsupportedFieldCount(
  gold: Record<string, unknown>,
  predicted: Record<string, unknown>,
): { unsupported: number; goldMissing: number } {
  let unsupported = 0;
  let goldMissing = 0;
  for (const field of Object.keys(gold)) {
    if (isMissing(gold[field])) {
      goldMissing += 1;
      if (!isMissing(predicted[field])) unsupported += 1;
    }
  }
  return { unsupported, goldMissing };
}

export function valueSupportedBySource(value: unknown, sourceText: string): boolean {
  if (isMissing(value)) return true;
  if (typeof value === 'number') {
    const tokens = sourceText.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
    return tokens.some((token) => Number(token) === value);
  }
  if (Array.isArray(value)) {
    return value.every((item) => valueSupportedBySource(item, sourceText));
  }
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).every((item) =>
      valueSupportedBySource(item, sourceText),
    );
  }
  const needle = normalizeText(value);
  const haystack = normalizeText(sourceText);
  return Boolean(needle && haystack && haystack.includes(needle));
}

export function extractionFaithfulness(
  predicted: Record<string, unknown>,
  sourceText: string,
): { supported: number; asserted: number } {
  let supported = 0;
  let asserted = 0;
  for (const value of Object.values(predicted)) {
    if (isMissing(value)) continue;
    asserted += 1;
    if (valueSupportedBySource(value, sourceText)) supported += 1;
  }
  return { supported, asserted };
}

function normalizeCourse(value: unknown): { code: string; title: string; marks: string; grade: string } | null {
  if (typeof value === 'string') {
    const match = /^([A-Z]{2,}\d{2,})\s+(.+?)(?:\s+(\d{1,3}))?(?:\s+([A-F]))?$/.exec(value.trim());
    if (!match) return null;
    return {
      code: match[1],
      title: normalizeText(match[2]) ?? '',
      marks: match[3] ?? '',
      grade: match[4] ?? '',
    };
  }
  if (!value || typeof value !== 'object') return null;
  const course = value as Record<string, unknown>;
  const code = String(course.code ?? course.courseCode ?? '').trim().toUpperCase();
  const title = normalizeText(course.title ?? course.courseName ?? '') ?? '';
  const marks = course.marks ?? course.mark ?? '';
  const grade = String(course.grade ?? '').trim().toUpperCase();
  if (!code && !title) return null;
  return { code, title, marks: marks === '' || marks === null || marks === undefined ? '' : String(marks), grade };
}

export function coursesMatch(gold: unknown, predicted: unknown): boolean {
  if (isMissing(gold) && isMissing(predicted)) return true;
  if (!Array.isArray(gold) || !Array.isArray(predicted) || gold.length !== predicted.length) return false;
  const left = gold.map(normalizeCourse);
  const right = predicted.map(normalizeCourse);
  if (left.some((item) => item === null) || right.some((item) => item === null)) return false;
  return left.every((course, index) => {
    const other = right[index];
    if (!course || !other) return false;
    if (course.code !== other.code) return false;
    if (course.title.replace(/ /g, '') !== other.title.replace(/ /g, '')) return false;
    if (course.marks && course.marks !== other.marks) return false;
    if (course.grade && course.grade !== other.grade) return false;
    return true;
  });
}

export function fieldExactMatch(field: string, gold: unknown, predicted: unknown): boolean {
  if (field === 'courses') return coursesMatch(gold, predicted);
  if (field === 'languageTestName' || field === 'languageScore') {
    if (isMissing(gold) && isMissing(predicted)) return true;
    if (isMissing(gold) || isMissing(predicted)) return false;
    if (field === 'languageScore') {
      return valuesMatch('marksGradesScores', gold, predicted);
    }
    return normalizeText(gold) === normalizeText(predicted);
  }
  return valuesMatch(field, gold, predicted);
}

export function rate(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

export function f1(precision: number | null, recall: number | null): number | null {
  if (precision === null || recall === null) return null;
  if (precision + recall === 0) return null;
  return (2 * precision * recall) / (precision + recall);
}
