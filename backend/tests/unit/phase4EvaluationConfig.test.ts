import fs from 'node:fs';
import path from 'node:path';
import { PROMPT_NAMES, loadPromptTemplate } from '../../src/services/ai/promptRegistry';

type GoldGpa = { value: number; scale: number | null } | null;

type GoldDocument = {
  id: string;
  documentTypeCode: string;
  lines: string[];
  goldFields: {
    applicantName?: string | null;
    dateOfBirth?: string | null;
    degreeTitle?: string | null;
    institutionName?: string | null;
    gpa?: GoldGpa;
    languageTestName?: string | null;
    languageScore?: number | null;
    issueDate?: string | null;
  };
};

type GoldLabels = {
  datasetVersion: string;
  synthetic: boolean;
  policyFile: string;
  documents: GoldDocument[];
  retrievalQueries: Array<{ id: string; query: string; limit: number }>;
  questions: Array<{ id: string; question: string; insufficientEvidence: boolean }>;
};

type Phase4Config = {
  datasetVersion: string;
  goldLabelsPath: string;
  policyPath: string;
  promptVersions: Record<string, string>;
  offlineProviders: {
    AI_PROVIDER: string;
    EMBEDDING_PROVIDER: string;
    OCR_ADAPTER: string;
  };
  supportedDocumentTypes: string[];
  testDatabaseName: string;
};

const backendRoot = path.resolve(__dirname, '../..');

function readJson<T>(relativePath: string): T {
  const absolutePath = path.join(backendRoot, relativePath);
  return JSON.parse(fs.readFileSync(absolutePath, 'utf8')) as T;
}

describe('Phase 4 evaluation configuration', () => {
  const config = readJson<Phase4Config>('evaluation/phase4.config.json');
  const gold = readJson<GoldLabels>('evaluation/gold-labels.v1.json');

  it('keeps evaluation config, gold labels, and the synthetic policy aligned', () => {
    expect(config.datasetVersion).toBe('1.0.0');
    expect(gold.datasetVersion).toBe(config.datasetVersion);
    expect(gold.synthetic).toBe(true);
    expect(config.testDatabaseName).toBe('docverify_test');
    expect(config.offlineProviders).toEqual({
      AI_PROVIDER: 'stub',
      EMBEDDING_PROVIDER: 'stub',
      OCR_ADAPTER: 'disabled',
    });
    expect(fs.existsSync(path.join(backendRoot, config.policyPath))).toBe(true);
    expect(fs.existsSync(path.join(backendRoot, config.goldLabelsPath))).toBe(true);
    expect(gold.policyFile).toBe('backend/data/synthetic-admissions-rules.v1.md');
  });

  it('pins prompt versions used by the evaluation plan', async () => {
    expect(Object.keys(config.promptVersions).sort()).toEqual([...PROMPT_NAMES].sort());

    for (const promptName of PROMPT_NAMES) {
      const version = config.promptVersions[promptName];
      const template = await loadPromptTemplate(promptName, version);
      expect(template.promptVersion).toBe(version);
      expect(template.outputFormat).toBe('json');
    }
  });

  it('includes transcript and language-certificate gold documents with supported types', () => {
    const types = new Set(gold.documents.map((item) => item.documentTypeCode));
    expect(types.has('TRANSCRIPT')).toBe(true);
    expect(types.has('LANGUAGE_CERTIFICATE')).toBe(true);
    expect(types.has('DEGREE_CERTIFICATE')).toBe(true);

    for (const document of gold.documents) {
      expect(config.supportedDocumentTypes).toContain(document.documentTypeCode);
      expect(document.lines.length).toBeGreaterThan(0);
      expect(document.lines.join(' ')).toMatch(/Synthetic|Example/);
    }
  });

  it('stores intended parser gold fields without treating them as measured extraction results', () => {
    for (const document of gold.documents) {
      expect(document.goldFields).toBeDefined();
      expect(Object.keys(document.goldFields).length).toBeGreaterThan(0);
    }

    const transcript = gold.documents.find((item) => item.id === 'TRN-OK-01');
    const language = gold.documents.find((item) => item.id === 'LNG-IELTS-OK');
    expect(transcript?.goldFields.gpa).toEqual({ value: 3.55, scale: 4.0 });
    expect(language?.goldFields.languageTestName).toBe('IELTS');
    expect(language?.goldFields.languageScore).toBe(7.5);
  });

  it('defines retrieval queries and grounded plus insufficient-evidence Q&A labels', () => {
    expect(gold.retrievalQueries.length).toBeGreaterThanOrEqual(4);
    expect(gold.questions.some((item) => item.insufficientEvidence)).toBe(true);
    expect(gold.questions.some((item) => !item.insufficientEvidence)).toBe(true);

    for (const item of gold.questions) {
      expect(item.question.trim().length).toBeGreaterThanOrEqual(5);
    }
  });
});
