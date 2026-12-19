# Testing — DocVerify AI

This document records the automated test approach and the measured results from the Member 1 Phase 4 suite. Figures come from the committed Jest / Node test runners. They are not estimates. Failed cases are reported as failed.

## 1. Goals

- Keep the existing Jest + Supertest backend suite and GitHub Actions pipeline.
- Exercise real Express routes, Prisma persistence, and Phase 3 services for US-01 through US-10.
- Use the isolated PostgreSQL database `docverify_test`, never `docverify_db`.
- Cover unit, API, database, E2E, negative/boundary, and regression cases.
- Keep default CI offline: `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled`.
- Fail CI when lint, typecheck, tests, migrations, or Docker builds fail.
- Do not treat skipped tests as passed. This suite currently contains no skipped Jest cases.

## 2. Tooling

| Tool | Use |
|---|---|
| Jest | Backend unit, API, database, and E2E runner |
| Supertest | HTTP assertions against `createApp()` |
| PostgreSQL | Isolated test persistence |
| Prisma | Migrate + seed in Jest global setup |
| Node `tsx --test` | Phase 4 evaluation metric tests |

Configuration: `backend/jest.config.cjs`  
Synthetic credentials: `backend/.env.test`

Local host mapping uses Docker Postgres on port 5433. GitHub Actions uses port 5432 and creates `docverify_test` as `POSTGRES_DB`. The local application user cannot create databases, so `docverify_test` must already exist before `npm test`.

## 3. Layout

```text
backend/tests/
├── setup/                 loadTestEnv, seed identity isolation, migrate + seed
├── helpers/               fixtures, synthetic files, isolated resets, offline RAG
├── unit/                  auth, files, extraction, field parser, RAG, Q&A, regression
├── integration/           US-01–US-10 HTTP coverage, including Phase 4 API cases
├── database/              unique constraints and persisted AI records
├── e2e/                   academic application workflow over the API
└── health.test.ts
```

Frontend CI remains lint, typecheck, and production build. There is no Playwright/Cypress runner. Phase 4 E2E is an API workflow that covers registration through decision and audit.

## 4. Commands

From the repository root:

```bash
npm test
npm run test:unit
npm run test:integration
npm run test:database
npm run test:e2e
npm run test:evaluation
npm run lint
npm run typecheck
```

From `backend/`:

```bash
npm run test:unit
npm run test:integration
npm run test:database
npm run test:e2e
npm run test:evaluation
npm test
```

If a development `DATABASE_URL` is already exported, either unset it or point it at `docverify_test`. Jest refuses any other database name.

## 5. Isolation and external services

- Transactional rows are reset before each Jest case. Seed admin/reviewer/applicant users and the three baseline document types remain.
- PrismaClient loads `backend/.env`. Jest then restores the `.env.test` seed identities so development accounts cannot leak into `docverify_test`.
- Default CI never calls live embeddings, live LLM APIs, or Tesseract.
- Live HTTP verification, ingest, retrieve, and Q&A assert `503` while embeddings remain stubbed.
- Persisted verification and Q&A evidence is produced with the existing `RagVerificationService` and `ReviewerQaService` plus isolated offline embeddings. Those services are not replaced by a second RAG stack.
- Synthetic PDF/JPEG/PNG files only. No real applicant documents.

## 6. Measured results — 19 December 2026

Local run against `docverify_test` on isolated Compose Postgres. No tests were skipped.

| Command | Exit | Suites | Cases | Passed | Failed |
|---|---|---|---|---|---|
| `npm test` | 1 | 27 | 136 | 132 | 4 |
| `npm run test:unit` | 1 | 18 | 95 | 93 | 2 |
| `npm run test:integration` | 0 | 7 | 37 | 37 | 0 |
| `npm run test:database` | 1 | 1 | 3 | 2 | 1 |
| `npm run test:e2e` | 1 | 1 | 1 | 0 | 1 |
| `npm run test:evaluation` | 0 | 4 | 15 | 15 | 0 |

Additional quality gates measured on the same tree:

| Gate | Result |
|---|---|
| `npm run lint` | passed |
| `npm run typecheck` | passed |

GitHub Actions `.github/workflows/ci.yml` now runs unit, integration, database, E2E, and evaluation tests after the existing backend quality job. A failing Jest case fails that job and the CI success gate. This documentation does not claim a green CI run while the four product-contract assertions below remain failing.

