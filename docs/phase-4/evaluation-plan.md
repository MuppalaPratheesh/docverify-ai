# Phase 4 Evaluation Plan — DocVerify AI (Member 1)

**Course:** MIT 5.2 – Senior IT Project  
**Semester:** Winter 2026/27  
**Scope owner:** Member 1 — university admissions document verification  
**Repository:** https://github.com/MuppalaPratheesh/docverify-ai

This plan establishes how Member 1 user stories US-01 through US-10 will be evaluated. It describes the implemented system as it exists in this repository. It does **not** report measured accuracy, precision, recall, or other quality percentages. Those figures may be recorded only after a documented evaluation run.

Related Phase 4 documents:

- [`evaluation-metrics.md`](evaluation-metrics.md) — metric definitions and formulas
- [`test-strategy.md`](test-strategy.md) — unit, integration, API, and end-to-end requirements plus the coverage matrix
- [`dataset-design.md`](dataset-design.md) — transcript, language-certificate, and supporting dataset requirements
- [`evaluation-report.md`](evaluation-report.md) — measured Member 1 evaluation results and outstanding tasks

Reproducible configuration lives in `backend/evaluation/phase4.config.json`. The gold-label manifest is `backend/evaluation/gold-labels.v1.json`.

---

## 1. Evaluation objectives

1. Confirm that every Member 1 user story can be exercised against the running application with synthetic data.
2. Define measurable functional metrics for platform behaviour (authentication, uploads, status, review, administration, audit).
3. Define measurable AI-quality metrics for extraction, retrieval, verification, citations, insufficient-evidence handling, and grounded Q&A.
4. Specify the datasets required to evaluate transcripts, language certificates, and the supporting degree certificates used by the current verification checks.
5. Define unit, integration, API, and end-to-end test requirements mapped to US-01 through US-10.
6. Define a prompt evaluation and optimisation method that uses the five versioned templates in `backend/prompts/`.
7. Make evaluation procedures repeatable: same seed users, same synthetic policy, same prompt versions, same provider mode, same gold labels.
8. Record existing Jest coverage and remaining gaps without inventing results.

---

## 2. Scope

### 2.1 In scope (Member 1)

