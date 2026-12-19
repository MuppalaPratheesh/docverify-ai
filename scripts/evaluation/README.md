# Phase 4 extraction, classification, verification, and RAG Q&A evaluation

This folder contains the reusable Member 1 evaluation runners for academic transcripts, language certificates, the verification decision workflow, and US-10 reviewer Q&A.

## What is executed

The runner calls the existing services:

1. `DocumentExtractionService.extractFromFile` with `LocalTesseractCliOcrAdapter`
2. `parseDocumentFields` on extracted text
3. `AiService.executeOperation` for `document-classification@1.0.0`

It does not invent predictions. Classification currently returns `STUB_NOT_EXECUTED`, so classification accuracy is reported as n/a rather than a fabricated percentage.

Metric formulas and assumptions: [`METRICS.md`](METRICS.md).

## Commands

```bash
# metric unit tests
npm run test:evaluation

# extraction evaluation against the held-out evaluation split
cd backend && OCR_ADAPTER=tesseract-local npx tsx ../scripts/evaluation/runExtractionClassificationEval.ts

# verification accuracy evaluation for US-05 through US-08
cd backend && OCR_ADAPTER=tesseract-local npx tsx ../scripts/evaluation/runVerificationAccuracyEval.ts

# RAG Q&A evaluation for US-10
cd backend && OCR_ADAPTER=tesseract-local npx tsx ../scripts/evaluation/runRagQaEval.ts
```

Outputs:

- `reports/phase-4/extraction-classification-results.json`
- `reports/phase-4/extraction-classification-results.csv`
- `reports/phase-4/extraction-classification-summary.md`
- `reports/phase-4/transcripts-extraction-results.json`
- `reports/phase-4/language-certificates-extraction-results.json`
- `reports/phase-4/extraction-failures.json`
- `reports/phase-4/evaluation-metrics-and-assumptions.md`
- `reports/phase-4/verification-accuracy-results.json`
- `reports/phase-4/verification-accuracy-results.csv`
- `reports/phase-4/verification-accuracy-summary.md`
- `reports/phase-4/verification-metrics-and-assumptions.md`
- `reports/phase-4/rag-evaluation/`

## Assumptions

- Only the evaluation split is scored. Reference samples are excluded to reduce leakage.
- Classification is prompted with `declaredDocumentType=UNSPECIFIED` so the gold class is not given to the model.
- Gold expiry dates are null unless a fixture prints an expiry date.
- Fields the current parser does not extract are still scored. A null prediction against a present gold value is a false negative.
- If an external AI provider is unavailable or the service stubs the call, the limitation is recorded in the report.
