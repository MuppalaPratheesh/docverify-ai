import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UserRole } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import * as auditService from '../../src/services/auditService';
import type { EmbeddingProvider } from '../../src/services/rag/embeddingProvider';
import { KnowledgeBaseService } from '../../src/services/rag/knowledgeBaseService';
import { chunkReferenceSegments } from '../../src/services/rag/textChunker';
import { InMemoryVectorStore, QdrantVectorStore } from '../../src/services/rag/vectorStore';
import { authUser } from '../helpers/fixtures';
import { cleanupFiles, createSyntheticDigitalPdf } from '../helpers/syntheticFiles';

/**
 * Deterministic bag-of-words hashed embedding provider for offline tests.
 * Requires no API keys or external services while preserving lexical cosine similarity.
 */
class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'fake-test-embedder';
  readonly modelName = 'fake-bow-v1';
  readonly dimensions = 64;

  async embedTexts(texts: string[]): Promise<number[][]> {
    return texts.map((text) => this.embedOne(text));
  }

  private embedOne(text: string): number[] {
    const vector = new Array<number>(this.dimensions).fill(0);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    for (const token of tokens) {
      let hash = 2166136261;
      for (let i = 0; i < token.length; i += 1) {
        hash ^= token.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const bucket = Math.abs(hash) % this.dimensions;
      vector[bucket] += 1;
    }

    const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    return norm === 0 ? vector : vector.map((val) => val / norm);
  }
}

