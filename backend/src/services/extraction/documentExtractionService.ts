import fs from 'node:fs/promises';
import { ExtractionMethod, ExtractionStatus } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../middleware/errorHandler';
import { detectMimeFromSignature, resolveSafeStoragePath } from '../../utils/fileValidation';
import { getUploadRoot } from '../../utils/storage';
import { writeAuditLog } from '../auditService';
import { createDefaultOcrAdapter, type OcrAdapter } from './ocrAdapter';
import {
  extractEmbeddedPdfText,
  normalizeExtractedText,
  type PdfEmbeddedTextResult,
} from './pdfTextExtractor';

export const SUPPORTED_EXTRACTION_DOCUMENT_TYPES = [
  'DEGREE_CERTIFICATE',
  'TRANSCRIPT',
  'LANGUAGE_CERTIFICATE',
] as const;

export type SupportedExtractionDocumentType =
  (typeof SUPPORTED_EXTRACTION_DOCUMENT_TYPES)[number];

export function isSupportedExtractionDocumentType(
  code: string,
): code is SupportedExtractionDocumentType {
  return (SUPPORTED_EXTRACTION_DOCUMENT_TYPES as readonly string[]).includes(code);
}

export type ExtractionInput = {
  filePath: string;
  mimeType: string;
  documentTypeCode: string;
};

export type ExtractionOutcome = {
  status: ExtractionStatus;
  method: ExtractionMethod | null;
  extractedText: string | null;
  confidence: number | null;
  ocrEngine: string | null;
  pageCount: number | null;
  characterCount: number | null;
  failureReason: string | null;
};

export type PdfExtractorFn = (filePath: string) => Promise<PdfEmbeddedTextResult>;

export type DocumentExtractionServiceOptions = {
  ocrAdapter?: OcrAdapter;
  pdfExtractor?: PdfExtractorFn;
  minConfidence?: number;
  minDigitalPdfChars?: number;
};

const DEFAULT_MIN_DIGITAL_PDF_CHARS = 20;

function countNonWhitespaceChars(text: string): number {
  return text.replace(/\s+/g, '').length;
}

export class DocumentExtractionService {
  private readonly ocrAdapter: OcrAdapter;
  private readonly pdfExtractor: PdfExtractorFn;
  private readonly minConfidence: number;
  private readonly minDigitalPdfChars: number;

  constructor(options: DocumentExtractionServiceOptions = {}) {
    this.ocrAdapter = options.ocrAdapter ?? createDefaultOcrAdapter();
    this.pdfExtractor = options.pdfExtractor ?? extractEmbeddedPdfText;
    this.minConfidence = options.minConfidence ?? env.OCR_MIN_CONFIDENCE;
    this.minDigitalPdfChars = options.minDigitalPdfChars ?? DEFAULT_MIN_DIGITAL_PDF_CHARS;
  }

  /**
   * Extract text from a document file on disk.
   * Never invents text on error: returns FAILED or LOW_CONFIDENCE with a clear failureReason.
   */
  async extractFromFile(input: ExtractionInput): Promise<ExtractionOutcome> {
    if (!isSupportedExtractionDocumentType(input.documentTypeCode)) {
      return {
        status: ExtractionStatus.FAILED,
        method: null,
        extractedText: null,
        confidence: null,
        ocrEngine: null,
        pageCount: null,
        characterCount: null,
        failureReason: `Unsupported document type for text extraction: "${input.documentTypeCode}". Supported types: ${SUPPORTED_EXTRACTION_DOCUMENT_TYPES.join(', ')}`,
      };
    }

    let fileSize: number;
    try {
      const stat = await fs.stat(input.filePath);
      if (!stat.isFile()) {
        return this.failedOutcome(null, null, null, 'Document path is not a readable file');
      }
      fileSize = stat.size;
    } catch {
      return this.failedOutcome(null, null, null, 'Stored document file is missing or unreadable');
    }

    if (fileSize === 0) {
      return this.failedOutcome(null, null, null, 'Document file is empty and cannot be read');
    }

    const signatureMime = await this.readFileSignatureMime(input.filePath);
    if (!signatureMime) {
      return this.failedOutcome(
        null,
        null,
        null,
        'Unreadable file: content does not match a valid PDF, JPEG, or PNG signature',
      );
    }

    if (signatureMime !== input.mimeType) {
      return this.failedOutcome(
        null,
        null,
        null,
        `File signature (${signatureMime}) does not match declared MIME type (${input.mimeType})`,
      );
    }

    if (signatureMime === 'application/pdf') {
      return this.extractFromPdf(input);
    }

    if (signatureMime === 'image/jpeg' || signatureMime === 'image/png') {
      return this.runOcr(input, ExtractionMethod.OCR_IMAGE, 1);
    }

    return this.failedOutcome(
      null,
      null,
      null,
      `Unsupported MIME type for text extraction: ${input.mimeType}`,
    );
  }

