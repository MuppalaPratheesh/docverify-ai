import fs from 'node:fs/promises';
import path from 'node:path';
import { UserRole } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { knowledgeBaseService } from './knowledgeBaseService';

const BASELINE_TITLE = 'DocVerify Verification Baseline';
const BASELINE_VERSION = '1.0.0';

function policyCandidates(): string[] {
  return [
    path.resolve(process.cwd(), 'data/synthetic-admissions-rules.v1.md'),
    path.resolve(process.cwd(), '../backend/data/synthetic-admissions-rules.v1.md'),
  ];
}

async function readPolicyText(): Promise<string | null> {
  for (const candidate of policyCandidates()) {
    try {
      return await fs.readFile(candidate, 'utf8');
    } catch {
      // Try the next known location.
    }
  }
  return null;
}

async function waitForVectorStore(): Promise<void> {
  if (!env.QDRANT_URL) {
    throw new Error('QDRANT_URL is not configured');
  }

  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      const response = await fetch(`${env.QDRANT_URL.replace(/\/+$/, '')}/collections`, {
        signal: AbortSignal.timeout(3000),
      });
      if (response.ok) {
        return;
      }
    } catch {
      // Qdrant may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error('Qdrant did not become ready for knowledge-base bootstrap');
}

export async function bootstrapLocalKnowledgeBase(): Promise<void> {
  if (env.EMBEDDING_PROVIDER !== 'local' || env.NODE_ENV === 'test') {
    return;
  }

  const policyText = await readPolicyText();
  if (!policyText) {
    console.warn('Synthetic admissions policy file was not found; skipped knowledge-base bootstrap.');
    return;
  }

  await waitForVectorStore();

  const admin = await prisma.user.findFirst({
    where: { role: UserRole.ADMIN },
    orderBy: { createdAt: 'asc' },
  });

  if (!admin) {
    console.warn('No administrator account exists; skipped knowledge-base bootstrap.');
    return;
  }

  const source = await prisma.referenceSource.upsert({
    where: {
      title_version: {
        title: BASELINE_TITLE,
        version: BASELINE_VERSION,
      },
    },
    update: {},
    create: {
      title: BASELINE_TITLE,
      version: BASELINE_VERSION,
      effectiveDate: new Date('2026-01-01T00:00:00.000Z'),
      sourceDescription: 'Synthetic baseline reference for local development and testing.',
    },
  });

  await knowledgeBaseService.ingestReferenceDocument(
    {
      id: admin.id,
      email: admin.email,
      role: admin.role,
      name: admin.name,
      createdAt: admin.createdAt,
      updatedAt: admin.updatedAt,
    },
    {
      referenceSourceId: source.id,
      inlineText: policyText,
    },
  );

  console.log('Local knowledge base ingested the synthetic admissions policy.');
}
