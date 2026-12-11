import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';

export const PROMPT_NAMES = [
  'document-classification',
  'applicant-field-extraction',
  'admission-requirement-verification',
  'verification-report-generation',
  'reviewer-question-answering',
] as const;

export type PromptName = (typeof PROMPT_NAMES)[number];

const promptTemplateSchema = z.object({
  promptName: z.enum(PROMPT_NAMES),
  promptVersion: z
    .string()
    .trim()
    .min(1, 'promptVersion is required')
    .regex(/^\d+\.\d+\.\d+$/, 'promptVersion must follow semantic versioning (e.g. 1.0.0)'),
  description: z.string().trim().min(1),
  systemPrompt: z.string().trim().min(1),
  userPromptTemplate: z.string().trim().min(1),
  requiredVariables: z.array(z.string().trim().min(1)),
  outputFormat: z.enum(['json', 'text']).default('json'),
});

export type PromptTemplate = z.infer<typeof promptTemplateSchema>;

export type RenderedPrompt = {
  promptName: PromptName;
  promptVersion: string;
  systemPrompt: string;
  userPrompt: string;
  outputFormat: PromptTemplate['outputFormat'];
};

export function resolvePromptsDir(customDir?: string): string {
  const dir = customDir ?? env.AI_PROMPTS_DIR;
  return path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
}

export async function listPromptTemplates(customDir?: string): Promise<PromptTemplate[]> {
  const dir = resolvePromptsDir(customDir);
  let entries: string[];

  try {
    entries = await fs.readdir(dir);
  } catch {
    throw new AppError(`Prompt templates directory not found: ${dir}`, 500);
  }

  const jsonFiles = entries.filter((file) => file.endsWith('.json')).sort();
  const templates: PromptTemplate[] = [];

  for (const file of jsonFiles) {
    const raw = await fs.readFile(path.join(dir, file), 'utf8');
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      throw new AppError(`Invalid JSON in prompt template file: ${file}`, 500);
    }

    const parsed = promptTemplateSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new AppError(`Invalid prompt template schema in ${file}`, 500);
    }

    templates.push(parsed.data);
  }

  return templates;
}

export async function loadPromptTemplate(
  promptName: PromptName,
  promptVersion?: string,
  customDir?: string,
): Promise<PromptTemplate> {
  const templates = await listPromptTemplates(customDir);
  const matching = templates.filter((item) => item.promptName === promptName);

  if (matching.length === 0) {
    throw new AppError(`Prompt template "${promptName}" was not found`, 404);
  }

  if (promptVersion) {
    const exact = matching.find((item) => item.promptVersion === promptVersion);
    if (!exact) {
      throw new AppError(
        `Prompt template "${promptName}" version "${promptVersion}" was not found`,
        404,
      );
    }
    return exact;
  }

  // Default to the highest semantic version available for the prompt name.
  return [...matching].sort((a, b) =>
    b.promptVersion.localeCompare(a.promptVersion, undefined, { numeric: true }),
  )[0];
}

export function renderPromptTemplate(
  template: PromptTemplate,
  variables: Record<string, string>,
): RenderedPrompt {
  const missing = template.requiredVariables.filter(
    (key) => variables[key] === undefined || variables[key] === null,
  );

  if (missing.length > 0) {
    throw new AppError(
      `Missing required prompt variables for "${template.promptName}": ${missing.join(', ')}`,
      400,
    );
  }

  let userPrompt = template.userPromptTemplate;
  for (const [key, value] of Object.entries(variables)) {
    userPrompt = userPrompt.replaceAll(`{{${key}}}`, value);
  }

  return {
    promptName: template.promptName,
    promptVersion: template.promptVersion,
    systemPrompt: template.systemPrompt,
    userPrompt,
    outputFormat: template.outputFormat,
  };
}
