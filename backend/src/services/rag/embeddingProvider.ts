import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import { LocalLexicalEmbeddingProvider } from './localEmbeddingProvider';

export interface EmbeddingProvider {
  readonly name: string;
  readonly modelName: string;
  readonly dimensions: number;
  embedTexts(texts: string[]): Promise<number[][]>;
}

export type OpenAiCompatibleEmbeddingConfig = {
  modelName: string;
  apiKey?: string;
  baseUrl?: string;
  dimensions: number;
  timeoutMs: number;
};

type OpenAiEmbeddingApiResponse = {
  data?: Array<{
    index: number;
    embedding: number[];
  }>;
};

/**
 * Configurable OpenAI-compatible embedding provider.
 * API keys are read strictly from environment variables.
 */
export class OpenAiCompatibleEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'openai-compatible';
  readonly modelName: string;
  readonly dimensions: number;
  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: OpenAiCompatibleEmbeddingConfig) {
    this.modelName = config.modelName;
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.dimensions = config.dimensions;
    this.timeoutMs = config.timeoutMs;
  }

  async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AppError(
        'Embedding API key is not configured. Set EMBEDDING_API_KEY (or AI_API_KEY) in environment variables.',
        503,
      );
    }

    const response = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.modelName,
        input: texts,
        dimensions: this.dimensions,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new AppError(
        `Embedding provider request failed with HTTP ${response.status}`,
        502,
      );
    }

    const body = (await response.json()) as OpenAiEmbeddingApiResponse;
    const rows = body.data ?? [];
    if (rows.length !== texts.length) {
      throw new AppError(
        `Embedding provider returned ${rows.length} vectors for ${texts.length} inputs`,
        502,
      );
    }

    const sorted = [...rows].sort((a, b) => a.index - b.index);
    return sorted.map((row) => row.embedding);
  }
}

export class UnconfiguredEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'stub';
  readonly modelName: string;
  readonly dimensions: number;

  constructor(modelName = env.EMBEDDING_MODEL, dimensions = env.EMBEDDING_DIMENSIONS) {
    this.modelName = modelName;
    this.dimensions = dimensions;
  }

  async embedTexts(): Promise<number[][]> {
    throw new AppError(
      'Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.',
      503,
    );
  }
}

export function createDefaultEmbeddingProvider(): EmbeddingProvider {
  if (env.EMBEDDING_PROVIDER === 'openai-compatible') {
    return new OpenAiCompatibleEmbeddingProvider({
      modelName: env.EMBEDDING_MODEL,
      apiKey: env.EMBEDDING_API_KEY || env.AI_API_KEY,
      baseUrl: env.EMBEDDING_BASE_URL || env.AI_BASE_URL,
      dimensions: env.EMBEDDING_DIMENSIONS,
      timeoutMs: env.EMBEDDING_TIMEOUT_MS,
    });
  }

  if (env.EMBEDDING_PROVIDER === 'local') {
    return new LocalLexicalEmbeddingProvider();
  }

  return new UnconfiguredEmbeddingProvider(env.EMBEDDING_MODEL, env.EMBEDDING_DIMENSIONS);
}
