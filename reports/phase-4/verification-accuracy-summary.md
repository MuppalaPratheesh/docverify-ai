# Phase 4 verification accuracy evaluation

Generated at: 2026-12-19T06:52:29.906Z

This report contains measured results from the existing DocVerify AI workflow. Verification rules were not changed.

## Pipeline actually executed

- Submission path: application create, document upload, extraction, submit, reviewer open
- Live HTTP verification: `POST /api/reviewer/applications/:id/verify`
- Measured verification persistence: `RagVerificationService.verifyApplication`
- Live retrieval available: no
- Live retrieval error: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.
- Layer B ingested chunks: 4
- Live admin ingest HTTP status: 503
- Live admin ingest error: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.
- Scenarios scored: 17

## Limitations

- Live knowledge-base retrieval was unavailable: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.
- Measured rule execution used Layer B lexical retrieval because live embeddings are required for the default verification service.
- AiService still records stub prompt metadata; check statuses come from the deterministic verification engine.
- Document requests are reviewer-initiated. Automatic request generation is measured and expected to be absent unless the product creates them.
- Verification business rules were not modified for this evaluation.

## Metrics

- Check verification precision: 91.7%
- Check verification recall: 100.0%
- Check verification F1: 95.7%
- Check false acceptance rate: 6.7%
- Check false rejection rate: 0.0%
- Overall precision: 75.0%
- Overall recall: 100.0%
- Overall F1: 85.7%
- Overall false acceptance rate: 7.1%
- Overall false rejection rate: 0.0%
- Check status agreement: 96.2% (25/26)
- Overall status agreement: 94.1% (16/17)
- Manual review classification accuracy: 90.0% (9/10)
- Missing document detection accuracy: 100.0% (2/2)
- Rule execution correctness: 100.0% (17/17)
- Citation evidence rate: 100.0% (51/51)
- Advisory safety rate: 100.0% (17/17)
- Role permission checks: 100.0% (11/11)

Formulas: `scripts/evaluation/VERIFICATION_METRICS.md`.

## Role permission checks

- applicant cannot run reviewer verification: expected 403, actual 403, passed
- applicant cannot list verification rules: expected 403, actual 403, passed
- reviewer cannot list verification rules: expected 403, actual 403, passed
- admin can list verification rules: expected 200, actual 200, passed
- admin can create a verification rule: expected 201, actual 201, passed
- admin can create a reference source: expected 201, actual 201, passed
- applicant cannot persist a reviewer correction: expected 403, actual 403, passed
- applicant cannot record a review decision: expected 403, actual 403, passed
- applicant cannot record a review decision: expected 403, actual 403, passed
- applicant cannot record a review decision: expected 403, actual 403, passed
- applicant cannot record a review decision: expected 403, actual 403, passed

## Failed scenarios

### APP-NONAME

- applicant-identity-consistency: expected NEEDS_REVIEW, actual PASSED
- overall: expected NEEDS_REVIEW, actual PASSED

## Scenario outcomes

| Scenario | Category | Expected overall | Actual overall | HTTP verify | Status after verification | Request | Decision |
|---|---|---|---|---|---|---|---|
| APP-OK-TRANSCRIPT | correct-transcript | PASSED | PASSED | 503 | UNDER_REVIEW | none | APPROVED |
| APP-GPA-LOW | incorrect-transcript | FAILED | FAILED | 503 | UNDER_REVIEW | none | APPROVED |
| APP-NOGRADES | missing-transcript-fields | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
| APP-INCOMPLETE-TRANSCRIPT | missing-transcript-fields | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
| APP-NONAME | missing-transcript-fields | NEEDS_REVIEW | PASSED | 503 | UNDER_REVIEW | created | none |
| APP-INCONSISTENT-MARKS | invalid-grades | PASSED | PASSED | 503 | UNDER_REVIEW | none | APPROVED |
| APP-ID-MISMATCH | incorrect-student-information | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
| APP-EXPIRED-LANG | expired-language-certificate | FAILED | FAILED | 503 | UNDER_REVIEW | created | none |
| APP-LOW-SCORE | invalid-language-score | FAILED | FAILED | 503 | UNDER_REVIEW | created | none |
| APP-BAD-CERT-ID | missing-certificate-identifier | PASSED | PASSED | 503 | UNDER_REVIEW | created | none |
| APP-GPA-BAND | manual-review | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | none | APPROVED |
| APP-NOSCORE | manual-review | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
| APP-POOR-OCR | manual-review | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
| APP-MISSING-LANGUAGE | resubmission | FAILED | FAILED | 503 | UNDER_REVIEW | created | none |
| APP-MISSING-TRANSCRIPT | resubmission | FAILED | FAILED | 503 | UNDER_REVIEW | created | none |
| APP-CORRUPT-TRANSCRIPT | resubmission | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
| APP-SCANNED-TRANSCRIPT | resubmission | NEEDS_REVIEW | NEEDS_REVIEW | 503 | UNDER_REVIEW | created | none |
