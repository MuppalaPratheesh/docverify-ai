import type { EmbeddingProvider } from '../../backend/src/services/rag/embeddingProvider.ts';

/**
 * Local lexical embedder used only when the configured embedding provider
 * cannot generate live vectors. This is Layer B retrieval, not a live model.
 */
export class LexicalBagOfWordsEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'phase4-lexical-bow';
  readonly modelName = 'phase4-lexical-bow-v1';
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
