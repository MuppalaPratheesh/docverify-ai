import type { ExtractedReferenceSegment } from './referenceTextExtractor';

export type TextChunk = {
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  locationLabel: string;
  charStart: number;
  charEnd: number;
};

export type ChunkingOptions = {
  maxChunkChars?: number;
  overlapChars?: number;
};

const DEFAULT_MAX_CHUNK_CHARS = 800;
const DEFAULT_OVERLAP_CHARS = 120;

function extractHeading(paragraph: string): string | null {
  const firstLine = paragraph.split('\n')[0]?.trim() ?? '';
  const match = /^#{1,6}\s+(.+)$/.exec(firstLine);
  return match ? match[1].trim() : null;
}

function buildLocationLabel(
  pageNumber: number | null,
  sectionTitle: string | null,
  charStart: number,
  charEnd: number,
): string {
  const parts: string[] = [];
  if (pageNumber !== null) {
    parts.push(`Page ${pageNumber}`);
  }
  if (sectionTitle) {
    parts.push(`Section: ${sectionTitle}`);
  }
  parts.push(`chars ${charStart}-${charEnd}`);
  return parts.join(', ');
}

function splitLongParagraph(text: string, maxChars: number, overlapChars: number): string[] {
  if (text.length <= maxChars) {
    return [text];
  }

  const pieces: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length);

    if (end < text.length) {
      // Prefer breaking at sentence or word boundary inside the trailing half of the window.
      const windowSlice = text.slice(start, end);
      const minBreak = Math.floor(maxChars * 0.5);
      const sentenceBreak = Math.max(
        windowSlice.lastIndexOf('. '),
        windowSlice.lastIndexOf('? '),
        windowSlice.lastIndexOf('! '),
        windowSlice.lastIndexOf('\n'),
      );
      if (sentenceBreak >= minBreak) {
        end = start + sentenceBreak + 1;
      } else {
        const spaceBreak = windowSlice.lastIndexOf(' ');
        if (spaceBreak >= minBreak) {
          end = start + spaceBreak;
        }
      }
    }

    const piece = text.slice(start, end).trim();
    if (piece.length > 0) {
      pieces.push(piece);
    }

    if (end >= text.length) {
      break;
    }

    const nextStart = Math.max(start + 1, end - overlapChars);
    start = nextStart;
  }

  return pieces;
}

export function chunkReferenceSegments(
  segments: ExtractedReferenceSegment[],
  options: ChunkingOptions = {},
): TextChunk[] {
  const maxChunkChars = Math.max(100, options.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS);
  const overlapChars = Math.min(
    Math.max(0, options.overlapChars ?? DEFAULT_OVERLAP_CHARS),
    Math.floor(maxChunkChars / 2),
  );

  const chunks: TextChunk[] = [];
  let chunkIndex = 0;
  let globalOffset = 0;

  for (const segment of segments) {
    const paragraphs = segment.text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    let currentSection: string | null = null;
    let buffer = '';
    let bufferStart = globalOffset;

    const flushBuffer = () => {
      const content = buffer.trim();
      if (!content) {
        return;
      }
      const charStart = bufferStart;
      const charEnd = charStart + content.length;
      chunks.push({
        chunkIndex,
        content,
        pageNumber: segment.pageNumber,
        sectionTitle: currentSection,
        locationLabel: buildLocationLabel(segment.pageNumber, currentSection, charStart, charEnd),
        charStart,
        charEnd,
      });
      chunkIndex += 1;
    };

    for (const paragraph of paragraphs) {
      const heading = extractHeading(paragraph);
      if (heading) {
        // Start a fresh chunk at section boundaries when existing buffer already has content.
        if (buffer.trim().length > 0) {
          flushBuffer();
          buffer = '';
        }
        currentSection = heading;
        bufferStart = globalOffset;
      }

      if (paragraph.length > maxChunkChars) {
        if (buffer.trim().length > 0) {
          flushBuffer();
          buffer = '';
        }
        const pieces = splitLongParagraph(paragraph, maxChunkChars, overlapChars);
        let pieceOffset = globalOffset;
        for (const piece of pieces) {
          const charStart = pieceOffset;
          const charEnd = charStart + piece.length;
          chunks.push({
            chunkIndex,
            content: piece,
            pageNumber: segment.pageNumber,
            sectionTitle: currentSection,
            locationLabel: buildLocationLabel(segment.pageNumber, currentSection, charStart, charEnd),
            charStart,
            charEnd,
          });
          chunkIndex += 1;
          pieceOffset += Math.max(1, piece.length - overlapChars);
        }
        globalOffset += paragraph.length + 2;
        bufferStart = globalOffset;
        continue;
      }

      const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
      if (candidate.length <= maxChunkChars) {
        if (!buffer) {
          bufferStart = globalOffset;
        }
        buffer = candidate;
      } else {
        flushBuffer();
        const overlapText =
          overlapChars > 0 && buffer.length > overlapChars
            ? buffer.slice(buffer.length - overlapChars).trim()
            : '';
        buffer = overlapText ? `${overlapText}\n\n${paragraph}` : paragraph;
        bufferStart = Math.max(0, globalOffset - overlapText.length);
      }

      globalOffset += paragraph.length + 2;
    }

    if (buffer.trim().length > 0) {
      flushBuffer();
    }
  }

  return chunks;
}