### Failed cases

These assertions were left in place. Product behaviour was not changed to force a green suite.

1. **US-04 labelled applicant name.** `parseDocumentFields` on labelled transcript text returned `Jordan Synthetic\nDate of Birth` instead of `Jordan Synthetic`. The same overflow happened for language-certificate `Candidate Name`, which continued into `Overall Band Score`. Missing-field cases still passed: unlabelled text returned null rather than invented values.

2. **US-10 unsupported Q&A.** The question `What is the campus housing lottery deadline?` is outside the synthetic admissions policy. The existing grounded Q&A path set `insufficientEvidence` to `false` and answered:

   ```text
   Based on DocVerify Verification Baseline (v1.0.0, Section: Academic Transcript Requirements, chars 826-1290): ## Academic Transcript Requirements
   ```

   The stored log also recorded `insufficientEvidence=false`. The contract assertion still requires an insufficient-evidence refusal and `Cannot determine the answer`.

The E2E academic workflow still executed registration, upload, extraction, submit, reviewer open, advisory verification persistence, correction, missing-document request, replacement upload, grounded completeness Q&A, override decision, and audit retrieval before that last refusal assertion failed.

## 7. Coverage map US-01 to US-10

| Story | Automated coverage | Measured status |
|---|---|---|
| US-01 Registration, validation, duplicate email, authz | Unit validation/passwords; `auth.integration`; unique email database constraint; role injection rejected | Passed |
| US-02 Transcript/language uploads, invalid types, size, upload failure | JPEG/PNG/PDF acceptance; fake text, missing file, oversized file, post-submit upload rejected | Passed |
| US-03 Status retrieval and transitions | Applicant status after draft/submit/review/request; cross-applicant denial | Passed |
| US-04 Extraction, classification, missing fields, extraction failure | Digital extraction GET/POST; corrupt PDF `FAILED`; stub classification metadata; dedicated field-parser suite | Partial: exact labelled name assertions failed |
| US-05 Verification reports, evidence, manual review | Stub HTTP `503`; offline report persistence; advisory flags; GET stored report; no auto decision | Passed |
| US-06 Corrections, decision updates, persistence | HTTP correction history; original AI value retained; override without reason `400`; E2E override decision | Passed |
| US-07 Missing document requests and status tracking | `OPEN` then `RESOLVED` after replacement; applicant request list; foreign applicant `403` | Passed |
| US-08 Rule management, execution, reference validation | Admin rule/source CRUD over HTTP; invalid payloads; stub ingest/retrieve `503`; empty retrieve `400`; offline rule execution in database tests | Passed |
| US-09 Role permissions, audit events, AI records | Reviewer denied admin APIs; extraction/correction/verify/Q&A audit rows; report and Q&A prompt/model metadata | Passed |
| US-10 Academic application Q&A | Applicant `403`; short question `400`; stub retrieval `503`; grounded completeness answer persisted | Partial: unsupported housing-lottery refusal failed |

Negative and boundary cases include short names, weak passwords, unknown login, oversized files, invalid MIME, post-submit uploads, unauthorized status/request access, correction reason length, override without justification, short Q&A questions, and empty retrieval queries.

Regression guards keep client-supplied roles rejected, upload windows limited to `DRAFT`/`NEEDS_INFORMATION`, and Q&A minimum length at 3 characters.

## 8. What this suite still does not cover

- Browser UI automation. Frontend behaviour is gated by lint, typecheck, and production build.
- Live embedding, live Qdrant, or live Tesseract scoring in default CI.
- Load or penetration testing beyond ownership and role denial.

## 9. Continuous Integration

Workflow: `.github/workflows/ci.yml`

Backend test job:

1. Unit tests
2. Integration tests
3. Database integration tests
4. End-to-end academic workflow tests
5. Phase 4 evaluation metric tests

The job uses synthetic CI seed passwords and stub/disabled providers. Lint and typecheck remain separate required jobs.

## 10. Writing new tests

1. Prefer helpers in `backend/tests/helpers/`.
2. Assert both success and failure paths.
3. Keep data synthetic and isolated to `docverify_test`.
4. Keep tests deterministic (`--runInBand`, unique emails, DB reset).
5. Do not weaken assertions or mark skipped tests as passed to force a green build.
