# Phase 4 Test Strategy — DocVerify AI (Member 1)

This strategy defines unit, integration, API, and end-to-end testing requirements for US-01 through US-10. It maps automated coverage and records the measured Phase 4 Jest results. It does not change Phase 1–3 product behaviour.

Commands and environment defaults are also listed in `backend/evaluation/phase4.config.json`.

---

## 1. Objectives

1. Keep the existing Jest + Supertest backend suite as the automated functional baseline.
2. Require API-level checks for every Member 1 story, including Phase 3 routes that are only partly covered today.
3. Provide automated API E2E coverage for the critical academic workflow, and keep the manual UI walkthrough because the frontend has no component or browser test runner.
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
| Field parser | Exact-match and null-when-absent behaviour for transcript and language fields (`unit/fieldParser.test.ts`) |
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

There is no Playwright/Cypress suite and no frontend Jest/Vitest suite. Phase 4 adds an automated API E2E workflow in `backend/tests/e2e/academicWorkflow.e2e.test.ts`. The UI walkthrough below remains a **manual, recorded** check against local Compose or `npm run dev` processes.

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

Legend: **Auto** = covered by current Jest tests; **Partial** = some paths covered or a required assertion failed; **Manual** = UI or live-service check; **Gap** = not covered.

| Story | Unit | Integration / API | E2E / UI | Current evidence | Remaining gap |
|---|---|---|---|---|---|
| US-01 Registration | Auto (`password`, `authValidation`, regression) | Auto (`auth.integration`, Phase 4 API) | API E2E register/login; Manual `/register` `/login` | Session cookie, duplicate email, unique DB constraint, role injection rejected | None for API |
| US-02 Document submission | Auto (`fileValidation`, ownership) | Auto (`applications.integration`, Phase 4 API) | API E2E degree/transcript/language upload; Manual UI | PDF/JPEG/PNG, MIME rejection, oversized file, missing file, post-submit upload blocked | None for core API |
| US-03 Status tracking | Auto (`applicationStatus`) | Auto (Phase 4 status transitions + unauthorized access) | API E2E status after submit/review/complete; browser walkthrough 19 December 2026 | Applicant can read status after each transition; other applicants receive 403 | No automated browser suite |
| US-04 Extraction and classification | Auto (`documentExtraction`, classification stub, fieldParser) | Auto (extract GET/POST, missing labelled fields, corrupt PDF failure) | API E2E extraction before review | Local labelled-name assertions passed; digital extraction and honest failure pass | Product classification remains stubbed; committed CI still fails the old parser assertions |
| US-05 Verification reports and review | Auto (`ragVerification`, reviewer workflow) | Auto (stub `503`, GET report after offline persist) | API E2E report retrieval and advisory flags | Stored report, evidence checks, no auto decision | Live embedding HTTP path remains out of default CI |
| US-06 Corrections and decisions | Auto (decision schema, workflow) | Auto (correction POST/GET, override without reason `400`) | API E2E correction and override decision | Original AI value retained; decision completes the application | Manual UI forms remain |
| US-07 Document requests | Auto (request schema, status rules) | Auto (`reviewer.integration`, Phase 4 request tracking) | API E2E request + replacement | `OPEN` → `RESOLVED`; foreign applicant denied | None for core API |
| US-08 Rules and references | Auto (RAG ingest/retrieve services) | Auto (admin rule/source HTTP, stub ingest/retrieve `503`) | API E2E offline rule execution | Admin CRUD and invalid payloads covered | Live ingest UI remains API-only |
| US-09 Roles, audit, AI records | Auto (roles, workflow audit) | Auto (audit list, extraction/correction audit, Q&A/report metadata) | API E2E admin audit actions | Role denial and AI execution records persisted | Manual `/admin/audit-logs` remains |
| US-10 Q&A | Auto (`reviewerQa`) | Auto (`POST/GET /questions` HTTP boundaries) | API E2E grounded completeness answer; unsupported refusal asserted | Grounded answer and history persist | Unsupported housing-lottery refusal failed |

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
| `unit/fieldParser.test.ts` | US-04 labelled and missing fields |
| `unit/classificationAndProviders.test.ts` | US-04 stub classification and embedding boundary |
| `unit/phase4Regression.test.ts` | US-01, US-02, US-10 regression guards |
| `integration/auth.integration.test.ts` | US-01 |
| `integration/applications.integration.test.ts` | US-02, US-03 |
| `integration/reviewer.integration.test.ts` | US-05–US-07 |
| `integration/admin.integration.test.ts` | US-08, US-09 |
| `integration/ragVerification.integration.test.ts` | US-04, US-05 partial |
| `integration/phase4.api.integration.test.ts` | US-01–US-10 HTTP, negative, and boundary cases |
| `database/phase4.database.test.ts` | Unique constraints, verification/Q&A persistence |
| `e2e/academicWorkflow.e2e.test.ts` | Critical academic application workflow |
| `health.test.ts` | API liveness |

Frontend: lint + typecheck + build only.

Measured Member 1 Phase 4 run (19 December 2026, isolated `docverify_test`, current working tree):

| Command | Cases | Passed | Failed | Skipped |
|---|---|---|---|---|
| `npm test` | 136 | 134 | 2 | 0 |
| Unit | 95 | 95 | 0 | 0 |
| Integration | 37 | 37 | 0 | 0 |
| Database | 3 | 2 | 1 | 0 |
| E2E | 1 | 0 | 1 | 0 |
| Evaluation metric tests | 23 | 23 | 0 | 0 |

The two failed Jest cases are the unsupported housing-lottery Q&A refusal in both database persistence and the academic E2E workflow. Those assertions were not weakened. Full counts are in [`docs/testing.md`](../testing.md). Committed CI still failed the two labelled-name parser assertions.

---

## 6. Gap backlog (evaluation, not a product rewrite)

These items remain after the automated Phase 4 suite was added. Failed product-contract assertions are listed first and were left failing.

1. Unsupported Q&A refusal for questions outside the synthetic policy remains a failing product assertion.
2. Committed CI still fails the labelled-name parser assertions even though the local working tree now passes them.
3. Live Tesseract job, excluded from default CI.
4. Live Qdrant job, excluded from default CI.
5. Optional browser E2E harness; until then, keep the manual checklist in section 2.3.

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

- `npm test` result recorded from that run. The 19 December 2026 working-tree suite recorded 134 passed and 2 failed; skipped cases were not counted as passed.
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
