-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" TEXT NOT NULL,
    "referenceSourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "pageNumber" INTEGER,
    "sectionTitle" TEXT,
    "locationLabel" TEXT NOT NULL,
    "charStart" INTEGER NOT NULL,
    "charEnd" INTEGER NOT NULL,
    "embeddingModel" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_chunks_referenceSourceId_chunkIndex_key" ON "knowledge_chunks"("referenceSourceId", "chunkIndex");

-- CreateIndex
CREATE INDEX "knowledge_chunks_referenceSourceId_idx" ON "knowledge_chunks"("referenceSourceId");

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_referenceSourceId_fkey" FOREIGN KEY ("referenceSourceId") REFERENCES "reference_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
