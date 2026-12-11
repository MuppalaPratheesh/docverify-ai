import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExtractionMethod, ExtractionStatus } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import * as auditService from '../../src/services/auditService';
import { DocumentExtractionService } from '../../src/services/extraction/documentExtractionService';
import {
  DisabledOcrAdapter,
  parseTesseractTsv,
  type OcrAdapter,
  type OcrInput,
  type OcrResult,
} from '../../src/services/extraction/ocrAdapter';
import * as storage from '../../src/utils/storage';
import {
  cleanupFiles,
  createCorruptPdf,
  createFakeTextFile,
  createSyntheticDigitalPdf,
  createSyntheticJpeg,
  createSyntheticPng,
} from '../helpers/syntheticFiles';

class StubOcrAdapter implements OcrAdapter {
  readonly name = 'synthetic-local-ocr';
  calls: OcrInput[] = [];
  private readonly handler: (input: OcrInput) => Promise<OcrResult>;

  constructor(handler: (input: OcrInput) => Promise<OcrResult>) {
    this.handler = handler;
  }

  async extractText(input: OcrInput): Promise<OcrResult> {
    this.calls.push(input);
    return this.handler(input);
  }
}

describe('Document text extraction service', () => {
  const createdFiles: string[] = [];

  afterEach(() => {
    cleanupFiles(createdFiles.splice(0, createdFiles.length));
    jest.restoreAllMocks();
  });

  it.each([
    [
      'DEGREE_CERTIFICATE',
      [
        'SYNTHETIC UNIVERSITY DEGREE CERTIFICATE',
        'Awarded to Synthetic Applicant',
        'Bachelor of Science in Computer Science',
      ],
    ],
    [
      'TRANSCRIPT',
      [
        'SYNTHETIC ACADEMIC TRANSCRIPT',
        'Course CS101 Algorithms Grade A',
        'Cumulative GPA 3.85',
      ],
    ],
    [
      'LANGUAGE_CERTIFICATE',
      [
        'SYNTHETIC LANGUAGE PROFICIENCY CERTIFICATE',
        'IELTS Academic Overall Band Score 7.5',
        'Candidate Synthetic Applicant',
      ],
    ],
  ])(
    'extracts embedded text from digital PDFs for %s without calling OCR',
    async (documentTypeCode, lines) => {
      const pdfPath = createSyntheticDigitalPdf(lines);
      createdFiles.push(pdfPath);

      const ocrAdapter = new StubOcrAdapter(async () => ({
        text: 'should not be called',
        confidence: 0.99,
        engine: 'synthetic-local-ocr',
      }));

      const service = new DocumentExtractionService({ ocrAdapter });
      const result = await service.extractFromFile({
        filePath: pdfPath,
        mimeType: 'application/pdf',
        documentTypeCode,
      });

      expect(result.status).toBe(ExtractionStatus.COMPLETED);
      expect(result.method).toBe(ExtractionMethod.PDF_EMBEDDED_TEXT);
      expect(result.confidence).toBe(1);
      expect(result.ocrEngine).toBe('pdf-parse');
      expect(result.pageCount).toBe(1);
      expect(result.failureReason).toBeNull();
      expect(result.extractedText).toContain(lines[0]);
      expect(result.extractedText).toContain(lines[1]);
      expect(ocrAdapter.calls).toHaveLength(0);
    },
  );

  it('delegates scanned PDFs (no embedded text) to the OCR adapter', async () => {
    const scannedPdfPath = createSyntheticDigitalPdf([]);
    createdFiles.push(scannedPdfPath);

    const ocrAdapter = new StubOcrAdapter(async () => ({
      text: 'SCANNED TRANSCRIPT - Synthetic Applicant - GPA 3.70',
      confidence: 0.88,
      engine: 'synthetic-local-ocr',
    }));

    const service = new DocumentExtractionService({ ocrAdapter, minConfidence: 0.65 });
    const result = await service.extractFromFile({
      filePath: scannedPdfPath,
      mimeType: 'application/pdf',
      documentTypeCode: 'TRANSCRIPT',
    });

    expect(ocrAdapter.calls).toHaveLength(1);
    expect(result.status).toBe(ExtractionStatus.COMPLETED);
    expect(result.method).toBe(ExtractionMethod.OCR_SCANNED_PDF);
    expect(result.extractedText).toBe('SCANNED TRANSCRIPT - Synthetic Applicant - GPA 3.70');
    expect(result.confidence).toBe(0.88);
    expect(result.failureReason).toBeNull();
  });

  it('extracts text from JPEG and PNG image uploads via the OCR adapter', async () => {
    const jpgPath = createSyntheticJpeg();
    const pngPath = createSyntheticPng();
    createdFiles.push(jpgPath, pngPath);

    const ocrAdapter = new StubOcrAdapter(async (input) => ({
      text:
        input.mimeType === 'image/jpeg'
          ? 'SYNTHETIC DEGREE CERTIFICATE JPG'
          : 'SYNTHETIC IELTS CERTIFICATE PNG',
      confidence: 0.91,
      engine: 'synthetic-local-ocr',
    }));

    const service = new DocumentExtractionService({ ocrAdapter, minConfidence: 0.65 });

    const jpgResult = await service.extractFromFile({
      filePath: jpgPath,
      mimeType: 'image/jpeg',
      documentTypeCode: 'DEGREE_CERTIFICATE',
    });
    const pngResult = await service.extractFromFile({
      filePath: pngPath,
      mimeType: 'image/png',
      documentTypeCode: 'LANGUAGE_CERTIFICATE',
    });

    expect(jpgResult.status).toBe(ExtractionStatus.COMPLETED);
    expect(jpgResult.method).toBe(ExtractionMethod.OCR_IMAGE);
    expect(jpgResult.extractedText).toBe('SYNTHETIC DEGREE CERTIFICATE JPG');

    expect(pngResult.status).toBe(ExtractionStatus.COMPLETED);
    expect(pngResult.method).toBe(ExtractionMethod.OCR_IMAGE);
    expect(pngResult.extractedText).toBe('SYNTHETIC IELTS CERTIFICATE PNG');
    expect(ocrAdapter.calls).toHaveLength(2);
  });

  it('stores LOW_CONFIDENCE status when OCR confidence is below threshold', async () => {
    const pngPath = createSyntheticPng();
    createdFiles.push(pngPath);

    const ocrAdapter = new StubOcrAdapter(async () => ({
      text: 'Blurry text fragment 7.0',
      confidence: 0.42,
      engine: 'synthetic-local-ocr',
    }));

    const service = new DocumentExtractionService({ ocrAdapter, minConfidence: 0.65 });
    const result = await service.extractFromFile({
      filePath: pngPath,
      mimeType: 'image/png',
      documentTypeCode: 'LANGUAGE_CERTIFICATE',
    });

    expect(result.status).toBe(ExtractionStatus.LOW_CONFIDENCE);
    expect(result.extractedText).toBe('Blurry text fragment 7.0');
    expect(result.confidence).toBe(0.42);
    expect(result.failureReason).toContain('below the required threshold');
  });

  it('returns FAILED without inventing text for corrupted PDFs, unreadable files, and empty files', async () => {
    const corruptPdf = createCorruptPdf();
    const fakeFile = createFakeTextFile();
    const emptyFile = path.join(os.tmpdir(), `docverify-empty-${Date.now()}.pdf`);
    fs.writeFileSync(emptyFile, '');
    createdFiles.push(corruptPdf, fakeFile, emptyFile);

    const service = new DocumentExtractionService({
      ocrAdapter: new DisabledOcrAdapter(),
    });

    const corruptResult = await service.extractFromFile({
      filePath: corruptPdf,
      mimeType: 'application/pdf',
      documentTypeCode: 'TRANSCRIPT',
    });
    expect(corruptResult.status).toBe(ExtractionStatus.FAILED);
    expect(corruptResult.extractedText).toBeNull();
    expect(corruptResult.failureReason).toContain('Unreadable or corrupted PDF');

    const fakeResult = await service.extractFromFile({
      filePath: fakeFile,
      mimeType: 'application/pdf',
      documentTypeCode: 'TRANSCRIPT',
    });
    expect(fakeResult.status).toBe(ExtractionStatus.FAILED);
    expect(fakeResult.extractedText).toBeNull();
    expect(fakeResult.failureReason).toContain('Unreadable file');

    const emptyResult = await service.extractFromFile({
      filePath: emptyFile,
      mimeType: 'application/pdf',
      documentTypeCode: 'TRANSCRIPT',
    });
    expect(emptyResult.status).toBe(ExtractionStatus.FAILED);
    expect(emptyResult.extractedText).toBeNull();
    expect(emptyResult.failureReason).toContain('empty');
  });

  it('returns FAILED without inventing text when OCR engine is unavailable or returns blank text', async () => {
    const pngPath = createSyntheticPng();
    createdFiles.push(pngPath);

    const disabledService = new DocumentExtractionService({
      ocrAdapter: new DisabledOcrAdapter(),
    });
    const disabledResult = await disabledService.extractFromFile({
      filePath: pngPath,
      mimeType: 'image/png',
      documentTypeCode: 'DEGREE_CERTIFICATE',
    });
    expect(disabledResult.status).toBe(ExtractionStatus.FAILED);
    expect(disabledResult.extractedText).toBeNull();
    expect(disabledResult.failureReason).toContain('OCR extraction failed');

    const emptyOcrService = new DocumentExtractionService({
      ocrAdapter: new StubOcrAdapter(async () => ({
        text: '   \n\t  ',
        confidence: 0.1,
        engine: 'synthetic-local-ocr',
      })),
    });
    const emptyOcrResult = await emptyOcrService.extractFromFile({
      filePath: pngPath,
      mimeType: 'image/png',
      documentTypeCode: 'DEGREE_CERTIFICATE',
    });
    expect(emptyOcrResult.status).toBe(ExtractionStatus.FAILED);
    expect(emptyOcrResult.extractedText).toBeNull();
    expect(emptyOcrResult.failureReason).toContain('No readable text');
  });

  it('rejects unsupported document types cleanly without inventing text', async () => {
    const pdfPath = createSyntheticDigitalPdf(['Some text that should not be extracted']);
    createdFiles.push(pdfPath);

    const service = new DocumentExtractionService({
      ocrAdapter: new DisabledOcrAdapter(),
    });
    const result = await service.extractFromFile({
      filePath: pdfPath,
      mimeType: 'application/pdf',
      documentTypeCode: 'PASSPORT',
    });

    expect(result.status).toBe(ExtractionStatus.FAILED);
    expect(result.extractedText).toBeNull();
    expect(result.failureReason).toContain('Unsupported document type');
  });

  it('parses local Tesseract TSV output into lines and normalized confidence', () => {
    const tsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '5\t1\t1\t1\t1\t1\t10\t10\t40\t12\t92\tSynthetic',
      '5\t1\t1\t1\t1\t2\t55\t10\t50\t12\t88\tDegree',
      '5\t1\t1\t1\t2\t1\t10\t30\t60\t12\t80\tCertificate',
    ].join('\n');

    const parsed = parseTesseractTsv(tsv);
    expect(parsed.text).toBe('Synthetic Degree\nCertificate');
    expect(parsed.confidence).toBeCloseTo(0.8667, 3);
  });

  it('persists extracted text and status linked to the existing application document', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docverify-extract-store-'));
    const storedFilename = 'synthetic-degree.pdf';
    const pdfPath = path.join(tempDir, storedFilename);
    createSyntheticDigitalPdf(
      ['SYNTHETIC DEGREE CERTIFICATE', 'Master of Information Technology'],
      pdfPath,
    );
    createdFiles.push(pdfPath);

    jest.spyOn(storage, 'getUploadRoot').mockReturnValue(tempDir);
    const auditSpy = jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);
    jest.spyOn(prisma.document, 'findUnique').mockResolvedValue({
      id: 'doc-synth-1',
      storedFilename,
      mimeType: 'application/pdf',
      documentType: { code: 'DEGREE_CERTIFICATE', name: 'Degree Certificate' },
    } as never);

    const upsertSpy = jest
      .spyOn(prisma.documentExtraction, 'upsert')
      .mockImplementation((async (args: { create: Record<string, unknown> }) => ({
        id: 'ext-synth-1',
        ...args.create,
      })) as never);

    const service = new DocumentExtractionService({
      ocrAdapter: new DisabledOcrAdapter(),
    });
    const stored = await service.extractAndStoreForDocument('doc-synth-1', 'reviewer-1');

    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { documentId: 'doc-synth-1' },
        create: expect.objectContaining({
          documentId: 'doc-synth-1',
          status: ExtractionStatus.COMPLETED,
          method: ExtractionMethod.PDF_EMBEDDED_TEXT,
          extractedText: expect.stringContaining('SYNTHETIC DEGREE CERTIFICATE'),
        }),
      }),
    );
    expect(stored.status).toBe(ExtractionStatus.COMPLETED);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'reviewer-1',
        action: 'DOCUMENT_TEXT_EXTRACTED',
        entityType: 'Document',
        entityId: 'doc-synth-1',
      }),
    );

    fs.rmSync(tempDir, { recursive: true, force: true });
  });
});
