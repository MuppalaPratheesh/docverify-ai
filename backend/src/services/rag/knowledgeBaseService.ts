import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { UserRole } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../middleware/errorHandler';
import type { AuthUser } from '../../types/express';
import { writeAuditLog } from '../auditService';
import { createDefaultEmbeddingProvider, type EmbeddingProvider } from './embeddingProvider';
import {
  extractReferenceDocumentText,
  extractReferenceInlineText,
} from './referenceTextExtractor';
import { chunkReferenceSegments, type ChunkingOptions } from './textChunker';
import {
  createDefaultVectorStore,
  type KnowledgePointPayload,
  type VectorPoint,
  type VectorStore,
} from './vectorStore';

export type IngestReferenceDocumentInput = {
  referenceSourceId: string;
  file?: {
    path: string;
    mimeType: string;
    originalFilename: string;
  };
  inlineText?: string;
  chunking?: ChunkingOptions;
};

export type IngestReferenceResult = {
  referenceSourceId: string;
  sourceTitle: string;
  sourceVersion: string;
  effectiveDate: string;
  chunkCount: number;
  embeddingModel: string;
  vectorStore: string;
  chunks: Array<{
    chunkId: string;
    chunkIndex: number;
    pageNumber: number | null;
    sectionTitle: string | null;
    locationLabel: string;
  }>;
};

export type RetrievedChunk = {
  score: number;
  chunkId: string;
  documentId: string;
  chunkIndex: number;
  sourceTitle: string;
  sourceVersion: string;
  effectiveDate: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  locationLabel: string;
  content: string;
};

export type RetrieveOptions = {
  limit?: number;
  minScore?: number;
  referenceSourceId?: string;
};

export type KnowledgeBaseServiceOptions = {
  embeddingProvider?: EmbeddingProvider;
  vectorStore?: VectorStore;
  defaultChunking?: ChunkingOptions;
};

async function cleanupUploadedFile(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore cleanup errors for temporary reference uploads.
  }
}

export class KnowledgeBaseService {
  private readonly embeddingProvider: EmbeddingProvider;
  private readonly vectorStore: VectorStore;
  private readonly defaultChunking: ChunkingOptions;

  constructor(options: KnowledgeBaseServiceOptions = {}) {
    this.embeddingProvider = options.embeddingProvider ?? createDefaultEmbeddingProvider();
    this.vectorStore = options.vectorStore ?? createDefaultVectorStore();
    this.defaultChunking = options.defaultChunking ?? {};
  }

