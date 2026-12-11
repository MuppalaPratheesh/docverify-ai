-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('PENDING', 'COMPLETED', 'LOW_CONFIDENCE', 'FAILED');

-- CreateEnum
CREATE TYPE "ExtractionMethod" AS ENUM ('PDF_EMBEDDED_TEXT', 'OCR_IMAGE', 'OCR_SCANNED_PDF');

-- CreateTable
CREATE TABLE "document_extractions" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "status" "ExtractionStatus" NOT NULL DEFAULT 'PENDING',
    "method" "ExtractionMethod",
    "extractedText" TEXT,
    "confidence" DOUBLE PRECISION,
    "ocrEngine" TEXT,
    "pageCount" INTEGER,
    "characterCount" INTEGER,
    "failureReason" TEXT,
    "extractedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_extractions_documentId_key" ON "document_extractions"("documentId");

-- CreateIndex
CREATE INDEX "document_extractions_status_idx" ON "document_extractions"("status");

-- CreateIndex
CREATE INDEX "document_extractions_extractedAt_idx" ON "document_extractions"("extractedAt");

-- AddForeignKey
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