  /**
   * Run text extraction for a persisted Application Document and store the result
   * in the linked DocumentExtraction record.
   */
  async extractAndStoreForDocument(documentId: string, actorId?: string | null) {
    const document = await prisma.document.findUnique({
      where: { id: documentId },
      include: {
        documentType: {
          select: { code: true, name: true },
        },
      },
    });

    if (!document) {
      throw new AppError('Document not found', 404);
    }

    const absolutePath = resolveSafeStoragePath(getUploadRoot(), document.storedFilename);
    const outcome = await this.extractFromFile({
      filePath: absolutePath,
      mimeType: document.mimeType,
      documentTypeCode: document.documentType.code,
    });

    const extractedAt = new Date();

    const record = await prisma.documentExtraction.upsert({
      where: { documentId: document.id },
      update: {
        status: outcome.status,
        method: outcome.method,
        extractedText: outcome.extractedText,
        confidence: outcome.confidence,
        ocrEngine: outcome.ocrEngine,
        pageCount: outcome.pageCount,
        characterCount: outcome.characterCount,
        failureReason: outcome.failureReason,
        extractedAt,
      },
      create: {
        documentId: document.id,
        status: outcome.status,
        method: outcome.method,
        extractedText: outcome.extractedText,
        confidence: outcome.confidence,
        ocrEngine: outcome.ocrEngine,
        pageCount: outcome.pageCount,
        characterCount: outcome.characterCount,
        failureReason: outcome.failureReason,
        extractedAt,
      },
    });

    await writeAuditLog({
      actorId: actorId ?? null,
      action:
        outcome.status === ExtractionStatus.FAILED
          ? 'DOCUMENT_TEXT_EXTRACTION_FAILED'
          : 'DOCUMENT_TEXT_EXTRACTED',
      entityType: 'Document',
      entityId: document.id,
      metadata: {
        documentTypeCode: document.documentType.code,
        status: outcome.status,
        method: outcome.method,
        ocrEngine: outcome.ocrEngine,
        confidence: outcome.confidence,
        characterCount: outcome.characterCount,
        failureReason: outcome.failureReason,
      },
    });

    return record;
  }

  async getDocumentExtraction(documentId: string) {
    return prisma.documentExtraction.findUnique({
      where: { documentId },
    });
  }

  /**
   * Extract any active application documents that do not yet have usable text.
   * Verification and Q&A call this so older uploads still produce readable fields.
   */
  async ensureExtractionsForApplication(applicationId: string, actorId?: string | null) {
    const documents = await prisma.document.findMany({
      where: { applicationId, status: 'ACTIVE' },
      include: { extraction: true },
      orderBy: { uploadedAt: 'asc' },
    });

    for (const document of documents) {
      const hasUsableText =
        Boolean(document.extraction?.extractedText?.trim()) &&
        document.extraction?.status !== ExtractionStatus.FAILED;
      if (hasUsableText) {
        continue;
      }

      try {
        await this.extractAndStoreForDocument(document.id, actorId);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown extraction error';
        console.warn(`Skipped text extraction for document ${document.id}: ${message}`);
      }
    }
  }

