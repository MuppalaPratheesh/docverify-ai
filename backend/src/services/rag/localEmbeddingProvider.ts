import type { EmbeddingProvider } from './embeddingProvider';

/**
 * Deterministic local embedder for offline development.
 * This keeps verification and Q&A usable without an external embedding API.
 */
export class LocalLexicalEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'local';
  readonly modelName = 'local-lexical-v1';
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
