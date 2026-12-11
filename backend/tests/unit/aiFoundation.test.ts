import { AppError } from '../../src/middleware/errorHandler';
import * as auditService from '../../src/services/auditService';
import { AiService } from '../../src/services/ai/aiService';
import {
  listPromptTemplates,
  loadPromptTemplate,
  PROMPT_NAMES,
  renderPromptTemplate,
} from '../../src/services/ai/promptRegistry';

describe('Phase 3 AI foundation', () => {
  it('loads all five versioned prompt templates from outside src/', async () => {
    const templates = await listPromptTemplates();
    const names = templates.map((item) => item.promptName);

    for (const expectedName of PROMPT_NAMES) {
      expect(names).toContain(expectedName);
    }

    for (const template of templates) {
      expect(template.promptVersion).toMatch(/^\d+\.\d+\.\d+$/);
      expect(template.systemPrompt.length).toBeGreaterThan(10);
      expect(template.userPromptTemplate.length).toBeGreaterThan(10);
    }
  });

  it('renders a versioned prompt template with variables and rejects missing variables', async () => {
    const template = await loadPromptTemplate('document-classification', '1.0.0');
    const rendered = renderPromptTemplate(template, {
      filename: 'synthetic-transcript.pdf',
      declaredDocumentType: 'TRANSCRIPT',
      documentText: 'Synthetic University Transcript - GPA 3.8',
    });

    expect(rendered.promptName).toBe('document-classification');
    expect(rendered.promptVersion).toBe('1.0.0');
    expect(rendered.userPrompt).toContain('synthetic-transcript.pdf');
    expect(rendered.userPrompt).toContain('Synthetic University Transcript - GPA 3.8');
    expect(rendered.userPrompt).not.toContain('{{documentText}}');

    expect(() =>
      renderPromptTemplate(template, {
        filename: 'synthetic-transcript.pdf',
      }),
    ).toThrow(AppError);
  });

  it('rejects unknown prompt versions', async () => {
    await expect(
      loadPromptTemplate('reviewer-question-answering', '9.9.9'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('keeps API keys out of safe config summaries', () => {
    const service = new AiService({
      provider: 'stub',
      modelName: 'test-model-v1',
      apiKey: 'super-secret-env-key',
      timeoutMs: 15_000,
    });

    const safe = service.getSafeConfig();
    expect(safe.modelName).toBe('test-model-v1');
    expect(safe.hasApiKey).toBe(true);
    expect(JSON.stringify(safe)).not.toContain('super-secret-env-key');
  });

  it('records modelName, promptName, and promptVersion without calling a live LLM', async () => {
    const auditSpy = jest.spyOn(auditService, 'writeAuditLog').mockResolvedValue(undefined);

    const service = new AiService({
      provider: 'stub',
      modelName: 'stub-admissions-model',
      timeoutMs: 10_000,
    });

    const result = await service.executeOperation({
      promptName: 'verification-report-generation',
      promptVersion: '1.0.0',
      variables: {
        applicationNumber: 'APP-20261211-SYNTH1',
        verificationResultsJson: '{"overallStatus":"NEEDS_REVIEW"}',
        documentSummaries: 'Synthetic transcript and degree certificate.',
      },
      actorId: 'reviewer-1',
      entityType: 'Application',
      entityId: 'app-synthetic-1',
      recordAudit: true,
    });

    expect(result.status).toBe('STUB_NOT_EXECUTED');
    expect(result.metadata).toEqual({
      provider: 'stub',
      modelName: 'stub-admissions-model',
      promptName: 'verification-report-generation',
      promptVersion: '1.0.0',
    });

    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'reviewer-1',
        action: 'AI_OPERATION_PREPARED',
        entityType: 'Application',
        entityId: 'app-synthetic-1',
        metadata: expect.objectContaining({
          modelName: 'stub-admissions-model',
          promptName: 'verification-report-generation',
          promptVersion: '1.0.0',
        }),
      }),
    );

    auditSpy.mockRestore();
  });
});