  private async extractFromPdf(input: ExtractionInput): Promise<ExtractionOutcome> {
    let embedded: PdfEmbeddedTextResult;
    try {
      embedded = await this.pdfExtractor(input.filePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown PDF parsing error';
      return this.failedOutcome(
        ExtractionMethod.PDF_EMBEDDED_TEXT,
        'pdf-parse',
        null,
        `Unreadable or corrupted PDF file: ${message}`,
      );
    }

    const nonWhitespaceChars = countNonWhitespaceChars(embedded.text);

    if (nonWhitespaceChars >= this.minDigitalPdfChars) {
      return {
        status: ExtractionStatus.COMPLETED,
        method: ExtractionMethod.PDF_EMBEDDED_TEXT,
        extractedText: embedded.text,
        confidence: 1.0,
        ocrEngine: embedded.engine,
        pageCount: embedded.pageCount,
        characterCount: embedded.text.length,
        failureReason: null,
      };
    }

    // Embedded text is absent or negligible -> treat as a scanned PDF and delegate to OCR adapter.
    return this.runOcr(input, ExtractionMethod.OCR_SCANNED_PDF, embedded.pageCount);
  }

  private async runOcr(
    input: ExtractionInput,
    method: ExtractionMethod,
    pageCount: number | null,
  ): Promise<ExtractionOutcome> {
    try {
      const result = await this.ocrAdapter.extractText({
        filePath: input.filePath,
        mimeType: input.mimeType,
        documentTypeCode: input.documentTypeCode,
      });

      const normalized = normalizeExtractedText(result.text ?? '');
      const confidence =
        result.confidence !== null && Number.isFinite(result.confidence)
          ? Math.min(1, Math.max(0, result.confidence))
          : null;

      if (countNonWhitespaceChars(normalized) === 0) {
        return {
          status: ExtractionStatus.FAILED,
          method,
          extractedText: null,
          confidence,
          ocrEngine: result.engine || this.ocrAdapter.name,
          pageCount,
          characterCount: 0,
          failureReason: 'No readable text could be extracted from document',
        };
      }

      if (confidence === null) {
        return {
          status: ExtractionStatus.LOW_CONFIDENCE,
          method,
          extractedText: normalized,
          confidence: null,
          ocrEngine: result.engine || this.ocrAdapter.name,
          pageCount,
          characterCount: normalized.length,
          failureReason: 'OCR engine did not report a confidence score',
        };
      }

      if (confidence < this.minConfidence) {
        return {
          status: ExtractionStatus.LOW_CONFIDENCE,
          method,
          extractedText: normalized,
          confidence,
          ocrEngine: result.engine || this.ocrAdapter.name,
          pageCount,
          characterCount: normalized.length,
          failureReason: `OCR confidence (${confidence.toFixed(2)}) is below the required threshold (${this.minConfidence.toFixed(2)})`,
        };
      }

      return {
        status: ExtractionStatus.COMPLETED,
        method,
        extractedText: normalized,
        confidence,
        ocrEngine: result.engine || this.ocrAdapter.name,
        pageCount,
        characterCount: normalized.length,
        failureReason: null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown OCR failure';
      return this.failedOutcome(
        method,
        this.ocrAdapter.name,
        pageCount,
        `OCR extraction failed: ${message}`,
      );
    }
  }

  private async readFileSignatureMime(filePath: string) {
    let handle: fs.FileHandle | undefined;
    try {
      handle = await fs.open(filePath, 'r');
      const header = Buffer.alloc(16);
      const { bytesRead } = await handle.read(header, 0, 16, 0);
      return detectMimeFromSignature(header.subarray(0, bytesRead));
    } catch {
      return null;
    } finally {
      if (handle) {
        await handle.close();
      }
    }
  }

  private failedOutcome(
    method: ExtractionMethod | null,
    ocrEngine: string | null,
    pageCount: number | null,
    failureReason: string,
  ): ExtractionOutcome {
    return {
      status: ExtractionStatus.FAILED,
      method,
      extractedText: null,
      confidence: null,
      ocrEngine,
      pageCount,
      characterCount: null,
      failureReason,
    };
  }
}

export const documentExtractionService = new DocumentExtractionService();
