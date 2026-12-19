# Phase 4 Test Strategy — DocVerify AI (Member 1)

This strategy defines unit, integration, API, and end-to-end testing requirements for US-01 through US-10. It maps current automated coverage and remaining gaps. It does not change Phase 1–3 product behaviour.

Commands and environment defaults are also listed in `backend/evaluation/phase4.config.json`.

---

## 1. Objectives

1. Keep the existing Jest + Supertest backend suite as the automated functional baseline.
2. Require API-level checks for every Member 1 story, including Phase 3 routes that are only partly covered today.
3. Define a manual end-to-end UI procedure because the frontend has no component or browser test runner.
4. Keep CI offline: stub AI, stub embeddings, disabled OCR, PostgreSQL service, no live keys.
5. Separate “test passed” from “AI quality metric measured”.

---

## 2. Test levels

### 2.1 Unit tests

**Location:** `backend/tests/unit/`  
**Runner:** `cd backend && npm run test:unit`  
**Database:** several unit files import Prisma; Jest global setup still migrates `docverify_test`.

Required unit coverage:

| Area | Required assertions |
|---|---|
| Auth and passwords | Hashing, register/login schema, rejection of client `role` |
| RBAC and ownership | Applicant / reviewer / admin gates; cross-applicant denial |
| Application status | Submit, upload windows, review windows, decision mapping |
| File validation | PDF/JPEG/PNG signatures, MIME mismatch, path traversal |
| Prompt registry | Load five templates, render variables, reject unknown versions, hide API keys |
| JSON contracts | Prompt schema, verification check shape, strict Phase 3 validators |
| Extraction | Digital PDF success for the three document types; OCR delegation; `LOW_CONFIDENCE`; honest `FAILED` |
| Field parser | Exact-match and null-when-absent behaviour for transcript and language fields (**gap:** no dedicated suite yet) |
| RAG | Admin-only ingest, markdown/PDF ingest, retrieval metadata, re-ingest replacement, chunk overlap, Qdrant REST payload |
| Verification | Check statuses, citations, GPA-band handling, RBAC, no status mutation |
| Corrections / overrides | Original AI value preserved; override reason required |
| Q&A | Grounded answers with citations; insufficient-evidence refusal; reviewer-only access; logging |
| Phase 4 config | Gold-label manifest and evaluation config stay consistent with prompt files and the synthetic policy |

### 2.2 Integration / API tests

**Location:** `backend/tests/integration/` and `backend/tests/health.test.ts`  
**Runner:** `cd backend && npm run test:integration`  
**Transport:** Supertest against `createApp()` with cookie sessions.

Required API coverage:

| Method | Path | Story |
|---|---|---|
| POST | `/api/auth/register` `/login` `/logout` | US-01 |
| GET | `/api/auth/me` | US-01 |
| POST/GET/PATCH | `/api/applications` and `/:id/submit` | US-02, US-03 |
| POST | `/api/applications/:id/documents` | US-02 |
| GET | `/api/applications/:id/requests` | US-07 |
| GET | `/api/documents/:id/download` | US-02, US-09 |
| POST | `/api/documents/:id/extract` | US-04 |
| GET | `/api/documents/:id/extraction` | US-04 |
| GET | `/api/reviewer/dashboard` `/applications` `/applications/:id` | US-03, US-05 |
| POST | `/api/reviewer/applications/:id/verify` | US-05 |
| GET | `/api/reviewer/applications/:id/verification` | US-05 |
| POST/GET | `/api/reviewer/applications/:id/corrections` | US-06 |
| POST | `/api/reviewer/applications/:id/decisions` | US-06 |
| POST | `/api/reviewer/applications/:id/requests` | US-07 |
| GET | `/api/reviewer/reference-sources/:id` | US-05, US-08 |
| POST/GET | `/api/reviewer/applications/:id/questions` | US-10 |
| CRUD | `/api/admin/verification-rules` `/reference-sources` `/document-types` `/users` | US-08, US-09 |
| POST | `/api/admin/reference-sources/:id/ingest` | US-08 |
| POST | `/api/admin/knowledge-base/retrieve` | US-08 |
| GET | `/api/admin/audit-logs` | US-09 |

Integration tests must use synthetic files from `backend/tests/helpers/syntheticFiles.ts` and seeded users from `backend/.env.test`.

### 2.3 End-to-end tests

There is no Playwright/Cypress suite and no frontend Jest/Vitest suite. Phase 4 E2E is a **manual, recorded** walkthrough against local Compose or `npm run dev` processes.

Required E2E path (Member 1):

