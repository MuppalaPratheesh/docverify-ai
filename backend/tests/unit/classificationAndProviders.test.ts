import { AiService } from '../../src/services/ai/aiService';
import {
  UnconfiguredEmbeddingProvider,
  type EmbeddingProvider,
} from '../../src/services/rag/embeddingProvider';
import { AppError } from '../../src/middleware/errorHandler';

describe('US-04 classification and offline provider boundaries', () => {
  it('records document classification metadata without calling a live model', async () => {
    const ai = new AiService({
      provider: 'stub',
      modelName: 'unconfigured-stub-model',
      timeoutMs: 5_000,
    });

    const result = await ai.executeOperation({
      promptName: 'document-classification',
      variables: {
        filename: 'synthetic-transcript.pdf',
        declaredDocumentType: 'UNSPECIFIED',
        documentText: 'SYNTHETIC ACADEMIC TRANSCRIPT\nStudent Name: Jordan Synthetic',
      },
    });

    expect(result.status).toBe('STUB_NOT_EXECUTED');
    expect(result.metadata.promptName).toBe('document-classification');
    expect(result.metadata.promptVersion).toBe('1.0.0');
    expect(result.renderedPrompt.userPrompt).toContain('UNSPECIFIED');
  });

  it('refuses stub embedding generation instead of calling an external API', async () => {
    const provider: EmbeddingProvider = new UnconfiguredEmbeddingProvider(
      'unconfigured-embedding-model',
      384,
    );
    await expect(provider.embedTexts(['minimum IELTS score'])).rejects.toMatchObject({
      statusCode: 503,
    } satisfies Partial<AppError>);
  });
});