describe('Phase 3 RAG knowledge base', () => {
  const createdFiles: string[] = [];

  const syntheticSource = {
    id: 'ref-synth-policy-1',
    title: 'Synthetic University Graduate Admissions Policy',
    version: '1.0.0',
    effectiveDate: new Date('2026-01-15T00:00:00.000Z'),
    sourceDescription: 'Synthetic admissions rules for automated tests.',
    createdAt: new Date('2026-01-15T00:00:00.000Z'),
  };

  afterEach(() => {
    cleanupFiles(createdFiles.splice(0, createdFiles.length));
    jest.restoreAllMocks();
  });

  function mockReferencePersistence() {
    jest.spyOn(prisma.referenceSource, 'findUnique').mockResolvedValue(syntheticSource as never);
    jest.spyOn(prisma.knowledgeChunk, 'deleteMany').mockResolvedValue({ count: 0 } as never);
    const createManySpy = jest
      .spyOn(prisma.knowledgeChunk, 'createMany')
      .mockResolvedValue({ count: 0 } as never);
    jest
      .spyOn(prisma, '$transaction')
      .mockImplementation((async (ops: Promise<unknown>[]) => Promise.all(ops)) as never);
    const auditSpy = jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);
    return { createManySpy, auditSpy };
  }

  it('enforces administrator-only access for knowledge base ingestion', async () => {
    const service = new KnowledgeBaseService({
      embeddingProvider: new FakeEmbeddingProvider(),
      vectorStore: new InMemoryVectorStore(),
    });

    await expect(
      service.ingestReferenceDocument(authUser('app-1', UserRole.APPLICANT), {
        referenceSourceId: syntheticSource.id,
        inlineText: 'Synthetic policy text',
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      service.ingestReferenceDocument(authUser('rev-1', UserRole.REVIEWER), {
        referenceSourceId: syntheticSource.id,
        inlineText: 'Synthetic policy text',
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('ingests synthetic markdown admissions rules and retrieves the most relevant chunks with full metadata', async () => {
    const { createManySpy, auditSpy } = mockReferencePersistence();
    const vectorStore = new InMemoryVectorStore();
    const service = new KnowledgeBaseService({
      embeddingProvider: new FakeEmbeddingProvider(),
      vectorStore,
      defaultChunking: { maxChunkChars: 450, overlapChars: 60 },
    });

    const sourceFile = path.resolve(
      process.cwd(),
      'data/synthetic-admissions-rules.v1.md',
    );
    const tempCopy = path.join(os.tmpdir(), `docverify-ref-${Date.now()}.md`);
    fs.copyFileSync(sourceFile, tempCopy);
    createdFiles.push(tempCopy);

    const admin = authUser('admin-1', UserRole.ADMIN, 'admin@docverify.test');
    const result = await service.ingestReferenceDocument(admin, {
      referenceSourceId: syntheticSource.id,
      file: {
        path: tempCopy,
        mimeType: 'text/markdown',
        originalFilename: 'synthetic-admissions-rules.v1.md',
      },
    });

    expect(result.referenceSourceId).toBe(syntheticSource.id);
    expect(result.sourceTitle).toBe(syntheticSource.title);
    expect(result.sourceVersion).toBe('1.0.0');
    expect(result.effectiveDate).toBe('2026-01-15T00:00:00.000Z');
    expect(result.chunkCount).toBeGreaterThanOrEqual(3);
    expect(result.embeddingModel).toBe('fake-bow-v1');
    expect(vectorStore.size()).toBe(result.chunkCount);
    expect(createManySpy).toHaveBeenCalledTimes(1);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        action: 'KNOWLEDGE_SOURCE_INGESTED',
        entityType: 'ReferenceSource',
        entityId: syntheticSource.id,
      }),
    );

    // Retrieve language certificate requirements
    const languageHits = await service.retrieveRelevantChunks(
      'minimum IELTS Academic band score TOEFL iBT language proficiency',
      { limit: 2 },
    );
    expect(languageHits.length).toBeGreaterThan(0);
    expect(languageHits[0].sectionTitle).toContain('Language Certificate');
    expect(languageHits[0].content).toContain('IELTS Academic');
    expect(languageHits[0].documentId).toBe(syntheticSource.id);
    expect(languageHits[0].sourceTitle).toBe(syntheticSource.title);
    expect(languageHits[0].sourceVersion).toBe('1.0.0');
    expect(languageHits[0].effectiveDate).toBe('2026-01-15T00:00:00.000Z');
    expect(languageHits[0].chunkId).toBeTruthy();
    expect(languageHits[0].locationLabel).toContain('Section:');

    // Retrieve GPA threshold requirement
    const gpaHits = await service.retrieveRelevantChunks(
      'minimum required cumulative GPA for standard admission 4.0 scale',
      { limit: 2 },
    );
    expect(gpaHits.length).toBeGreaterThan(0);
    expect(gpaHits[0].sectionTitle).toContain('Academic Transcript');
    expect(gpaHits[0].content).toContain('3.0 on a 4.0');
  });

  it('ingests synthetic digital PDF reference documents and preserves page metadata', async () => {
    mockReferencePersistence();
    const vectorStore = new InMemoryVectorStore();
    const service = new KnowledgeBaseService({
      embeddingProvider: new FakeEmbeddingProvider(),
      vectorStore,
    });

    const pdfPath = createSyntheticDigitalPdf([
      'SYNTHETIC ADMISSIONS DEGREE VERIFICATION GUIDE',
      'Bachelor degree certificate must include full name and graduation date.',
      'Provisional letters require final official diploma prior to enrollment.',
    ]);
    createdFiles.push(pdfPath);

    const admin = authUser('admin-1', UserRole.ADMIN, 'admin@docverify.test');
    const result = await service.ingestReferenceDocument(admin, {
      referenceSourceId: syntheticSource.id,
      file: {
        path: pdfPath,
        mimeType: 'application/pdf',
        originalFilename: 'synthetic-degree-guide.pdf',
      },
    });

    expect(result.chunkCount).toBe(1);
    expect(result.chunks[0].pageNumber).toBe(1);
    expect(result.chunks[0].locationLabel).toContain('Page 1');

    const hits = await service.retrieveRelevantChunks('provisional diploma graduation date', {
      limit: 1,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].pageNumber).toBe(1);
    expect(hits[0].content).toContain('Provisional letters');
  });

  it('replaces prior vectors cleanly when re-ingesting the same reference source', async () => {
    mockReferencePersistence();
    const vectorStore = new InMemoryVectorStore();
    const service = new KnowledgeBaseService({
      embeddingProvider: new FakeEmbeddingProvider(),
      vectorStore,
    });
    const admin = authUser('admin-1', UserRole.ADMIN);

    await service.ingestReferenceDocument(admin, {
      referenceSourceId: syntheticSource.id,
      inlineText: '## Old Policy\n\nLegacy synthetic requirement text.',
    });
    expect(vectorStore.size()).toBe(1);

    await service.ingestReferenceDocument(admin, {
      referenceSourceId: syntheticSource.id,
      inlineText: '## Updated Policy\n\nUpdated synthetic requirement text for 2026.',
    });
    expect(vectorStore.size()).toBe(1);

    const hits = await service.retrieveRelevantChunks('updated synthetic requirement 2026', {
      limit: 5,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].content).toContain('Updated synthetic requirement');
  });

  it('splits long paragraphs into overlapping chunks with deterministic offsets', () => {
    const longParagraph = Array.from(
      { length: 20 },
      (_, idx) => `Synthetic rule sentence number ${idx + 1} for admissions verification.`,
    ).join(' ');

    const chunks = chunkReferenceSegments([{ text: longParagraph, pageNumber: 2 }], {
      maxChunkChars: 250,
      overlapChars: 40,
    });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0].pageNumber).toBe(2);
    expect(chunks[0].locationLabel).toContain('Page 2');
    expect(chunks[1].chunkIndex).toBe(1);
  });

  it('sends properly formatted Qdrant REST API requests with metadata payload', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockImplementation((async (url: string | URL, init?: RequestInit) => {
        const target = String(url);
        if (init?.method === 'GET' && target.includes('/collections/')) {
          return new Response(null, { status: 404 });
        }
        if (init?.method === 'POST' && target.includes('/points/search')) {
          return new Response(
            JSON.stringify({
              result: [
                {
                  id: 'chunk-uuid-1',
                  score: 0.93,
                  payload: {
                    documentId: 'ref-1',
                    chunkId: 'chunk-uuid-1',
                    chunkIndex: 0,
                    sourceTitle: 'Synthetic Policy',
                    sourceVersion: '1.0.0',
                    effectiveDate: '2026-01-15T00:00:00.000Z',
                    pageNumber: 1,
                    sectionTitle: 'GPA Rules',
                    locationLabel: 'Page 1, Section: GPA Rules, chars 0-40',
                    charStart: 0,
                    charEnd: 40,
                    content: 'Minimum GPA 3.0 required.',
                    embeddingModel: 'fake-bow-v1',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch);

    const store = new QdrantVectorStore({
      url: 'http://qdrant:6333',
      apiKey: 'test-qdrant-key',
      collectionName: 'admissions_knowledge_base',
    });

    await store.ensureCollection(64);
    const hits = await store.search(new Array(64).fill(0.1), { limit: 3 });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://qdrant:6333/collections/admissions_knowledge_base',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ 'api-key': 'test-qdrant-key' }),
      }),
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].payload.sourceTitle).toBe('Synthetic Policy');
    expect(hits[0].score).toBe(0.93);
  });
});
