import fs from 'node:fs';
import path from 'node:path';
import { UserRole } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import type { EmbeddingProvider } from '../../src/services/rag/embeddingProvider';
import { KnowledgeBaseService } from '../../src/services/rag/knowledgeBaseService';
import { InMemoryVectorStore } from '../../src/services/rag/vectorStore';
import type { AuthUser } from '../../src/types/express';

/**
 * Deterministic bag-of-words embedder for offline Jest runs.
 * CI keeps EMBEDDING_PROVIDER=stub so live embedding APIs are never called.
 */
export class OfflineFakeEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'offline-fake-embedder';
  readonly modelName = 'offline-fake-bow-v1';
  readonly dimensions = 64;

  async embedTexts(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      const vector = new Array<number>(this.dimensions).fill(0);
      const tokens = text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length >= 2);
      for (const token of tokens) {
        let hash = 2166136261;
        for (let i = 0; i < token.length; i += 1) {
          hash ^= token.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
        vector[Math.abs(hash) % this.dimensions] += 1;
      }
      const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      return norm === 0 ? vector : vector.map((value) => value / norm);
    });
  }
}

export async function getSeededAdminActor(): Promise<AuthUser> {
  const admin = await prisma.user.findFirstOrThrow({
    where: { role: UserRole.ADMIN },
  });
  return {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
}

export async function getSeededReviewerActor(): Promise<AuthUser> {
  const reviewer = await prisma.user.findFirstOrThrow({
    where: { role: UserRole.REVIEWER },
  });
  return {
    id: reviewer.id,
    name: reviewer.name,
    email: reviewer.email,
    role: reviewer.role,
    createdAt: reviewer.createdAt,
    updatedAt: reviewer.updatedAt,
  };
}

export async function createOfflineKnowledgeBase(): Promise<{
  knowledgeBase: KnowledgeBaseService;
  referenceSourceId: string;
  chunkCount: number;
}> {
  const source = await prisma.referenceSource.findFirstOrThrow({
    where: { title: 'DocVerify Verification Baseline', version: '1.0.0' },
  });
  const knowledgeBase = new KnowledgeBaseService({
    embeddingProvider: new OfflineFakeEmbeddingProvider(),
    vectorStore: new InMemoryVectorStore(),
  });
  const content = fs.readFileSync(
    path.resolve(process.cwd(), 'data/synthetic-admissions-rules.v1.md'),
    'utf8',
  );
  const ingest = await knowledgeBase.ingestReferenceDocument(await getSeededAdminActor(), {
    referenceSourceId: source.id,
    inlineText: content,
  });

  return {
    knowledgeBase,
    referenceSourceId: source.id,
    chunkCount: ingest.chunkCount,
  };
}