| ID | User story | Implemented surfaces used for evaluation |
|---|---|---|
| US-01 | Student registration | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`; frontend `/register` and `/login` |
| US-02 | Academic document submission | Application create/submit and multipart upload of PDF/JPEG/PNG for `DEGREE_CERTIFICATE`, `TRANSCRIPT`, `LANGUAGE_CERTIFICATE` |
| US-03 | Application status tracking | Applicant list/detail status (`DRAFT` → `SUBMITTED` → `UNDER_REVIEW` / `NEEDS_INFORMATION` / `COMPLETED`) |
| US-04 | Academic document extraction and classification | `POST /api/documents/:id/extract`, `GET /api/documents/:id/extraction`; declared `documentTypeId` at upload; deterministic `parseDocumentFields` |
| US-05 | Verification reports and manual review | `POST /api/reviewer/applications/:id/verify`, `GET /api/reviewer/applications/:id/verification`; reviewer detail UI |
| US-06 | Corrections and verification decisions | Reviewer corrections, override metadata on decisions, final human decision |
| US-07 | Document requests | `POST /api/reviewer/applications/:id/requests`, applicant replacement upload |
| US-08 | Verification rules and reference management | Admin CRUD for verification rules and reference sources; `POST /api/admin/reference-sources/:id/ingest`; `POST /api/admin/knowledge-base/retrieve` |
| US-09 | Roles, audit trails and AI records | RBAC middleware; `AuditLog`; `DocumentExtraction`; `VerificationReport`; `ReviewerCorrection`; `ReviewerQuestionLog` |
| US-10 | Academic application Q&A | `POST/GET /api/reviewer/applications/:id/questions`; reviewer Q&A panel |

### 2.2 Implemented architecture used by this evaluation

The evaluation treats the following as the system under test. Phase 4 does not redesign these components.

| Layer | Actual implementation |
|---|---|
| Frontend | React 19, Vite, TypeScript, React Router; reviewer verification and Q&A panels on `/reviewer/applications/:id` |
| Backend | Express 5, TypeScript, Zod validators, Prisma 6 |
| Database | PostgreSQL 16; models include `DocumentExtraction`, `KnowledgeChunk`, `VerificationReport`, `ReviewerCorrection`, `ReviewerQuestionLog` |
| Vector store | Qdrant via REST (`QDRANT_URL`, `QDRANT_COLLECTION`); unit tests use `InMemoryVectorStore` |
| Embeddings | `EMBEDDING_PROVIDER=stub` (throws 503) or `openai-compatible` |
| AI service | Loads and renders versioned prompts; `executeOperation()` currently returns `STUB_NOT_EXECUTED` and does not call a live LLM |
| Extraction | Digital PDF text via `pdf-parse`; JPEG/PNG OCR via local Tesseract CLI adapter; scanned-PDF OCR currently fails until pages are rasterised |
| Field extraction | Regex/heuristic parser in `backend/src/services/verification/fieldParser.ts` |
| Verification | Deterministic checks over parsed fields plus retrieved knowledge chunks; advisory only (`authenticityClaimed: false`, `autoDecisionApplied: false`) |
| Q&A | Deterministic grounded synthesis over extracted application text, latest checks, and retrieved chunks |
| Tests | Jest + Supertest in `backend/tests/`; no frontend unit or browser E2E suite |
| CI | `.github/workflows/ci.yml` — lint, typecheck, unit tests, integration tests, Prisma migrate, Docker builds; `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled` |

### 2.3 Out of scope / exclusions

- Member 2 supplier-onboarding workflows, datasets, prompts, and reports.
- Real applicant documents, real university policies, or production credentials.
- Claiming document authenticity or automating admission decisions.
- Load, soak, and penetration testing beyond existing ownership and role-denial cases.
- Replacing PostgreSQL, Prisma, Express, React, Qdrant, Jest, or GitHub Actions.
- Treating stub LLM execution or stub embeddings as live model quality.
- Publishing invented accuracy, F1, or groundedness percentages.

---

## 3. Evaluation methodology

Evaluation is layered so that functional correctness is measured independently of live-model quality.

### 3.1 Layer A — Functional platform evaluation (US-01, US-02, US-03, US-06, US-07, US-08, US-09)

**Method:** Execute the existing Jest unit and integration suites, then complete the manual UI checklist in [`test-strategy.md`](test-strategy.md).

**Pass rule:** HTTP status, persistence, role denial, ownership, and status transitions match the acceptance criteria. No live AI keys are required.

### 3.2 Layer B — Offline AI pipeline evaluation (US-04, US-05, US-08, US-10)

**Method:** Use synthetic digital PDFs, the synthetic policy `backend/data/synthetic-admissions-rules.v1.md`, `FakeEmbeddingProvider` / `InMemoryVectorStore` in unit tests, and gold labels in `backend/evaluation/gold-labels.v1.json`.

This layer measures:

- extraction success and honest failure (`COMPLETED`, `LOW_CONFIDENCE`, `FAILED`);
- deterministic field parsing against labelled transcript and language-certificate text;
- RAG ingestion metadata and retrieval ranking with the test embedder;
- verification check statuses, citation presence, and non-mutation of `Application.status`;
- Q&A grounding, citation presence, and insufficient-evidence refusal.

**Pass rule:** Behaviour matches gold labels and the formulas in [`evaluation-metrics.md`](evaluation-metrics.md). Results must be copied from an actual run log.

### 3.3 Layer C — Live retrieval evaluation (US-08, US-05, US-10)

**Method:** Start PostgreSQL and Qdrant, set `EMBEDDING_PROVIDER=openai-compatible` with keys from the environment only, ingest the synthetic policy as `ADMIN`, then retrieve and verify.

**Pass rule:** Ingestion writes `KnowledgeChunk` rows, Qdrant stores matching point IDs, retrieval returns source title/version/location metadata, and reviewer verification/Q&A can cite those chunks.

This layer is optional for CI because default CI uses stub embeddings. When it is run, the operator records provider, model, collection name, and timestamp. Scores from Layer B fake embeddings must not be reported as live semantic retrieval quality.

### 3.4 Layer D — Prompt evaluation (all AI stories)

**Method:** Follow the prompt methodology in section 6. Current runtime verification and Q&A call `AiService.prepareOperation()` to record `modelName`, `promptName`, and `promptVersion`. They do not execute the rendered prompt against a live model.

Prompt evaluation in Phase 4 therefore covers:

1. template load, semver, required variables, and JSON output contract;
2. metadata recorded on verification reports and Q&A logs;
3. a documented procedure for a later live-model run, if a provider is enabled without changing Phase 1–3 product behaviour.

### 3.5 Evidence rules

- Use only synthetic fixtures.
- Keep `backend/.env` and API keys out of git.
- Store evaluation outputs under a local, gitignored path such as `backend/evaluation/runs/` if an operator chooses to keep them.
- Report a metric only with: dataset version, prompt versions, provider mode, command, date, and the raw numerator/denominator.

---

## 4. Dataset requirements (summary)

Full design: [`dataset-design.md`](dataset-design.md).

Minimum artefacts required before AI-quality metrics can be computed:

| Artefact | Purpose |
|---|---|
| Synthetic admissions policy | Retrieval and rule grounding (`backend/data/synthetic-admissions-rules.v1.md`) |
| Transcript set | GPA, identity, completeness, and academic-requirement checks |
| Language-certificate set | IELTS / TOEFL / Cambridge score and 24-month validity checks |
| Degree-certificate set | Required-document completeness and identity consistency |
| Failure fixtures | Corrupt, empty, MIME-mismatch, unsupported-type, and low-confidence OCR cases |
| Q&A gold questions | Grounded answers and insufficient-evidence refusals |
| Retrieval queries | Policy section hit checks for language and academic rules |

All labels are expected values for later scoring. They are not measured system outputs.

---

## 5. Prompt evaluation and optimisation methodology

### 5.1 Templates under evaluation

| Prompt name | Version | File | Runtime use today |
|---|---|---|---|
| `document-classification` | `1.0.0` | `backend/prompts/document-classification.v1.json` | Loaded and schema-validated; classification in the product currently uses the applicant-declared document type |
| `applicant-field-extraction` | `1.0.0` | `backend/prompts/applicant-field-extraction.v1.json` | Loaded and schema-validated; runtime field values currently come from `parseDocumentFields` |
| `admission-requirement-verification` | `1.0.0` | `backend/prompts/admission-requirement-verification.v1.json` | Rendered by verification to record prompt metadata |
| `verification-report-generation` | `1.0.0` | `backend/prompts/verification-report-generation.v1.json` | Loaded and schema-validated for report-generation contract |
| `reviewer-question-answering` | `1.0.0` | `backend/prompts/reviewer-question-answering.v1.json` | Rendered by Q&A to record prompt metadata |

### 5.2 Static prompt checks (run now)

1. Load every `backend/prompts/*.v1.json` through `listPromptTemplates()`.
2. Reject malformed JSON, missing required keys, non-semver `promptVersion`, and unknown prompt names.
3. Render each template with its `requiredVariables` and confirm missing variables return HTTP 400.
4. Confirm `getSafeConfig()` never returns `AI_API_KEY`.
5. Confirm verification and Q&A persist `promptName` + `promptVersion`.

These checks already exist in `backend/tests/unit/aiFoundation.test.ts` and `backend/tests/unit/structuredJsonValidation.test.ts`.

### 5.3 Output-contract checks

Each template declares `outputFormat: json`. Evaluation compares any future model output with the keys named in the template:

- classification: `predictedDocumentType`, `confidence`, `rationale`
- field extraction: `applicantName`, `institutionName`, `documentDate`, `degreeTitle`, `gpaOrGrade`, `languageTestName`, `languageScore`, `additionalFields`
- requirement verification: `overallStatus`, `checks[]`
- report generation: `executiveSummary`, `findings[]`, `missingItems[]`, `recommendedReviewerActions[]`
- Q&A: `answer`, `grounded`, `citations[]`, `limitations`

Invalid JSON, missing keys, or fabricated fields when the source text has no value are scored as contract failures.

### 5.4 Live-model procedure (only when a provider is actually enabled)

`AI_PROVIDER=openai-compatible` is accepted by configuration, but `AiService.executeOperation()` currently records `STUB_NOT_EXECUTED` and does not send the prompt to a model. A live prompt-quality run is therefore **not available** until execution is implemented. When that run becomes possible:

1. Freeze prompt version `1.0.0` as the baseline.
2. Run the gold document and Q&A sets with temperature and model name recorded.
3. Score JSON validity, field exact match, citation presence, and insufficient-evidence behaviour.
4. Change **one** prompt variable at a time (instruction wording, required keys, or refusal rule).
5. Bump `promptVersion` (semver) for any accepted change; keep the previous file for comparison.
6. Re-run the same gold set. Accept a new version only if contract-failure rate does not increase and groundedness / refusal metrics do not regress.
7. Never optimise prompts against real applicant documents.

### 5.5 Optimisation constraints

- Prompts remain outside `src/` in `backend/prompts/`.
- API keys remain environment-only.
- Advisory behaviour remains: no auto-approval, no auto-rejection, no authenticity claim.
- Optimisation must not weaken insufficient-evidence refusal.

---

## 6. Reproducible evaluation procedure

### 6.1 Preconditions

```bash
# Node 20+, Docker Compose, optional local tesseract for Layer C OCR
cp .env.example .env
cp backend/.env.example backend/.env
# Set JWT_SECRET and synthetic SEED_* passwords. Do not commit .env files.
```

Default offline evaluation uses:

```text
AI_PROVIDER=stub
EMBEDDING_PROVIDER=stub
OCR_ADAPTER=disabled
```

These values are already set in CI and in `backend/.env.test` for Phase 4 reproducibility.

### 6.2 Functional and offline AI procedure

```bash
docker compose up -d postgres
cd backend
npx prisma migrate deploy
npx prisma db seed
npm run test:unit
npm run test:integration
npm test
npm run lint && npm run typecheck && npm run build

cd ../frontend
npm run lint && npm run typecheck && npm run build
```

Phase 4 dataset/config checks are included in `npm run test:unit` through `backend/tests/unit/phase4EvaluationConfig.test.ts`.

### 6.3 Live RAG procedure (Layer C)

1. `docker compose up -d postgres qdrant`
2. Set `EMBEDDING_PROVIDER=openai-compatible` and `EMBEDDING_API_KEY` in local env files.
3. Log in as seeded `ADMIN`.
4. `POST /api/admin/reference-sources` with title, version, and effectiveDate.
5. `POST /api/admin/reference-sources/:id/ingest` using `backend/data/synthetic-admissions-rules.v1.md` or JSON `{ "content": "..." }`.
6. `POST /api/admin/knowledge-base/retrieve` with the retrieval queries in the gold-label manifest.
7. As `REVIEWER`, extract uploaded synthetic documents, run verification, ask the gold Q&A questions, then record a human decision.

### 6.4 Recording a run

A valid Phase 4 result record contains:

- git commit SHA
- dataset version (`gold-labels.v1.json` → `1.0.0`)
- prompt versions
- `AI_PROVIDER`, `EMBEDDING_PROVIDER`, `OCR_ADAPTER`, `EMBEDDING_MODEL`
- commands executed
- Jest pass/fail counts from that run
- metric numerators and denominators
- known limitations encountered (stub embeddings, missing Tesseract, scanned-PDF OCR)

Do not copy example numbers into a report unless they came from that record.

---

## 7. Existing coverage and gaps

Coverage detail is in [`test-strategy.md`](test-strategy.md). Summary after repository inspection:

**Present**

- Backend Jest unit and integration tests for auth, applications, uploads, reviewer decisions, document requests, admin role/catalog basics, extraction, RAG services, verification, corrections, Q&A, prompt loading, and JSON validators.
- CI on pull requests and pushes to `main`.

**Gaps that Phase 4 evaluation must treat as unmeasured until tests or manual runs exist**

- No dedicated unit tests for `parseDocumentFields`.
- `document-classification` and `applicant-field-extraction` prompts are not executed by runtime services.
- Admin HTTP tests do not cover verification-rule CRUD, reference-source CRUD, ingest, or retrieve.
- Reviewer HTTP tests do not cover corrections, cited source fetch, Q&A history, or `GET .../verification`.
- RAG verification integration currently extracts documents and asserts the application stays `SUBMITTED`; it does not complete the verify-and-cite HTTP path.
- No frontend component tests and no browser E2E suite.
- Applicant UI does not expose extraction controls; extraction is an API used by reviewers/evaluation.
- Admin reference-source UI manages metadata; ingestion is an admin API step.
- Live Qdrant + live embeddings are not part of default CI.
- `docs/testing.md`, `docs/architecture.md`, and `docs/api-documentation.md` still describe Phase 2 in several sections; Phase 4 evaluation uses the code and this `docs/phase-4/` set as the source of truth for current behaviour.

---

## 8. Acceptance criteria

Phase 4 documentation and configuration are accepted when:

1. The four files in `docs/phase-4/` exist and cover objectives, scope, methodology, datasets, metrics, coverage matrix, acceptance criteria, and limitations.
2. Metrics are defined with formulas and required evidence; no fabricated scores are published.
3. Dataset design specifies transcript and language-certificate cases, plus supporting degree, policy, failure, retrieval, and Q&A items.
4. `backend/evaluation/phase4.config.json` and `backend/evaluation/gold-labels.v1.json` match the documented dataset version and prompt versions.
5. Test configuration keeps evaluation offline by default (`stub` AI, `stub` embeddings, disabled OCR) unless an operator explicitly enables live providers.
6. Existing Phase 1–3 product behaviour is unchanged.

A later evaluation **execution** is accepted only when a run record exists and every reported metric includes numerator, denominator, and environment.

Story-level functional acceptance criteria are listed in [`test-strategy.md`](test-strategy.md).

---

## 9. Known limitations

- Verification and Q&A are advisory. They never certify authenticity and never change `Application.status` by themselves.
- Field extraction is deterministic and English-label oriented. Unusual layouts can yield `null` fields and `UNKNOWN` / `NEEDS_REVIEW` checks.
- Declared upload type is the classification used by extraction and verification. The classification prompt is not applied at runtime.
- Default embeddings are stubbed and raise 503; live RAG needs an embedding key and Qdrant.
- Local Tesseract is required for image OCR. Scanned PDF OCR currently returns failure until rasterisation exists.
- CI disables OCR and uses stub providers, so CI proves offline contracts rather than live model quality.
- Verification rules stored in `VerificationRule` are an admin catalog. Runtime RAG checks read ingested `KnowledgeChunk` text, not that catalog table.
- Individual IELTS band minima (no band below 6.0) and TOEFL writing minima are present in the synthetic policy text; current score checks compare the extracted overall/total score.
- Q&A answers a fixed set of grounded question patterns (language score, GPA / Needs Review, missing documents, and related application facts). Unrelated questions must refuse rather than guess.
- File storage is local/volume-based. Email notification is not implemented.
- This plan does not include Member 2 evaluation.

---

## 10. Traceability

| Phase 4 objective | Where it is specified |
|---|---|
| Evaluation strategy for US-01–US-10 | This plan, sections 2–3; coverage matrix in `test-strategy.md` |
| Functional and AI quality metrics | `evaluation-metrics.md` |
| Transcript and language-certificate datasets | `dataset-design.md` |
| Unit / integration / API / E2E requirements | `test-strategy.md` |
| Prompt evaluation and optimisation | This plan, section 5 |
| Reproducible procedures | This plan, section 6; `backend/evaluation/phase4.config.json` |
| Existing coverage and gaps | This plan, section 7; `test-strategy.md` section 6 |