1. Register a new applicant (US-01).
2. Create a draft application and upload synthetic degree, transcript, and language files (US-02).
3. Submit and confirm the applicant sees `SUBMITTED` (US-03).
4. As reviewer, open the application and confirm status becomes `UNDER_REVIEW` (US-03, US-05).
5. Confirm extraction records exist via API; the applicant UI currently has no extract button (US-04).
6. Confirm an admin has ingested the synthetic policy if live RAG is in scope for the run (US-08).
7. Run verification in the reviewer UI and open a cited source (US-05).
8. Correct one extracted field and confirm original AI value remains visible (US-06).
9. Request a replacement document; applicant uploads it; status returns to review (US-07).
10. Ask a grounded question and an unsupported question; confirm citation vs insufficient evidence (US-10).
11. Record a human decision, with override justification if the AI suggestion is overridden (US-06).
12. As admin, confirm audit rows for the AI and review actions (US-09).

Frontend CI remains lint, typecheck, and production build.

### 2.4 Non-functional checks already in CI

- Backend/frontend lint and typecheck
- Prisma validate, migrate deploy, migrate status
- `docker compose config` and image builds
- CI success gate

---

## 3. Environments

| Environment | Purpose | Providers |
|---|---|---|
| Local unit/integration | Default Phase 4 evaluation | `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled` via `backend/.env.test` |
| GitHub Actions | Required merge gate | Same stub/disabled values in `.github/workflows/ci.yml`; Postgres 16 service; no Qdrant |
| Local live RAG | Layer C retrieval evaluation | `EMBEDDING_PROVIDER=openai-compatible`, Qdrant on `6333`, keys from env only |
| Local OCR | Image extraction evaluation | `OCR_ADAPTER=tesseract-local` and a working `tesseract` binary |

Tests must use database `docverify_test`, never `docverify_db`.

---

## 4. Coverage matrix (US-01 to US-10)

Legend: **Auto** = covered by current Jest tests; **Partial** = some paths covered; **Manual** = UI or live-service check; **Gap** = not covered.

| Story | Unit | Integration / API | E2E / UI | Current evidence | Gap |
|---|---|---|---|---|---|
| US-01 Registration | Auto (`password`, `authValidation`) | Auto (`auth.integration`) | Manual `/register` `/login` | Session cookie, no password hash, duplicate email, role injection rejected | None for API |
| US-02 Document submission | Auto (`fileValidation`, ownership) | Auto (`applications.integration`) | Manual application detail upload | PDF upload metadata, replacement, MIME rejection, download denial | JPEG/PNG upload is allowed by product; integration focuses on synthetic PDF |
| US-03 Status tracking | Auto (`applicationStatus`) | Partial (submit and reviewer open implied by reviewer flows) | Manual status badge | Status helper rules | Dedicated applicant “status after each transition” API assertions can be expanded |
| US-04 Extraction and classification | Auto (`documentExtraction`, prompt load) | Partial (`ragVerification.integration` calls extract) | Manual API; no applicant extract UI | Digital PDF, OCR stub, failure honesty, TSV parse | No `GET /extraction` HTTP test; no fieldParser suite; classification prompt unused at runtime |
| US-05 Verification reports and review | Auto (`ragVerification`, reviewer workflow) | Partial (RBAC + extract; verify HTTP path incomplete) | Manual reviewer verification panel | Citations, advisory flags, RBAC in unit tests | Integration does not assert stored report/citations; `GET .../verification` untested over HTTP |
| US-06 Corrections and decisions | Auto (decision schema, workflow) | Partial (decision + request integration; override/corrections mainly unit) | Manual correction form and decision form | Original AI value, override reason, audit | Corrections/override HTTP path not in `reviewer.integration.test.ts` |
| US-07 Document requests | Auto (request message schema, status rules) | Auto (`reviewer.integration`) | Manual request + replacement | Request creates `NEEDS_INFORMATION`; replacement upload | None for core API |
| US-08 Rules and references | Auto (RAG ingest/retrieve services) | Partial (admin types/users; rules/sources/ingest/retrieve HTTP missing) | Manual admin pages; ingest is API-only | Service-level RAG tests | Admin HTTP CRUD for rules and sources; ingest/retrieve HTTP; admin UI has no ingest control |
| US-09 Roles, audit, AI records | Auto (roles, workflow audit spies) | Partial (admin role change writes audit; AI HTTP audit less complete) | Manual `/admin/audit-logs` | Role denial, password hash hidden | Broader audit-log API assertions for extract/verify/Q&A |
| US-10 Q&A | Auto (`reviewerQa`) | Gap (no questions HTTP integration) | Manual Q&A panel | Grounded answers, refusal, logging, RBAC in unit tests | `POST/GET /questions` through Supertest |

---

## 5. Existing automated inventory

Inspection of `backend/tests/` on the current tree:

