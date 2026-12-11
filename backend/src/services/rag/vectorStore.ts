import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';

export type KnowledgePointPayload = {
  documentId: string;
  chunkId: string;
  chunkIndex: number;
  sourceTitle: string;
  sourceVersion: string;
  effectiveDate: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  locationLabel: string;
  charStart: number;
  charEnd: number;
  content: string;
  embeddingModel: string;
};

export type VectorPoint = {
  id: string;
  vector: number[];
  payload: KnowledgePointPayload;
};

export type VectorSearchOptions = {
  limit: number;
  minScore?: number;
  documentId?: string;
};

export type VectorSearchHit = {
  id: string;
  score: number;
  payload: KnowledgePointPayload;
};

export interface VectorStore {
  readonly name: string;
  ensureCollection(dimensions: number): Promise<void>;
  upsertPoints(points: VectorPoint[]): Promise<void>;
  deleteByDocumentId(documentId: string): Promise<void>;
  search(queryVector: number[], options: VectorSearchOptions): Promise<VectorSearchHit[]>;
}

export type QdrantVectorStoreConfig = {
  url: string;
  apiKey?: string;
  collectionName: string;
  timeoutMs?: number;
};

/**
 * Qdrant REST API client using the existing Qdrant Docker service.
 */
export class QdrantVectorStore implements VectorStore {
  readonly name = 'qdrant';
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly collectionName: string;
  private readonly timeoutMs: number;

  constructor(config: QdrantVectorStoreConfig) {
    this.baseUrl = config.url.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
    this.collectionName = config.collectionName;
    this.timeoutMs = config.timeoutMs ?? 15_000;
  }

  private headers(): Record<string, string> {
    const result: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey && this.apiKey.trim().length > 0) {
      result['api-key'] = this.apiKey.trim();
    }
    return result;
  }

  async ensureCollection(dimensions: number): Promise<void> {
    const getRes = await fetch(
      `${this.baseUrl}/collections/${encodeURIComponent(this.collectionName)}`,
      {
        method: 'GET',
        headers: this.headers(),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );

    if (getRes.ok) {
      return;
    }

    if (getRes.status !== 404) {
      throw new AppError(`Qdrant collection check failed with HTTP ${getRes.status}`, 502);
    }

    const createRes = await fetch(
      `${this.baseUrl}/collections/${encodeURIComponent(this.collectionName)}`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({
          vectors: {
            size: dimensions,
            distance: 'Cosine',
          },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );

    if (!createRes.ok) {
      throw new AppError(`Qdrant collection creation failed with HTTP ${createRes.status}`, 502);
    }
  }

  async upsertPoints(points: VectorPoint[]): Promise<void> {
    if (points.length === 0) {
      return;
    }

    const res = await fetch(
      `${this.baseUrl}/collections/${encodeURIComponent(this.collectionName)}/points?wait=true`,
      {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({
          points: points.map((point) => ({
            id: point.id,
            vector: point.vector,
            payload: point.payload,
          })),
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );

    if (!res.ok) {
      throw new AppError(`Qdrant upsert failed with HTTP ${res.status}`, 502);
    }
  }

  async deleteByDocumentId(documentId: string): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/collections/${encodeURIComponent(this.collectionName)}/points/delete?wait=true`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          filter: {
            must: [
              {
                key: 'documentId',
                match: { value: documentId },
              },
            ],
          },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );

    if (!res.ok && res.status !== 404) {
      throw new AppError(`Qdrant delete failed with HTTP ${res.status}`, 502);
    }
  }

  async search(queryVector: number[], options: VectorSearchOptions): Promise<VectorSearchHit[]> {
    const body: Record<string, unknown> = {
      vector: queryVector,
      limit: options.limit,
      with_payload: true,
    };

    if (options.minScore !== undefined) {
      body.score_threshold = options.minScore;
    }

    if (options.documentId) {
      body.filter = {
        must: [
          {
            key: 'documentId',
            match: { value: options.documentId },
          },
        ],
      };
    }

    const res = await fetch(
      `${this.baseUrl}/collections/${encodeURIComponent(this.collectionName)}/points/search`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );

    if (!res.ok) {
      throw new AppError(`Qdrant search failed with HTTP ${res.status}`, 502);
    }

    const data = (await res.json()) as {
      result?: Array<{
        id: string;
        score: number;
        payload: KnowledgePointPayload;
      }>;
    };

    return (data.result ?? []).map((item) => ({
      id: String(item.id),
      score: item.score,
      payload: item.payload,
    }));
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Deterministic in-memory VectorStore test double (no Qdrant server required).
 */
export class InMemoryVectorStore implements VectorStore {
  readonly name = 'in-memory';
  private dimensions: number | null = null;
  private readonly points = new Map<string, VectorPoint>();

  async ensureCollection(dimensions: number): Promise<void> {
    if (this.dimensions !== null && this.dimensions !== dimensions) {
      throw new Error(
        `Vector dimensions mismatch: expected ${this.dimensions}, received ${dimensions}`,
      );
    }
    this.dimensions = dimensions;
  }

  async upsertPoints(points: VectorPoint[]): Promise<void> {
    for (const point of points) {
      this.points.set(point.id, point);
    }
  }

  async deleteByDocumentId(documentId: string): Promise<void> {
    for (const [id, point] of this.points.entries()) {
      if (point.payload.documentId === documentId) {
        this.points.delete(id);
      }
    }
  }

  async search(queryVector: number[], options: VectorSearchOptions): Promise<VectorSearchHit[]> {
    const scored: VectorSearchHit[] = [];

    for (const point of this.points.values()) {
      if (options.documentId && point.payload.documentId !== options.documentId) {
        continue;
      }

      const score = cosineSimilarity(queryVector, point.vector);
      if (options.minScore !== undefined && score < options.minScore) {
        continue;
      }

      scored.push({
        id: point.id,
        score,
        payload: point.payload,
      });
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, options.limit);
  }

  size(): number {
    return this.points.size;
  }
}

export function createDefaultVectorStore(): VectorStore {
  return new QdrantVectorStore({
    url: env.QDRANT_URL ?? 'http://localhost:6333',
    apiKey: env.QDRANT_API_KEY,
    collectionName: env.QDRANT_COLLECTION,
  });
}
