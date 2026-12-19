export type ParsedDocumentFields = {
  applicantName: string | null;
  dateOfBirth: string | null;
  degreeTitle: string | null;
  institutionName: string | null;
  gpa: { value: number; scale: number | null; raw: string } | null;
  ects: { value: number; raw: string } | null;
  languageTestName: 'IELTS' | 'TOEFL' | 'CAMBRIDGE_C1' | null;
  languageScore: { value: number; raw: string } | null;
  issueDate: string | null;
};

function cleanValue(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/[.;,]+$/, '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeDateString(raw: string): string | null {
  const trimmed = raw.trim();

  // YYYY-MM-DD
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }

  // DD/MM/YYYY or DD.MM.YYYY
  const dmy = /^(\d{2})[/.](\d{2})[/.](\d{4})$/.exec(trimmed);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }

  // Natural date e.g. "15 May 2025" or "May 15, 2025"
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return null;
}

export function normalizePersonName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseDocumentFields(text: string): ParsedDocumentFields {
  const applicantNameMatch =
    /(?:Applicant Name|Candidate Name|Student Name|Full Name|Candidate|Awarded to)\s*[:-]?[ \t]*([A-Z][A-Za-z'-]+(?:[ \t]+[A-Z][A-Za-z'-]+){1,4})/i.exec(
      text,
    );

  const dobMatch =
    /(?:Date of Birth|DOB|Born)\s*[:-]\s*(\d{4}-\d{2}-\d{2}|\d{2}[/.]\d{2}[/.]\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i.exec(
      text,
    );

  const degreeMatch =
    /(?:Degree Title|Degree|Qualification)\s*[:-]\s*([^\n]+)/i.exec(text) ??
    /\b((?:Bachelor|Master)\s+of\s+[A-Za-z\s&]+?(?=\n|$|,|\.|;))/i.exec(text);

  const institutionMatch =
    /(?:Institution|University|Awarded by)\s*[:-]\s*([^\n]+)/i.exec(text);

  const gpaMatch =
    /(?:Cumulative\s+GPA|GPA)\s*[:-]?\s*(\d(?:\.\d{1,2})?)(?:\s*(?:\/|out of|on a)\s*(\d(?:\.\d{1,2})?))?/i.exec(
      text,
    );

  const ectsMatch =
    /(?:Total\s+ECTS|ECTS(?:\s+Credits)?)\s*[:-]?\s*(\d{2,3}(?:\.\d+)?)/i.exec(text) ??
    /\b(\d{2,3}(?:\.\d+)?)\s*ECTS\b/i.exec(text);

  let languageTestName: ParsedDocumentFields['languageTestName'] = null;
  if (/\bIELTS\b/i.test(text)) {
    languageTestName = 'IELTS';
  } else if (/\bTOEFL\b/i.test(text)) {
    languageTestName = 'TOEFL';
  } else if (/\bCambridge\s+C1\b/i.test(text)) {
    languageTestName = 'CAMBRIDGE_C1';
  }

  let languageScore: ParsedDocumentFields['languageScore'] = null;
  if (languageTestName === 'IELTS') {
    const m =
      /(?:Overall\s+Band\s+Score|Band\s+Score|Overall\s+Score|Score)\s*[:-]?\s*(\d(?:\.\d)?)/i.exec(
        text,
      );
    if (m) {
      languageScore = { value: Number(m[1]), raw: m[0].trim() };
    }
  } else if (languageTestName === 'TOEFL') {
    const m = /(?:Total\s+Score|Overall\s+Score|Score)\s*[:-]?\s*(\d{2,3})/i.exec(text);
    if (m) {
      languageScore = { value: Number(m[1]), raw: m[0].trim() };
    }
  } else if (languageTestName === 'CAMBRIDGE_C1') {
    const m = /(?:Overall\s+Score|Score)\s*[:-]?\s*(\d{3})/i.exec(text);
    if (m) {
      languageScore = { value: Number(m[1]), raw: m[0].trim() };
    }
  }

  const issueDateMatch =
    /(?:Issue Date|Date of Issue|Test Date|Certificate Date|Conferral Date|Graduation Date)\s*[:-]\s*(\d{4}-\d{2}-\d{2}|\d{2}[/.]\d{2}[/.]\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i.exec(
      text,
    );

  return {
    applicantName: cleanValue(applicantNameMatch?.[1]),
    dateOfBirth: dobMatch?.[1] ? normalizeDateString(dobMatch[1]) : null,
    degreeTitle: cleanValue(degreeMatch?.[1]),
    institutionName: cleanValue(institutionMatch?.[1]),
    gpa: gpaMatch
      ? {
          value: Number(gpaMatch[1]),
          scale: gpaMatch[2] ? Number(gpaMatch[2]) : null,
          raw: gpaMatch[0].trim(),
        }
      : null,
    ects: ectsMatch
      ? {
          value: Number(ectsMatch[1]),
          raw: ectsMatch[0].trim(),
        }
      : null,
    languageTestName,
    languageScore,
    issueDate: issueDateMatch?.[1] ? normalizeDateString(issueDateMatch[1]) : null,
  };
}