  /**
   * Administrator-only ingestion pipeline for approved synthetic admissions rules
   * and reference documents.
   */
  async ingestReferenceDocument(
    actor: AuthUser,
    input: IngestReferenceDocumentInput,
  ): Promise<IngestReferenceResult> {
    if (actor.role !== UserRole.ADMIN) {
      throw new AppError('Only administrators can ingest knowledge base documents', 403);
    }

    try {
      const source = await prisma.referenceSource.findUnique({
        where: { id: input.referenceSourceId },
      });

      if (!source) {
        throw new AppError('Reference source not found', 404);
      }

      if (!input.file && (!input.inlineText || input.inlineText.trim().length === 0)) {
        throw new AppError(
          'Provide either a supported reference document file (PDF, TXT, MD) or inline content',
          400,
        );
      }

      const segments = input.file
        ? await extractReferenceDocumentText(
            input.file.path,
            input.file.mimeType,
            input.file.originalFilename,
          )
        : extractReferenceInlineText(input.inlineText ?? '');

      const chunks = chunkReferenceSegments(segments, {
        ...this.defaultChunking,
        ...input.chunking,
      });

      if (chunks.length === 0) {
        throw new AppError('No text chunks could be produced from the reference document', 400);
      }

      const vectors = await this.embeddingProvider.embedTexts(chunks.map((c) => c.content));
      if (vectors.length !== chunks.length) {
        throw new AppError('Embedding count does not match chunk count', 502);
      }

      const dimensions = vectors[0]?.length ?? this.embeddingProvider.dimensions;
      await this.vectorStore.ensureCollection(dimensions);
      await this.vectorStore.deleteByDocumentId(source.id);

      const effectiveDateIso = source.effectiveDate.toISOString();
      const points: VectorPoint[] = chunks.map((chunk, idx) => {
        const chunkId = randomUUID();
        const payload: KnowledgePointPayload = {
          documentId: source.id,
          chunkId,
          chunkIndex: chunk.chunkIndex,
          sourceTitle: source.title,
          sourceVersion: source.version,
          effectiveDate: effectiveDateIso,
          pageNumber: chunk.pageNumber,
          sectionTitle: chunk.sectionTitle,
          locationLabel: chunk.locationLabel,
          charStart: chunk.charStart,
          charEnd: chunk.charEnd,
          content: chunk.content,
          embeddingModel: this.embeddingProvider.modelName,
        };
        return {
          id: chunkId,
          vector: vectors[idx],
          payload,
        };
      });

      await this.vectorStore.upsertPoints(points);

      await prisma.$transaction([
        prisma.knowledgeChunk.deleteMany({
          where: { referenceSourceId: source.id },
        }),
        prisma.knowledgeChunk.createMany({
          data: points.map((point) => ({
            id: point.id,
            referenceSourceId: source.id,
            chunkIndex: point.payload.chunkIndex,
            content: point.payload.content,
            pageNumber: point.payload.pageNumber,
            sectionTitle: point.payload.sectionTitle,
            locationLabel: point.payload.locationLabel,
            charStart: point.payload.charStart,
            charEnd: point.payload.charEnd,
            embeddingModel: point.payload.embeddingModel,
          })),
        }),
      ]);

      await writeAuditLog({
        actorId: actor.id,
        action: 'KNOWLEDGE_SOURCE_INGESTED',
        entityType: 'ReferenceSource',
        entityId: source.id,
        metadata: {
          sourceTitle: source.title,
          sourceVersion: source.version,
          effectiveDate: effectiveDateIso,
          chunkCount: points.length,
          embeddingProvider: this.embeddingProvider.name,
          embeddingModel: this.embeddingProvider.modelName,
          vectorStore: this.vectorStore.name,
        },
      });

      return {
        referenceSourceId: source.id,
        sourceTitle: source.title,
        sourceVersion: source.version,
        effectiveDate: effectiveDateIso,
        chunkCount: points.length,
        embeddingModel: this.embeddingProvider.modelName,
        vectorStore: this.vectorStore.name,
        chunks: points.map((point) => ({
          chunkId: point.payload.chunkId,
          chunkIndex: point.payload.chunkIndex,
          pageNumber: point.payload.pageNumber,
          sectionTitle: point.payload.sectionTitle,
          locationLabel: point.payload.locationLabel,
        })),
      };
    } finally {
      await cleanupUploadedFile(input.file?.path);
    }
  }

  /**
   * Retrieve the most relevant knowledge base chunks with full source metadata.
   */
  async retrieveRelevantChunks(
    query: string,
    options: RetrieveOptions = {},
  ): Promise<RetrievedChunk[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new AppError('Retrieval query must not be empty', 400);
    }

    const limit = Math.min(20, Math.max(1, options.limit ?? 5));
    const [queryVector] = await this.embeddingProvider.embedTexts([trimmed]);

    if (!queryVector || queryVector.length === 0) {
      throw new AppError('Failed to generate query embedding', 502);
    }

    const hits = await this.vectorStore.search(queryVector, {
      limit,
      minScore: options.minScore,
      documentId: options.referenceSourceId,
    });

    return hits.map((hit) => ({
      score: Number(hit.score.toFixed(4)),
      chunkId: hit.payload.chunkId,
      documentId: hit.payload.documentId,
      chunkIndex: hit.payload.chunkIndex,
      sourceTitle: hit.payload.sourceTitle,
      sourceVersion: hit.payload.sourceVersion,
      effectiveDate: hit.payload.effectiveDate,
      pageNumber: hit.payload.pageNumber,
      sectionTitle: hit.payload.sectionTitle,
      locationLabel: hit.payload.locationLabel,
      content: hit.payload.content,
    }));
  }
}

export const knowledgeBaseService = new KnowledgeBaseService();
