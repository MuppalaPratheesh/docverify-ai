import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../../middleware/errorHandler';
import { detectMimeFromSignature } from '../../utils/fileValidation';
import { extractEmbeddedPdfText, normalizeExtractedText } from '../extraction/pdfTextExtractor';

export const SUPPORTED_REFERENCE_MIME_TYPES = [
  'application/pdf',
  'text/plain',
  'text/markdown',
] as const;

export type SupportedReferenceMimeType = (typeof SUPPORTED_REFERENCE_MIME_TYPES)[number];

export function isSupportedReferenceMimeType(value: string): value is SupportedReferenceMimeType {
  return (SUPPORTED_REFERENCE_MIME_TYPES as readonly string[]).includes(value);
}

export type ExtractedReferenceSegment = {
  text: string;
  pageNumber: number | null;
};

export function inferReferenceMimeType(claimedMime: string, filename: string): SupportedReferenceMimeType | null {
  if (isSupportedReferenceMimeType(claimedMime)) {
    return claimedMime;
  }

  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.md' || ext === '.markdown') return 'text/markdown';
  if (ext === '.txt') return 'text/plain';
  return null;
}

export async function extractReferenceDocumentText(
  filePath: string,
  mimeType: string,
  originalFilename: string,
): Promise<ExtractedReferenceSegment[]> {
  const resolvedMime = inferReferenceMimeType(mimeType, originalFilename);
  if (!resolvedMime) {
    throw new AppError(
      `Unsupported reference document type "${mimeType}". Allowed: PDF, TXT, Markdown`,
      400,
    );
  }

  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch {
    throw new AppError('Reference document file is missing or unreadable', 400);
  }

  if (!stat.isFile() || stat.size === 0) {
    throw new AppError('Reference document file is empty', 400);
  }

  if (resolvedMime === 'application/pdf') {
    const handle = await fs.open(filePath, 'r');
    try {
      const header = Buffer.alloc(16);
      const { bytesRead } = await handle.read(header, 0, 16, 0);
      const signature = detectMimeFromSignature(header.subarray(0, bytesRead));
      if (signature !== 'application/pdf') {
        throw new AppError('Reference PDF file does not have a valid PDF signature', 400);
      }
    } finally {
      await handle.close();
    }

    let parsed;
    try {
      parsed = await extractEmbeddedPdfText(filePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown PDF error';
      throw new AppError(`Failed to extract text from reference PDF: ${message}`, 400);
    }

    if (!parsed.text) {
      throw new AppError(
        'Reference PDF contains no embedded text. Provide a digital PDF or Markdown/TXT reference document.',
        400,
      );
    }

    const rawPages = parsed.text.split('\f');
    if (rawPages.length > 1) {
      return rawPages
        .map((pageText, index) => ({
          text: normalizeExtractedText(pageText),
          pageNumber: index + 1,
        }))
        .filter((segment) => segment.text.length > 0);
    }

    return [{ text: parsed.text, pageNumber: 1 }];
  }

  // Plain text or Markdown
  const raw = await fs.readFile(filePath, 'utf8');
  return extractReferenceInlineText(raw);
}

export function extractReferenceInlineText(rawText: string): ExtractedReferenceSegment[] {
  const pages = rawText.split('\f');
  const hasExplicitPages = pages.length > 1;

  const segments = pages
    .map((pageText, index) => ({
      text: normalizeExtractedText(pageText),
      pageNumber: hasExplicitPages ? index + 1 : null,
    }))
    .filter((segment) => segment.text.length > 0);

  if (segments.length === 0) {
    throw new AppError('Reference document contains no readable text', 400);
  }

  return segments;
}
