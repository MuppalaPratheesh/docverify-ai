#!/usr/bin/env node
/**
 * Validates the Phase 4 synthetic dataset structure, labels, splits, and file hashes.
 * Does not compute or report model accuracy.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');
const datasetRoot = path.join(backendRoot, 'tests/fixtures/phase-4');

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function detectMime(buffer) {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('utf8') === '%PDF-') {
    return 'application/pdf';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  return null;
}

function fail(message) {
  throw new Error(message);
}

async function main() {
  const labelsPath = path.join(datasetRoot, 'ground-truth/labels.json');
  const splitsPath = path.join(datasetRoot, 'ground-truth/splits.json');
  if (!fs.existsSync(labelsPath) || !fs.existsSync(splitsPath)) {
    fail('Missing ground-truth labels or splits. Run generatePhase4Dataset.mjs first.');
  }

  const labels = JSON.parse(fs.readFileSync(labelsPath, 'utf8'));
  const splits = JSON.parse(fs.readFileSync(splitsPath, 'utf8'));

  if (labels.seed !== 20261219) fail(`Unexpected seed ${labels.seed}`);
  if (!labels.synthetic) fail('Dataset must be marked synthetic');

  const requiredScenarios = [
    'valid-transcript',
    'invalid-or-incomplete-transcript',
    'missing-student-name',
    'incorrect-registration-number',
    'missing-institution-details',
    'invalid-dates',
    'missing-grades',
    'inconsistent-marks-and-grades',
    'duplicate-document',
    'poor-quality-scanned-document',
    'rotated-document',
    'partially-unreadable-document',
    'valid-language-certificate',
    'expired-language-certificate',
    'missing-test-scores',
    'missing-proficiency-levels',
    'invalid-certificate-identifiers',
    'inconsistent-candidate-information',
  ];
  const presentScenarios = new Set(labels.samples.map((item) => item.scenario));
  for (const scenario of requiredScenarios) {
    if (!presentScenarios.has(scenario)) fail(`Missing required scenario: ${scenario}`);
  }

  const ids = labels.samples.map((item) => item.id);
  if (new Set(ids).size !== ids.length) fail('Duplicate sample IDs');

  const referenceIds = new Set(splits.reference);
  const evaluationIds = new Set(splits.evaluation);
  for (const id of referenceIds) {
    if (evaluationIds.has(id)) fail(`Split leakage: ${id} is in both reference and evaluation`);
  }

  const referenceNames = new Set(splits.referenceIdentities);
  const evaluationNames = new Set(splits.evaluationIdentities);
  for (const name of referenceNames) {
    if (evaluationNames.has(name)) fail(`Identity leakage: ${name}`);
  }

  let digitalPdfParsed = 0;
  let digitalPdfFailedAsExpected = 0;
  const hashes = new Map();

  for (const sample of labels.samples) {
    const absolute = path.join(datasetRoot, sample.relativePath);
    if (!fs.existsSync(absolute)) fail(`Missing file ${sample.relativePath}`);
    const buffer = fs.readFileSync(absolute);
    const digest = sha256(buffer);
    if (digest !== sample.sha256) fail(`Hash mismatch for ${sample.id}`);
    if (buffer.length !== sample.bytes) fail(`Byte-size mismatch for ${sample.id}`);

    if (!sample.expectedClassification) fail(`${sample.id} missing expectedClassification`);
    if (!sample.expectedExtraction) fail(`${sample.id} missing expectedExtraction`);
    if (!sample.expectedValidation) fail(`${sample.id} missing expectedValidation`);
    if (!sample.visibleFields) fail(`${sample.id} missing visibleFields`);

    const detected = detectMime(buffer);
    if (sample.expectedValidation.uploadAccepted) {
      if (detected !== sample.mimeType) {
        fail(`${sample.id} signature ${detected} does not match declared ${sample.mimeType}`);
      }
    }

    if (sample.split === 'reference') {
      const text = `${sample.sourceLines.join('\n')} ${JSON.stringify(sample.visibleFields)}`;
      for (const evalName of evaluationNames) {
        if (text.includes(evalName)) fail(`Reference sample ${sample.id} contains evaluation identity ${evalName}`);
      }
    }
    if (sample.split === 'evaluation') {
      const text = `${sample.sourceLines.join('\n')} ${JSON.stringify(sample.visibleFields)}`;
      for (const refName of referenceNames) {
        if (text.includes(refName)) fail(`Evaluation sample ${sample.id} contains reference identity ${refName}`);
      }
    }

    if (sample.mimeType === 'application/pdf' && sample.expectedExtraction.status === 'COMPLETED') {
      const parsed = await pdfParse(new Uint8Array(buffer));
      const text = String(parsed.text ?? '');
      if (text.replace(/\s+/g, '').length < 20) {
        fail(`${sample.id} digital PDF did not yield extractable text`);
      }
      digitalPdfParsed += 1;
    }

    if (
      sample.mimeType === 'application/pdf' &&
      sample.expectedExtraction.status === 'FAILED' &&
      sample.scenario !== 'scanned-pdf-without-embedded-text' &&
      sample.category === 'invalid-document'
    ) {
      digitalPdfFailedAsExpected += 1;
    }

    const hashList = hashes.get(digest) ?? [];
    hashList.push(sample.id);
    hashes.set(digest, hashList);
  }

  const duplicateGroups = [...hashes.values()].filter((group) => group.length > 1);
  const labelledDuplicates = labels.samples.filter((item) => item.scenario === 'duplicate-document');
  if (labelledDuplicates.length >= 2) {
    const uniqueHashes = new Set(labelledDuplicates.map((item) => item.sha256));
    if (uniqueHashes.size !== 1) fail('Duplicate transcript fixtures are not byte-identical');
  }

  const stats = {
    datasetVersion: labels.datasetVersion,
    seed: labels.seed,
    totalSamples: labels.samples.length,
    bySplit: {
      reference: labels.samples.filter((item) => item.split === 'reference').length,
      evaluation: labels.samples.filter((item) => item.split === 'evaluation').length,
    },
    byCategory: labels.samples.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + 1;
      return acc;
    }, {}),
    byScenario: labels.samples.reduce((acc, item) => {
      acc[item.scenario] = (acc[item.scenario] ?? 0) + 1;
      return acc;
    }, {}),
    byMimeType: labels.samples.reduce((acc, item) => {
      acc[item.mimeType] = (acc[item.mimeType] ?? 0) + 1;
      return acc;
    }, {}),
    digitalPdfsWithExtractableText: digitalPdfParsed,
    invalidDocumentsChecked: digitalPdfFailedAsExpected,
    duplicateHashGroups: duplicateGroups,
    requiredScenariosPresent: requiredScenarios.length,
  };

  console.log(JSON.stringify(stats, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
