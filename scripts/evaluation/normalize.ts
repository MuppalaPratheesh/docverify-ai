export function isMissing(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

export function normalizeText(value: unknown): string | null {
  if (isMissing(value)) return null;
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeName(value: unknown): string | null {
  return normalizeText(value);
}

export function normalizeIdentifier(value: unknown): string | null {
  if (isMissing(value)) return null;
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeDate(value: unknown): string | null {
  if (isMissing(value)) return null;
  const raw = String(value).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{2})[/.](\d{2})[/.](\d{4})$/.exec(raw);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return normalizeText(raw);
}

export function normalizeNumber(value: unknown): number | null {
  if (isMissing(value)) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return normalizeNumber((value as { value: unknown }).value);
  }
  const parsed = Number(String(value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeLevel(value: unknown): string | null {
  if (isMissing(value)) return null;
  return String(value).trim().toUpperCase();
}

export function valuesMatch(
  field: string,
  gold: unknown,
  predicted: unknown,
): boolean {
  if (isMissing(gold) && isMissing(predicted)) return true;
  if (isMissing(gold) || isMissing(predicted)) return false;

  if (field === 'applicantName' || field === 'institutionName' || field === 'qualification') {
    return normalizeName(gold) === normalizeName(predicted);
  }
  if (field === 'registrationOrCertificateId') {
    return normalizeIdentifier(gold) === normalizeIdentifier(predicted);
  }
  if (field === 'documentDate' || field === 'expiryDate') {
    return normalizeDate(gold) === normalizeDate(predicted);
  }
  if (field === 'marksGradesScores') {
    const left = normalizeNumber(gold);
    const right = normalizeNumber(predicted);
    return left !== null && right !== null && Math.abs(left - right) < 1e-6;
  }
  if (field === 'proficiencyLevel') {
    return normalizeLevel(gold) === normalizeLevel(predicted);
  }
  if (field === 'courses') {
    return normalizeText(JSON.stringify(gold)) === normalizeText(JSON.stringify(predicted));
  }
  return normalizeText(gold) === normalizeText(predicted);
}
