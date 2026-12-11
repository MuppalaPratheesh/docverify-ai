import fs from 'node:fs/promises';
// Import the library entry directly to avoid pdf-parse v1.1.1's index.js self-test quirk.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Uint8Array,
) => Promise<{ text: string; numpages: number }>;

export type PdfEmbeddedTextResult = {
  text: string;
  pageCount: number;
  engine: 'pdf-parse';
};

export function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractEmbeddedPdfText(filePath: string): Promise<PdfEmbeddedTextResult> {
  const buffer = await fs.readFile(filePath);

  if (buffer.length === 0) {
    throw new Error('PDF file is empty');
  }

  // Copy into a fresh Uint8Array with byteOffset 0 so pdf.js never reads Node's shared Buffer slab pool.
  const parsed = await pdfParse(new Uint8Array(buffer));
  const text = normalizeExtractedText(parsed.text ?? '');
  const pageCount = typeof parsed.numpages === 'number' && parsed.numpages > 0 ? parsed.numpages : 1;

  return {
    text,
    pageCount,
    engine: 'pdf-parse',
  };
}
