import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { env } from '../../config/env';

const execFileAsync = promisify(execFile);

export type OcrInput = {
  filePath: string;
  mimeType: string;
  documentTypeCode: string;
};

export type OcrResult = {
  text: string;
  /** Normalized confidence score between 0 and 1, or null if unavailable. */
  confidence: number | null;
  engine: string;
  warnings?: string[];
};

/**
 * Service interface for local OCR adapters.
 * Implementations must never send admission documents to external AI services.
 */
export interface OcrAdapter {
  readonly name: string;
  extractText(input: OcrInput): Promise<OcrResult>;
}

/**
 * Parse Tesseract TSV output into reconstructed text and mean confidence (0..1).
 */
export function parseTesseractTsv(tsvOutput: string): { text: string; confidence: number | null } {
  const lines = tsvOutput.split(/\r?\n/);
  const wordsByLine = new Map<string, string[]>();
  const confidences: number[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) {
      continue;
    }

    const columns = line.split('\t');
    if (columns.length < 12) {
      continue;
    }

    const pageNum = columns[1];
    const blockNum = columns[2];
    const parNum = columns[3];
    const lineNum = columns[4];
    const rawConf = Number(columns[10]);
    const rawText = columns.slice(11).join('\t').trim();

    if (!rawText) {
      continue;
    }

    const lineKey = `${pageNum}:${blockNum}:${parNum}:${lineNum}`;
    const existing = wordsByLine.get(lineKey) ?? [];
    existing.push(rawText);
    wordsByLine.set(lineKey, existing);

    if (Number.isFinite(rawConf) && rawConf >= 0) {
      confidences.push(Math.min(100, Math.max(0, rawConf)) / 100);
    }
  }

  const reconstructedLines = Array.from(wordsByLine.values()).map((words) => words.join(' '));
  const text = reconstructedLines.join('\n').trim();
  const confidence =
    confidences.length > 0
      ? Number((confidences.reduce((sum, val) => sum + val, 0) / confidences.length).toFixed(4))
      : null;

  return { text, confidence };
}

/**
 * Local Tesseract CLI OCR adapter. Runs strictly on the local machine / container.
 */
export class LocalTesseractCliOcrAdapter implements OcrAdapter {
  readonly name = 'tesseract-local';
  private readonly binaryPath: string;
  private readonly timeoutMs: number;

  constructor(options?: { binaryPath?: string; timeoutMs?: number }) {
    this.binaryPath = options?.binaryPath ?? env.OCR_TESSERACT_PATH;
    this.timeoutMs = options?.timeoutMs ?? env.OCR_TIMEOUT_MS;
  }

  async extractText(input: OcrInput): Promise<OcrResult> {
    if (input.mimeType === 'application/pdf') {
      throw new Error(
        'Scanned PDF OCR requires rasterizing PDF pages to images before passing to local tesseract CLI',
      );
    }

    try {
      const { stdout } = await execFileAsync(
        this.binaryPath,
        [input.filePath, 'stdout', '--psm', '6', 'tsv'],
        {
          timeout: this.timeoutMs,
          maxBuffer: 10 * 1024 * 1024,
        },
      );

      const { text, confidence } = parseTesseractTsv(stdout);

      return {
        text,
        confidence,
        engine: this.name,
      };
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === 'ENOENT') {
        throw new Error(
          `Local OCR engine "${this.binaryPath}" is not installed or unavailable on PATH`,
          { cause: error },
        );
      }

      const reason = err.message || 'Unknown local OCR error';
      throw new Error(`Local OCR failed to read document: ${reason}`, { cause: error });
    }
  }
}

export class DisabledOcrAdapter implements OcrAdapter {
  readonly name = 'ocr-disabled';

  async extractText(): Promise<OcrResult> {
    throw new Error('Local OCR adapter is disabled by configuration (OCR_ADAPTER=disabled)');
  }
}

export function createDefaultOcrAdapter(): OcrAdapter {
  if (env.OCR_ADAPTER === 'disabled') {
    return new DisabledOcrAdapter();
  }
  return new LocalTesseractCliOcrAdapter();
}
