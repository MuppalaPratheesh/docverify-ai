import { env } from '../../config/env';
import { writeAuditLog } from '../auditService';
import {
  loadPromptTemplate,
  renderPromptTemplate,
  type PromptName,
  type RenderedPrompt,
} from './promptRegistry';

export type AiProviderName = 'stub' | 'openai-compatible';

export type AiServiceConfig = {
  provider: AiProviderName;
  modelName: string;
  apiKey?: string;
  baseUrl?: string;
  timeoutMs: number;
  promptsDir?: string;
};

export type AiOperationMetadata = {
  provider: AiProviderName;
  modelName: string;
  promptName: PromptName;
  promptVersion: string;
};

export type AiOperationRequest = {
  promptName: PromptName;
  promptVersion?: string;
  variables: Record<string, string>;
  actorId?: string | null;
  entityType?: string;
  entityId?: string;
  recordAudit?: boolean;
};

export type AiOperationResult = {
  status: 'STUB_NOT_EXECUTED';
  metadata: AiOperationMetadata;
  renderedPrompt: RenderedPrompt;
  executedAt: string;
};

export function getDefaultAiConfig(): AiServiceConfig {
  return {
    provider: env.AI_PROVIDER,
    modelName: env.AI_MODEL,
    apiKey: env.AI_API_KEY,
    baseUrl: env.AI_BASE_URL,
    timeoutMs: env.AI_TIMEOUT_MS,
    promptsDir: env.AI_PROMPTS_DIR,
  };
}

export class AiService {
  private readonly config: AiServiceConfig;

  constructor(config: AiServiceConfig = getDefaultAiConfig()) {
    this.config = config;
  }

  /**
   * Publicly safe configuration summary — never exposes the API key.
   */
  getSafeConfig(): {
    provider: AiProviderName;
    modelName: string;
    hasApiKey: boolean;
    baseUrlConfigured: boolean;
    timeoutMs: number;
  } {
    return {
      provider: this.config.provider,
      modelName: this.config.modelName,
      hasApiKey: Boolean(this.config.apiKey && this.config.apiKey.trim().length > 0),
      baseUrlConfigured: Boolean(this.config.baseUrl),
      timeoutMs: this.config.timeoutMs,
    };
  }

  async prepareOperation(
    promptName: PromptName,
    variables: Record<string, string>,
    promptVersion?: string,
  ): Promise<{ metadata: AiOperationMetadata; renderedPrompt: RenderedPrompt }> {
    const template = await loadPromptTemplate(
      promptName,
      promptVersion,
      this.config.promptsDir,
    );
    const renderedPrompt = renderPromptTemplate(template, variables);

    return {
      metadata: {
        provider: this.config.provider,
        modelName: this.config.modelName,
        promptName: renderedPrompt.promptName,
        promptVersion: renderedPrompt.promptVersion,
      },
      renderedPrompt,
    };
  }

  /**
   * Foundation execution entry point.
   * Loads and renders the versioned prompt and records operation metadata
   * (modelName, promptName, promptVersion) without calling a live LLM yet.
   */
  async executeOperation(request: AiOperationRequest): Promise<AiOperationResult> {
    const { metadata, renderedPrompt } = await this.prepareOperation(
      request.promptName,
      request.variables,
      request.promptVersion,
    );

    const executedAt = new Date().toISOString();

    if (request.recordAudit) {
      await writeAuditLog({
        actorId: request.actorId ?? null,
        action: 'AI_OPERATION_PREPARED',
        entityType: request.entityType ?? 'AiOperation',
        entityId: request.entityId ?? `${metadata.promptName}@${metadata.promptVersion}`,
        metadata: {
          provider: metadata.provider,
          modelName: metadata.modelName,
          promptName: metadata.promptName,
          promptVersion: metadata.promptVersion,
          status: 'STUB_NOT_EXECUTED',
        },
      });
    }

    return {
      status: 'STUB_NOT_EXECUTED',
      metadata,
      renderedPrompt,
      executedAt,
    };
  }
}

export const aiService = new AiService();
