import type { ExtractionField } from './metrics';

export type VisibleFields = Record<string, unknown>;

export type DatasetSample = {
  id: string;
  split: string;
  category: string;
  scenario: string;
  relativePath: string;
  mimeType: string;
  declaredDocumentType: string;
  expectedClassification: string;
  sourceLines: string[];
  visibleFields: VisibleFields;
};

function hasOwn(object: VisibleFields, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function lineValue(lines: string[], label: string): string | null {
  const pattern = new RegExp(`^${label}\\s*:\\s*(.+)$`, 'i');
  for (const line of lines) {
    const match = pattern.exec(line.trim());
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function parseGpaFromLines(lines: string[]): number | null {
  for (const line of lines) {
    const match = /(?:Cumulative\s+GPA|GPA)\s*[:-]?\s*(\d(?:\.\d{1,2})?)/i.exec(line);
    if (match?.[1]) return Number(match[1]);
  }
  return null;
}

function parseScoreFromLines(lines: string[]): number | null {
  for (const line of lines) {
    const match =
      /(?:Overall\s+Band\s+Score|Band\s+Score|Total\s+Score|Overall\s+Score|Score)\s*[:-]\s*(\d+(?:\.\d+)?)/i.exec(
        line,
      );
    if (match?.[1]) return Number(match[1]);
  }
  return null;
}

export function parseCourses(
  lines: string[],
): Array<{ code: string; title: string; marks: string; grade: string }> {
  const courses: Array<{ code: string; title: string; marks: string; grade: string }> = [];
  for (const line of lines) {
    const match = /^([A-Z]{2,}\d{2,})\s+(.+?)\s+(\d{1,3}|)\s+([A-F]|)$/.exec(line.trim());
    if (match) {
      courses.push({
        code: match[1],
        title: match[2].trim(),
        marks: match[3],
        grade: match[4],
      });
    }
  }
  return courses.filter((course) => course.marks !== '' || course.grade !== '');
}

function printedOrLabelled(
  visible: VisibleFields,
  key: string,
  printed: unknown,
): unknown {
  if (hasOwn(visible, key)) {
    return visible[key] ?? null;
  }
  return printed ?? null;
}

export function goldExtractionFields(sample: DatasetSample): Record<ExtractionField, unknown> {
  const visible = sample.visibleFields ?? {};
  const lines = sample.sourceLines ?? [];
  const printedCourses = parseCourses(lines);
  const printedQualification = lineValue(lines, 'Degree Title');
  const printedInstitution = lineValue(lines, 'Institution');
  const printedDate = lineValue(lines, 'Issue Date') ?? lineValue(lines, 'Test Date');
  const printedId =
    lineValue(lines, 'Registration Number') ?? lineValue(lines, 'Certificate ID');
  const printedLevel = lineValue(lines, 'Proficiency Level');
  const printedExpiry = lineValue(lines, 'Expiry Date') ?? lineValue(lines, 'Valid Until');
  const printedName =
    lineValue(lines, 'Student Name') ??
    lineValue(lines, 'Candidate Name') ??
    lineValue(lines, 'Applicant Name');

  let marksGradesScores: unknown = null;
  if (hasOwn(visible, 'gpa')) {
    marksGradesScores = visible.gpa ?? null;
  } else if (hasOwn(visible, 'languageScore')) {
    marksGradesScores = visible.languageScore ?? null;
  } else {
    marksGradesScores = parseGpaFromLines(lines) ?? parseScoreFromLines(lines);
  }

  const registrationOrCertificateId = hasOwn(visible, 'registrationNumber')
    ? (visible.registrationNumber ?? null)
    : hasOwn(visible, 'certificateId')
      ? (visible.certificateId ?? null)
      : printedId;

  return {
    applicantName: printedOrLabelled(visible, 'applicantName', printedName),
    institutionName: printedOrLabelled(visible, 'institutionName', printedInstitution),
    registrationOrCertificateId: registrationOrCertificateId ?? null,
    documentDate: printedOrLabelled(visible, 'issueDate', printedDate),
    qualification: printedOrLabelled(visible, 'degreeTitle', printedQualification),
    courses: hasOwn(visible, 'courses')
      ? (visible.courses ?? null)
      : printedCourses.length > 0
        ? printedCourses
        : null,
    marksGradesScores,
    proficiencyLevel: printedOrLabelled(visible, 'proficiencyLevel', printedLevel),
    expiryDate: printedOrLabelled(visible, 'expiryDate', printedExpiry),
  };
}

export function predictedExtractionFields(parsed: {
  applicantName: string | null;
  institutionName: string | null;
  degreeTitle: string | null;
  gpa: { value: number } | null;
  languageScore: { value: number } | null;
  issueDate: string | null;
} | null): Record<ExtractionField, unknown> {
  if (!parsed) {
    return {
      applicantName: null,
      institutionName: null,
      registrationOrCertificateId: null,
      documentDate: null,
      qualification: null,
      courses: null,
      marksGradesScores: null,
      proficiencyLevel: null,
      expiryDate: null,
    };
  }

  return {
    applicantName: parsed.applicantName,
    institutionName: parsed.institutionName,
    // parseDocumentFields currently has no registration, certificate ID, course,
    // proficiency-level, or expiry extractors. Null is the actual parser output.
    registrationOrCertificateId: null,
    documentDate: parsed.issueDate,
    qualification: parsed.degreeTitle,
    courses: null,
    marksGradesScores: parsed.gpa?.value ?? parsed.languageScore?.value ?? null,
    proficiencyLevel: null,
    expiryDate: null,
  };
}