| File | Role |
|---|---|
| `unit/password.test.ts` | US-01 |
| `unit/authValidation.test.ts` | US-01 |
| `unit/roleAuthorization.test.ts` | US-09 |
| `unit/applicationStatus.test.ts` | US-03, US-07 |
| `unit/fileValidation.test.ts` | US-02 |
| `unit/applicationOwnership.test.ts` | US-02, US-09 |
| `unit/reviewDecisionValidation.test.ts` | US-06, US-07 |
| `unit/aiFoundation.test.ts` | US-04, US-05, US-10 prompts |
| `unit/documentExtraction.test.ts` | US-04 |
| `unit/ragKnowledgeBase.test.ts` | US-08 |
| `unit/ragVerification.test.ts` | US-05 |
| `unit/reviewerVerificationWorkflow.test.ts` | US-05, US-06 |
| `unit/reviewerQa.test.ts` | US-10 |
| `unit/structuredJsonValidation.test.ts` | US-04–US-06, US-08, US-10 contracts |
| `unit/phase4EvaluationConfig.test.ts` | Phase 4 dataset/config consistency |
| `integration/auth.integration.test.ts` | US-01 |
| `integration/applications.integration.test.ts` | US-02, US-03 |
| `integration/reviewer.integration.test.ts` | US-05–US-07 |
| `integration/admin.integration.test.ts` | US-08, US-09 |
| `integration/ragVerification.integration.test.ts` | US-04, US-05 partial |
| `health.test.ts` | API liveness |

Frontend: lint + typecheck + build only.

Historical note: `docs/testing.md` still describes the Phase 2 suite (12 files / 67 cases) and states that OCR/LLM/RAG are unimplemented. That document is stale relative to Phase 3 code. Phase 4 uses this strategy and a fresh Jest run for inventory counts.

---

## 6. Gap backlog (evaluation, not a product rewrite)

These items are recorded so later Phase 4 execution can close measurement holes. They are not implemented by this documentation change, except for the Phase 4 config consistency test.

1. Unit tests for `parseDocumentFields` using transcript and language gold text.
2. HTTP tests for extract GET, verification GET/POST completion, corrections, cited sources, and Q&A.
3. HTTP tests for admin verification rules, reference sources, ingest, and retrieve (with fake/live embeddings as appropriate).
4. Expand RAG verification integration so it ingests or stubs the knowledge base, runs verify, and asserts citation + advisory flags.
5. Optional browser E2E harness; until then, keep the manual checklist in section 2.3.
6. Live Tesseract job, excluded from default CI.
7. Live Qdrant job, excluded from default CI.

---

## 7. Entry and exit criteria

**Entry**

- PostgreSQL reachable for integration tests.
- Synthetic seed passwords available.
- Gold-label file and synthetic policy present.

**Exit for documentation Phase 4**

- Strategy, matrix, and commands are published.
- Config consistency unit test passes.
- Existing lint/typecheck remain green.

**Exit for a later measured evaluation run**

- `npm test` result recorded from that run.
- Metric numerators/denominators recorded per [`evaluation-metrics.md`](evaluation-metrics.md).
- Manual E2E checklist signed with date and commit SHA.
- Limitations encountered are listed with the results.

---

## 8. Acceptance criteria by story

| Story | Acceptance criteria |
|---|---|
| US-01 | A visitor can register as applicant only; login/logout works; password hashes never leave the API. |
| US-02 | An applicant can upload allowed academic files to an editable application; invalid files are rejected; other applicants cannot download the file. |
| US-03 | The applicant can see current status after submit, review start, information request, and completion. |
| US-04 | Supported documents produce stored extraction text or an honest failure; declared type gates extraction; fields used later are parseable from labelled synthetic text. |
| US-05 | A reviewer can generate an advisory report with per-check status, extracted values, citations, and prompt metadata; application status stays under human control. |
| US-06 | A reviewer can correct fields without losing the original AI value, and can accept or override with justification before the final decision. |
| US-07 | A reviewer can request a document; the applicant can replace/upload; the request lifecycle is visible. |
| US-08 | An admin can maintain rules and reference metadata and ingest/retrieve synthetic policy chunks with source metadata. |
| US-09 | Role gates hold; audit logs capture security and AI actions; AI records retain model/prompt metadata. |
| US-10 | A reviewer can ask application questions, receive cited grounded answers or an insufficient-evidence refusal, and see history. |

---

## 9. Known limitations

- Default CI cannot score live embeddings, live Qdrant, or live Tesseract.
- Manual E2E depends on an operator; it is not a substitute for future automation.
- Passing unit tests with mocked Prisma does not prove the HTTP route is covered.
- The reviewer UI is the Phase 3 evaluation console; applicant screens remain Phase 2 upload/status flows.
- Member 2 test strategy is excluded.
