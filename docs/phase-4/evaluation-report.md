# Phase 4 Final Evaluation Report — Member 1

**Course:** MIT 5.2 – Senior IT Project  
**Semester:** Winter 2026/27  
**Scope owner:** Member 1 — academic document verification  
**Report date:** 19 December 2026  
**Committed branch inspected:** `phase4` / `main` merge of PR #30 at `5a0c970ccdbe7cd744f3437bf666c19adae6b3de` (`AI Prompt Optimization` commit `28279121818e6d809dad3ec5521b634845ff9986`)  
**Local re-measurement:** 19 December 2026 against the current working tree, Compose services, and `docverify_test`

This report consolidates the Phase 4 evaluation of DocVerify AI for Member 1. Every percentage, count, latency, and pass/fail status below was taken from repository artifacts or from tests, evaluation runners, CI jobs, live HTTP probes, or a recorded browser walkthrough executed while preparing this report. Figures that were not measured are marked **n/a** or **not measured**. No user-study feedback is invented.

Member 2 supplier-onboarding workflows, datasets, prompts, and reports are outside this evaluation.

Related planning documents:

- [`evaluation-plan.md`](evaluation-plan.md)
- [`evaluation-metrics.md`](evaluation-metrics.md)
- [`test-strategy.md`](test-strategy.md)
- [`dataset-design.md`](dataset-design.md)
- [`prompt-optimization.md`](prompt-optimization.md)

---

## 1. Introduction

DocVerify AI is an academic document verification platform. Applicants submit degree certificates, transcripts, and language certificates. Reviewers inspect files, run advisory verification, correct extracted fields, request replacements, ask grounded questions, and record a human decision.

Phase 4 evaluates that Member 1 workflow with synthetic academic data. The evaluation covers functional behaviour, OCR and field extraction, classification, verification accuracy, RAG Q&A, prompt comparison, automated tests, CI, usability observations, and performance.

Four measurement layers stay separate:

| Layer | What it measures | Providers actually used |
|---|---|---|
| Default Jest / CI path | Express API, Prisma, deterministic parser and verification engine, stub AI | `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled`, database `docverify_test` |
| Offline evaluation scoring | Held-out synthetic files, local Tesseract, Layer B lexical retrieval | Evaluation runners calling real extraction, parser, verification, and Q&A services |
| Live local RAG path | Compose backend on port 4000, Qdrant, local lexical embeddings | `EMBEDDING_PROVIDER=local`, `local-lexical-v1`, 64 dimensions, `AI_PROVIDER=stub`, `OCR_ADAPTER=tesseract-local` |
| Offline prompt comparison | Held-out `sourceLines` against a local OpenAI-compatible model | `qwen2.5-coder:7b` via `http://127.0.0.1:11434/v1` |

`AiService.executeOperation()` still returns `STUB_NOT_EXECUTED` and does not call a live LLM. OpenAI-compatible embeddings are not configured. Default Jest and CI embeddings remain stubbed and still return `503` on live verify, ingest, retrieve, and Q&A HTTP routes.

The local working tree contains uncommitted product fixes, including the labelled-name parser change and Compose local embeddings. GitHub Actions results below describe the committed merge, not those uncommitted files.

---

## 2. Member 1 evaluation scope

In scope:

- US-01 through US-10 for university admissions document verification
- Synthetic transcripts, language certificates, degree certificates, and invalid files
- Deterministic extraction, verification, correction, resubmission, and Q&A
- Prompt comparison of baseline, optimized, and strict templates against a local model
- Automated Jest / Supertest coverage and GitHub Actions CI
- Local live retrieval with the Compose embedding provider actually running

Out of scope:

- Member 2 supplier-onboarding functionality
- Real applicant documents or production credentials
- Claiming document authenticity or automatic admission decisions
- Treating stub LLM execution as live model quality
- Treating local lexical embeddings as OpenAI-compatible semantic retrieval quality
- A completed end-user usability study

```mermaid
flowchart LR
  applicant[Applicant US-01 to US-03] --> upload[Upload US-02]
  upload --> extract[Extract and classify US-04]
  extract --> verify[Advisory verification US-05]
  verify --> review[Correction and decision US-06]
  review --> request[Document request US-07]
  request --> upload
  verify --> qa[Grounded Q&A US-10]
  admin[Rules references audit US-08 US-09] --> verify
```

---

## 3. US-01 through US-10 coverage

Coverage was checked against the current test tree, the 19 December 2026 local re-run, stored evaluation artifacts, live Compose probes, and the recorded browser walkthrough.

| Story | Requirement summary | Current evidence | Status |
|---|---|---|---|
| US-01 | Applicant registration and login | Auth unit, integration, unique email, role injection rejected; browser sign-in, registration, logout | Pass |
| US-02 | Academic document submission | PDF/JPEG/PNG accepted; invalid MIME, size, missing file, post-submit upload rejected; browser upload, preview, download | Pass |
| US-03 | Application status visibility | Status after draft, submit, review, request, and completion; cross-applicant `403` | Pass |
| US-04 | Extraction and classification | Local field-parser assertions pass; extraction eval recorded 26 completed, 3 low-confidence, 5 failed; product classification is stubbed | Partial |
| US-05 | Verification reports and manual review | Advisory report persisted; Compose HTTP verify `200`; Jest/CI HTTP verify still `503` under stub embeddings | Pass with CI live-path limitation |
| US-06 | Corrections and decisions | Original AI value retained; override without reason `400`; E2E override completed | Pass |
| US-07 | Document requests and resubmission | Request `OPEN` then `RESOLVED`; foreign applicant denied | Pass |
| US-08 | Rules and reference sources | Admin CRUD passed; Compose ingest/retrieve `200`/`201`; Jest/CI ingest/retrieve still `503` | Pass with CI live-path limitation |
| US-09 | Roles, audit, AI records | Role denial and audit rows for extract, verify, correction, and Q&A | Pass |
| US-10 | Academic application Q&A | Grounded completeness answer persists; housing-lottery refusal fails on product Q&A | Partial |

### Traceability matrix

| User story | Acceptance criterion | Test / evidence | Expected result | Actual result | Status |
|---|---|---|---|---|---|
| US-01 | Register applicant only; reject weak password and duplicate email | `auth.integration.test.ts`, `password.test.ts`, `authValidation.test.ts`, `phase4.api.integration.test.ts`, browser `/register` `/login` | Session cookie; `400`/`409` on invalid cases | Those assertions passed in the 19 December re-run; browser sign-in error, registration, logout, and role redirects worked after retest | Pass |
| US-02 | Upload allowed academic files; reject invalid files | `applications.integration.test.ts`, `fileValidation.test.ts`, `phase4.api.integration.test.ts`, E2E uploads, browser applicant flow | `201` for PDF/JPEG/PNG; rejection otherwise | Upload assertions passed; E2E uploaded a degree certificate and transcript; browser preview and download returned the PDF | Pass |
| US-03 | Applicant can see status after each transition | `applicationStatus.test.ts`, `phase4.api.integration.test.ts`, E2E | `DRAFT` → `SUBMITTED` → `UNDER_REVIEW` → `NEEDS_INFORMATION` → `COMPLETED` | E2E observed those statuses before the final Q&A assertion | Pass |
| US-04 | Extract labelled fields exactly; fail honestly on unreadable files | `fieldParser.test.ts`, `documentExtraction.test.ts`, extraction eval, E2E extract | Name `Jordan Synthetic`; corrupt PDF `FAILED` | Local unit parser assertions passed. Extraction eval recorded applicant-name exact match 91.2% (31/34). Three low-confidence OCR samples returned null names. Corrupt/invalid files failed honestly | Partial |
| US-04 | Classify document type | Product extraction eval; prompt comparison | Predicted class equals gold class | Product AI returned no class (`STUB_NOT_EXECUTED`). Prompt comparison measured A 97.1%, B 94.1%, C 91.2% on gold `sourceLines` | n/a in product path; measured offline |
| US-05 | Advisory verification with evidence; no auto decision | `ragVerification.test.ts`, `ragVerification.integration.test.ts`, verification eval, E2E, Compose probe | Report stored; `authenticityClaimed=false`; status unchanged | 17/17 advisory-safe. Layer B overall agreement 16/17. Compose `POST /verify` returned 200 and left the application `UNDER_REVIEW`. Jest/CI HTTP verify still expects and receives `503` | Pass with limitation |
| US-06 | Correct a field and record a human decision | `reviewerVerificationWorkflow.test.ts`, `phase4.api.integration.test.ts`, E2E, verification eval | Original value retained; override needs justification | Correction persisted on `APP-OK-TRANSCRIPT`; E2E override completed the application | Pass |
| US-07 | Reviewer request and applicant replacement | `reviewer.integration.test.ts`, `phase4.api.integration.test.ts`, E2E, verification eval | Request visible; replacement resolves it | E2E request became `RESOLVED`; evaluation created 13 reviewer requests and 0 automatic requests | Pass |
| US-08 | Admin maintains rules and sources | `admin.integration.test.ts`, verification eval, RAG eval, Compose retrieve | CRUD succeeds; invalid payload rejected; live ingest/retrieve when embeddings are configured | Role and CRUD checks 11/11. Local-embedding eval ingest returned 201 and retrieve returned 200. Jest/CI stub path still returns 503 | Pass with limitation |
| US-09 | Role gates and audit trail | `roleAuthorization.test.ts`, `phase4.database.test.ts`, E2E audit, Compose applicant verify | Unauthorized calls denied; audit rows written | Applicant verification/correction/decision denied; Compose applicant verify returned 403; E2E found extract, verify, correction, and Q&A audit actions | Pass |
| US-10 | Grounded answer or insufficient-evidence refusal | `reviewerQa.test.ts`, RAG eval, `phase4.database.test.ts`, E2E, Compose Q&A | Unsupported question refused | Grounded completeness and language answers persisted. Housing-lottery question stored `insufficientEvidence=false` in database, E2E, RAG eval, and the live Compose probe | Fail / Partial |

---

## 4. Synthetic academic dataset description

All Phase 4 fixtures are synthetic. Labels live in `backend/tests/fixtures/phase-4/ground-truth/labels.json`, dataset version `1.0.0`, seed `20261219`.

| Inventory | Count |
|---|---|
| Labelled samples | 38 |
| Evaluation split | 34 |
| Reference split | 4 |
| Evaluation transcripts | 18 |
| Evaluation language certificates | 12 |
| Evaluation unknown / invalid | 4 |
| Verification scenarios | 17 |
| RAG Q&A questions | 29 |
| Q&A questions expecting insufficient evidence | 5 |
| Q&A applications | 8 |
| Q&A sources | 4 |

The evaluation split is the held-out set used for extraction, classification, and prompt comparison. Reference samples were excluded from scoring.

Policy thresholds used by verification and Q&A come from `backend/data/synthetic-admissions-rules.v1.md`: GPA minimum 3.0 / 4.0, review band 2.7–2.99, IELTS 6.5, TOEFL 90, Cambridge C1 176, language certificate issued within 24 months.

---

## 5. OCR and extraction evaluation

Source: [`reports/phase-4/extraction-classification-summary.md`](../../reports/phase-4/extraction-classification-summary.md), generated `2026-12-19T13:48:44.384Z`.

Command: `cd backend && npm run eval:phase4:extraction` with `OCR_ADAPTER=tesseract-local`.

Pipeline actually executed:

- `DocumentExtractionService.extractFromFile`
- `LocalTesseractCliOcrAdapter`
- `parseDocumentFields`
- Host Tesseract `5.5.1`

| Extraction status | Count |
|---|---|
| COMPLETED | 26 |
| LOW_CONFIDENCE | 3 |
| FAILED | 5 |

### Field metrics — all 34 evaluation samples

| Field | Exact match | Precision | Recall | F1 |
|---|---|---|---|---|
| applicantName | 91.2% (31/34) | 100.0% | 89.3% | 94.3% |
| institutionName | 91.2% (31/34) | 100.0% | 88.5% | 93.9% |
| registrationOrCertificateId | 17.6% (6/34) | n/a | 0.0% | n/a |
| documentDate | 85.3% (29/34) | 91.7% | 81.5% | 86.3% |
| qualification | 100.0% (34/34) | 100.0% | 100.0% | 100.0% |
| courses | 55.9% (19/34) | n/a | 0.0% | n/a |
| marksGradesScores | 88.2% (30/34) | 95.7% | 88.0% | 91.7% |
| proficiencyLevel | 67.6% (23/34) | n/a | 0.0% | n/a |
| expiryDate | 100.0% (34/34) | n/a | n/a | n/a |

Expiry-date exact match is 100% because gold expiry values are missing and the parser also returned missing. That is not evidence that expiry dates can be extracted when present.

The three applicant-name misses are the low-confidence OCR samples `TRN-EDGE-POOR-01`, `TRN-EDGE-ROT90-01`, and `LNG-EDGE-ROT180-01`, which returned `predicted=null`. The earlier labelled-name overflow into the next line was not present in this re-run.

The parser does not extract registration numbers, certificate IDs, course rows, proficiency levels, or expiry dates. Registration IDs, courses, and proficiency levels therefore have 0.0% recall where gold values are present.

Committed HEAD still uses `\s` in the labelled-name regex. The local working tree and the running Docker image use `[ \t]`, which stops the name at the end of the line. CI unit tests still fail on the committed regex.

### OCR and file-failure cases

| Sample | Status | Observed reason |
|---|---|---|
| TRN-EDGE-POOR-01 | LOW_CONFIDENCE | OCR confidence 0.27 below threshold 0.65 |
| TRN-EDGE-ROT90-01 | LOW_CONFIDENCE | OCR confidence 0.31 below threshold 0.65 |
| LNG-EDGE-ROT180-01 | LOW_CONFIDENCE | OCR confidence 0.17 below threshold 0.65 |
| TRN-EDGE-SCANPDF-01 | FAILED | Scanned PDF OCR requires rasterizing pages before local Tesseract |
| INV-CORRUPT-PDF-01 | FAILED | Invalid PDF structure |
| INV-EMPTY-01 | FAILED | Empty file |
| INV-FAKE-PDF-01 | FAILED | Content is not a valid PDF, JPEG, or PNG |
| INV-MIME-MISMATCH-01 | FAILED | JPEG signature with declared PDF MIME type |

Extraction evaluation wall-clock duration was not stored in the generated artifact.

---

## 6. Document classification results

### Product path

The extraction evaluation called `AiService.executeOperation` with `document-classification@1.0.0`. The stub service produced **0** classification outputs. Product classification accuracy is **n/a (0/0)**.

Declared document type at upload remains the classification used by extraction and verification.

### Offline prompt comparison

The prompt comparison scored classification on the same 34 held-out samples using gold `sourceLines` and `declaredDocumentType=UNSPECIFIED`. This comparison was generated at `2026-12-19T08:27:37.268Z` and was **not re-executed** in the final-report pass. Ollama still listed `qwen2.5-coder:7b` as available when checked later the same day.

| Configuration | Accuracy | Precision | Recall | F1 |
|---|---|---|---|---|
| A Baseline 1.0.0 | 97.1% | 93.3% | 98.1% | 95.7% |
| B Optimized 1.1.0 | 94.1% | 88.9% | 96.3% | 92.4% |
| C Strict 1.2.0 | 91.2% | 85.7% | 94.4% | 89.9% |

Shared miss: `TRN-EDGE-SCANPDF-01` has empty `sourceLines`, and all three configurations predicted `UNKNOWN` while the gold label is `TRANSCRIPT`.

These offline figures are not product-runtime classification accuracy.

---

## 7. Verification accuracy results

Source: [`reports/phase-4/verification-accuracy-summary.md`](../../reports/phase-4/verification-accuracy-summary.md), generated `2026-12-19T13:49:17.151Z`.

Command: `cd backend && EMBEDDING_PROVIDER=local EMBEDDING_MODEL=local-lexical-v1 EMBEDDING_DIMENSIONS=64 npm run eval:phase4:verification`.

The runner executed the real submission workflow, `POST /api/reviewer/applications/:id/verify`, and `RagVerificationService.verifyApplication`. Live retrieval succeeded. Live admin ingest returned `201`. HTTP verify returned `200` on all 17 scenarios. Accuracy scoring still used Layer B in-memory lexical retrieval, not Qdrant ranking. Check statuses came from the deterministic engine, not a live LLM. Business rules were not changed.

An earlier same-day run without the local embedding override recorded live retrieval unavailable and HTTP verify `503`, because host `backend/.env` does not set `EMBEDDING_PROVIDER` and the default remains `stub`.

| Metric | Measured value |
|---|---|
| Check precision | 91.7% |
| Check recall | 100.0% |
| Check F1 | 95.7% |
| Check false acceptance | 6.7% |
| Check false rejection | 0.0% |
| Overall precision | 75.0% |
| Overall recall | 100.0% |
| Overall F1 | 85.7% |
| Overall false acceptance | 7.1% |
| Overall false rejection | 0.0% |
| Check status agreement | 96.2% (25/26) |
| Overall status agreement | 94.1% (16/17) |
| Manual-review classification accuracy | 90.0% (9/10) |
| Missing-document detection | 100.0% (2/2) |
| Rule execution correctness | 100.0% (17/17) |
| Citation evidence rate | 100.0% (51/51) |
| Advisory safety rate | 100.0% (17/17) |
| Role permission checks | 100.0% (11/11) |

The only failed scenario was `APP-NONAME`, which uses fixture `TRN-EVAL-NONAME-01`. That transcript prints a date of birth, registration number, institution, courses, and GPA, but no student name. Gold overall status was `NEEDS_REVIEW`. The engine returned `PASSED`. The identity check explanation was: `Extracted applicant name and date of birth are consistent across the available admission documents.` The check collects only documents that yielded an extracted name. Degree-certificate and language-certificate names can therefore agree even when the transcript name is missing.

A separate Compose probe against `http://localhost:4000` verified application `APP-20261219-6AA96E`. `POST /verify` returned 200. `GET /verification` returned overall `PASSED`, `authenticityClaimed=false`, `autoDecisionApplied=false`, model `unconfigured-stub-model`, prompt `admission-requirement-verification` `1.0.0`, and five checks. Application status remained `UNDER_REVIEW`. Applicant `POST /verify` returned 403.

Prompted verification in the earlier prompt comparison is a different experiment. Those overall-status accuracies were A 29.4%, B 52.9%, and C 35.3%. They do not replace the deterministic verifier results above.

Verification evaluation wall-clock duration for the local-embedding run was 3.12 s.

---

## 8. Manual review and correction testing

Observed from the verification evaluation, API tests, E2E workflow, and browser walkthrough:

| Observation | Measured result |
|---|---|
| HTTP verification with local Compose embeddings | 17/17 returned 200 |
| HTTP verification under Jest/CI stub embeddings | 503 |
| Status after verification | Remained `UNDER_REVIEW` |
| Automatic document requests before reviewer action | 0 |
| Reviewer document requests created during the 17-scenario run | 13 |
| Correction persisted | 1 scenario (`APP-OK-TRANSCRIPT`) |
| Recorded `APPROVED` decisions after review | 4 scenarios: `APP-OK-TRANSCRIPT`, `APP-GPA-LOW`, `APP-INCONSISTENT-MARKS`, `APP-GPA-BAND` |
| Override persisted | `APP-GPA-LOW` and `APP-GPA-BAND` |
| Silent approval | 0 of 17 |
| Advisory flags | 17/17 kept `authenticityClaimed=false` and `autoDecisionApplied=false` |
| Applicant denied correction and decision APIs | Passed |
| E2E correction | Original GPA value `3.55` retained |
| E2E request and replacement | Request `OPEN`, then `RESOLVED` after language-certificate upload |
| E2E override decision | Application reached `COMPLETED` |
| Browser reviewer correction, request, and decision controls | Exercised and retested on 19 December 2026 |

The four `APPROVED` decisions in the verification evaluation were recorded after advisory verification. `APP-GPA-LOW` was approved even though overall verification was `FAILED`, with `overridePersisted=true`. They are human/evaluation actions, not automatic approvals.

Manual review classification accuracy was 9/10. The miss is `APP-NONAME`, which was auto-suggested `PASSED` instead of `NEEDS_REVIEW`.

---

## 9. Academic RAG and Q&A results

Source: [`reports/phase-4/rag-evaluation/rag-evaluation-summary.md`](../../reports/phase-4/rag-evaluation/rag-evaluation-summary.md), generated `2026-12-19T13:49:27.038Z`.

Command: `cd backend && EMBEDDING_PROVIDER=local EMBEDDING_MODEL=local-lexical-v1 EMBEDDING_DIMENSIONS=64 npm run eval:phase4:rag`.

Live embedding retrieval succeeded. Live admin retrieve returned `200`. Live ingest returned `201` for `SRC-POLICY`, `SRC-CORRECTION`, `SRC-RESUBMISSION`, and `SRC-DECISION`. HTTP reviewer Q&A returned `201`. Measured Precision@5, recall, MRR, and answer scores still used Layer B lexical embeddings and `ReviewerQaService` deterministic synthesis. The service did not execute a live LLM.

| Metric | Measured value |
|---|---|
| Questions scored | 29 |
| Layer B ingested chunks | 13 |
| Retrieval Precision@5 | 16.9% |
| Retrieval Recall@5 | 95.7% |
| Mean Reciprocal Rank | 0.690 |
| Answer relevance | 65.5% (19/29) |
| Context relevance | 16.9% |
| Faithfulness | 100.0% |
| Unsupported answer rate | 17.2% (5/29) |
| Citation/source correctness | 79.3% (23/29) |
| Insufficient-evidence accuracy | 0.0% |
| Retrieval failures | 1 |
| Answer-generation failures | 10 |
| Negative queries that still returned chunks | 3/3 |

Precision@5 is divided by K=5. When a question has one gold relevant chunk, the maximum Precision@5 is 0.20.

Insufficient-evidence accuracy was 0.0% because the five gold refusal questions were answered from retrieved academic or procedure chunks instead of refused. Examples from this run:

- `QA-NEG-01` housing-lottery deadline, answered from `Phase 4 RAG Eval Field Correction Procedure`
- `QA-NEG-02` graduate scholarship stipend
- `QA-VISA-01` student visa interview requirement
- `QA-NOGRADES-01` GPA missing from the transcript
- `QA-NOEXT-01` GPA question with no extracted transcript text

The live HTTP Q&A probe inside the RAG runner asked `What GPA requirement applies to this programme?` and received `201` with `insufficientEvidence=false`. The returned citation was `Phase 4 RAG Eval Resubmission Procedure`, not the transcript-requirements section.

A separate Compose probe asked `What language score is required?` and received `201`, `insufficientEvidence=false`, model `unconfigured-stub-model`, and a grounded IELTS answer. The same reviewer then asked `What is the campus housing lottery deadline?` and received `201` with `insufficientEvidence=false`, citing `Phase 4 RAG Eval Field Correction Procedure`.

The local Jest re-run on 19 December 2026 reproduced the product refusal failure: the housing-lottery question stored `insufficientEvidence=false` in both the database test and the academic E2E test. Under Jest stub embeddings, HTTP Q&A still returned `503`; the E2E assertion then scored the offline `ReviewerQaService` path.

Admin retrieve on Compose after the evaluation ingest returned 5 chunks. The first hit for `minimum IELTS score` was leftover UI-test source `UI Flow Reference Source Updated`, score `0.541`. Qdrant collection `admissions_knowledge_base` reported 22 points and 64-dimensional cosine vectors after the evaluation writes. Those live hits are not the Layer B Precision@5 figures above.

Prompt-comparison Q&A is a separate local-model experiment. There, insufficient-evidence accuracy was A 96.6%, B 100.0%, and C 100.0%. Those figures do not describe the current product Q&A service.

RAG evaluation wall-clock duration was 1.70 s.

---

## 10. Prompt comparison results

Source: [`reports/phase-4/prompt-comparison/prompt-comparison-summary.md`](../../reports/phase-4/prompt-comparison/prompt-comparison-summary.md) and [`prompt-optimization.md`](prompt-optimization.md).

The full held-out run completed for A, B, and C at `2026-12-19T08:27:37.268Z`. It was not re-executed during the final-report re-measurement. Production prompts in `backend/prompts/` remained unmodified. Model: `qwen2.5-coder:7b`. Temperature `0`. Seed `20261219`. Model errors: 0.

| Metric | A Baseline | B Optimized | C Strict |
|---|---|---|---|
| Extraction exact-match accuracy | 85.6% | 99.0% | 85.6% |
| Extraction F1 | 84.4% | 99.1% | 78.9% |
| Classification accuracy | 97.1% | 94.1% | 91.2% |
| Verification overall accuracy | 29.4% | 52.9% | 35.3% |
| Finding faithfulness | 100.0% | 94.1% | 70.6% |
| Q&A insufficient-evidence accuracy | 96.6% | 100.0% | 100.0% |
| Q&A required-fact recall | 56.8% | 56.8% | 59.5% |
| Mean latency (ms) | 16263 | 17683 | 19577 |
| Total tokens | 104738 | 122924 | 124034 |

A higher extraction score on this small synthetic set is not sufficient to replace the production baseline. The recommended action remains: keep prompt version 1.0.0 in production until a larger live-model evaluation exists.

---

## 11. Automated testing results

Local re-run on 19 December 2026 against `docverify_test` at `localhost:5433`, using the current working tree. Providers: stub / stub / disabled. Skipped Jest cases: 0. Times below are the runner-reported Jest or Node test durations from that re-run.

| Command | Suites | Cases | Passed | Failed | Exit | Time |
|---|---|---|---|---|---|---|
| `npm test` | 27 | 136 | 134 | 2 | 1 | 8.823 s |
| `npm run test:unit` | 18 | 95 | 95 | 0 | 0 | 1.728 s |
| `npm run test:integration` | 7 | 37 | 37 | 0 | 0 | 6.417 s |
| `npm run test:database` | 1 | 3 | 2 | 1 | 1 | 0.262 s |
| `npm run test:e2e` | 1 | 1 | 0 | 1 | 1 | 0.679 s |
| `npm run test:evaluation` | 5 | 23 | 23 | 0 | 0 | 86.903542 ms |
| `npm run lint` | — | — | passed with 5 `no-console` warnings | — | 0 | 0.807 s wall |
| `npm run typecheck` | — | — | passed | — | 0 | 1.146 s wall |

Frontend working-tree checks:

| Command | Result | Wall time |
|---|---|---|
| `frontend npm run lint` | passed | 0.82 s |
| `frontend npm run typecheck` | passed | 1.18 s |
| `frontend npm run build` | passed; Vite reported a chunk larger than 500 kB | 1.34 s |

Failed Jest cases, left unchanged:

1. US-10 database Q&A: housing-lottery question stored `insufficientEvidence=false`.
2. US-10 E2E Q&A: the same refusal assertion failed after registration, upload, extraction, submit, review, correction, request, replacement, completeness Q&A, override decision, and audit checks had already succeeded.

The labelled-name parser assertions passed in this local re-run. They still fail on committed CI.

---

## 12. CI execution results

Workflow: [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)

Jobs: frontend lint/typecheck/build, backend lint/typecheck, backend automated tests, Prisma migration validation, Docker builds, CI success gate.

### Latest completed run for merged `main`

- Run: [Merge pull request #30 from MuppalaPratheesh/phase4](https://github.com/MuppalaPratheesh/docverify-ai/actions/runs/50478543740)
- Commit: `5a0c970ccdbe7cd744f3437bf666c19adae6b3de`
- Started: 2026-12-19T10:52:59Z
- Completed: 2026-12-19T10:56:45Z
- Duration: 3m46s
- Overall conclusion: **failure**

| Job | Conclusion |
|---|---|
| Frontend lint, typecheck, build | success |
| Backend lint and typecheck | success |
| Prisma migration validation | success |
| Backend automated tests | failure |
| Docker Compose and image builds | success |
| CI success gate | skipped after the failed required job |

Backend automated tests failed in the Unit tests step. Measured CI result for that step: **2 failed, 93 passed, 95 total**. The two failed cases were the `fieldParser` labelled-name assertions. Integration, database, E2E, and evaluation steps were skipped after the unit-test failure.

### Latest completed run for `phase4` HEAD

- Run: [AI Prompt Optimization](https://github.com/MuppalaPratheesh/docverify-ai/actions/runs/50478509519)
- Commit: `28279121818e6d809dad3ec5521b634845ff9986`
- Started: 2026-12-19T10:52:36Z
- Completed: 2026-12-19T10:55:42Z
- Duration: 3m6s
- Overall conclusion: **failure**
- Same unit-test stop: 2 failed, 93 passed, 95 total

### Previous completed Phase 4 run

- Run: [Automated Testing and CI Integration](https://github.com/MuppalaPratheesh/docverify-ai/actions/runs/50458830924)
- Conclusion: failure
- Duration: 2m48s
- Frontend, backend quality, Prisma, and Docker jobs succeeded
- Backend automated tests failed in Unit tests: 2 failed, 93 passed, 95 total

Phase 4 pull requests [#24](https://github.com/MuppalaPratheesh/docverify-ai/pull/24) through [#30](https://github.com/MuppalaPratheesh/docverify-ai/pull/30) are merged. Their CI runs concluded `failure`. This report does not claim a green CI gate. The local parser fix that makes the unit tests pass is not in those CI commits.

---

## 13. Usability evaluation

No usability study, SUS questionnaire, or recorded end-user session exists in the repository. The findings below are engineering observations from a logged-in browser walkthrough on 19 December 2026 at `http://localhost:3000`, plus source and API checks. They are not user quotes and they are not a usability score.

### Observed findings

**Student registration and submission**

- `/login` presents Sign in, Email, Password, and a Sign in button.
- `/register` states that public registration creates applicant accounts only.
- Browser walkthrough covered sign-in error, registration, logout, protected routes, and role redirects.
- Applicant dashboard, create draft, notes, upload, replace, preview, download, submit, and needs-information re-upload were exercised.
- Preview and download both returned the PDF.
- Upload is available only in Draft or Needs information.
- The applicant UI has no extract button. Extraction is an API/reviewer-side action.

**Application status visibility**

- Status badges cover Draft, Submitted, Under review, Needs information, and Completed.
- API and E2E tests confirmed those transitions.
- After the walkthrough fixes, Needs-information applications tell the applicant that a reviewer continues after the replacement upload.

**Verification report clarity**

- The reviewer verification panel shows suggested status, model, prompt version, advisory notice, per-check status, explanation, extracted values, and a control to open the cited rule.
- Compose live verification returned a stored report. Default Jest/CI stub embeddings still return 503.
- The browser walkthrough opened verification and a cited rule.

**Manual review experience**

- Reviewer dashboard, queue filter/search, application detail, preview/download, notes, request form, and decision controls were exercised.
- Decision labels now show readable text instead of raw values such as `NEEDS_INFORMATION`.
- Reviewer and admin sidebars no longer show a duplicate Dashboard item.

**Correction and resubmission**

- The correction form requires field name, corrected value, and a reason, and preserves the original AI value.
- Applicants see reviewer requests and can upload a replacement while status is Needs information.
- E2E confirmed request `OPEN` then `RESOLVED` after replacement upload.
- The browser walkthrough exercised correction and document request.

**Q&A panel**

- The reviewer Q&A panel states that answers use extracted application data and approved admissions rules, and that insufficient evidence should produce a refusal.
- Browser Q&A was exercised.
- Measured product behaviour did not refuse the housing-lottery question.

**Admin screens**

- Admin dashboard, user search/role change, document types, verification rules, reference-source create/edit/ingest, and audit search were exercised.
- Admin can also open applications and reviewer tools.

**Navigation**

- Signing out from a page previously sent the next login back to that previous page. After logout, each role now lands on its own dashboard. A real deep link still returns there after sign-in.
- Mobile menu and desktop layouts were checked on the pages that were opened.

### Proposed future usability studies

These studies have not been run:

- Moderated applicant task: register, create a draft, upload three academic files, submit, and find a reviewer request
- Moderated reviewer task: open a queue item, read a verification report, correct a field, request a replacement, ask one grounded and one unsupported question, and record a decision
- Accessibility review of forms, status badges, and error messages
- Comparison of report clarity with local lexical embeddings versus a future semantic embedding provider

---

## 14. Performance and latency observations

### Test environment

| Item | Value |
|---|---|
| Host used for the 19 December local re-run | macOS, local Docker Postgres on port 5433 |
| Test database | `docverify_test` |
| Local services observed | backend healthy on port 4000, Postgres healthy on 5433, Qdrant healthy on 6333, frontend login `200` on port 3000 |
| Compose providers | `EMBEDDING_PROVIDER=local`, `local-lexical-v1`, 64 dimensions, `AI_PROVIDER=stub`, `OCR_ADAPTER=tesseract-local` |
| CI runner | GitHub Actions `ubuntu-latest`, Node 20, Postgres 16 |
| Product AI / embeddings / OCR in CI | stub / stub / disabled |
| Extraction evaluation OCR | local Tesseract adapter |
| Prompt comparison model | local `qwen2.5-coder:7b` via `http://127.0.0.1:11434/v1` |

### Execution time

| Activity | Measured time |
|---|---|
| Local `npm test` | 8.823 s |
| Local unit / integration / database / E2E | 1.728 s / 6.417 s / 0.262 s / 0.679 s |
| Local `npm run test:evaluation` | 86.903542 ms |
| Verification evaluation, local embeddings | 3.12 s wall |
| RAG evaluation, local embeddings | 1.70 s wall |
| Extraction evaluation wall-clock duration | not recorded in the generated artifact |
| Latest completed `main` CI run 50478543740 | 3m46s |
| Latest completed `phase4` CI run 50478509519 | 3m6s |
| Previous completed CI run 50458830924 | 2m48s |

### AI response latency and tokens

Product stub classification, verification, and Q&A do not produce live-model latency or token usage.

Prompt comparison measured local-model latency and tokens:

| Configuration | Mean latency | Max latency | Total tokens |
|---|---|---|---|
| A | 16263 ms | 44751 ms | 104738 |
| B | 17683 ms | 42381 ms | 122924 |
| C | 19577 ms | 66789 ms | 124034 |

Per-task means are in the prompt-comparison summary. Token counts were available for every successful call in that run.

### Cost

No billed API usage was recorded. The product path used stub AI and local lexical embeddings. The prompt comparison used a local model. Estimated monetary cost is therefore **not reported**.

### Limitations

- No load or soak test was run.
- Local prompt-comparison latency depends on this machine and model quantization.
- The extraction evaluation report does not store end-to-end duration.
- CI Node 20 action warnings appeared in logs; they did not change the recorded job conclusions above.

---

## 15. Identified limitations and unavailable integrations

Unavailable or incomplete integrations, stated explicitly:

| Integration | Current state |
|---|---|
| Live LLM execution | Unavailable. `AiService.executeOperation` returns `STUB_NOT_EXECUTED`. Product classification is n/a. |
| OpenAI-compatible embeddings | Not configured. No `EMBEDDING_API_KEY` live path was executed. |
| Local lexical embeddings + Qdrant | Available on Compose and when evaluation runners export `EMBEDDING_PROVIDER=local`. This is lexical, not semantic, retrieval. |
| Default Jest / CI embeddings | Stubbed. Live verify, ingest, retrieve, and Q&A HTTP routes return `503`. |
| Host `backend/.env` embedding default | Unset, so in-process evaluation without an explicit override still uses stub embeddings. |
| Default CI OCR | Disabled. |
| Scanned PDF OCR | Unavailable without page rasterization. |
| Product Q&A refusal | Implemented as a contract, but unsupported questions are still answered when retrieval returns a chunk scoring at least 0.35. |

Other limitations:

- Identity consistency can pass when one required document has no extracted name.
- The field parser does not extract several gold fields.
- No frontend unit or automated browser E2E suite exists.
- No usability study was conducted.
- Prompt comparison used one local 7B model and gold source text, not OCR output, and was not re-run in the final pass.
- Evaluation ingest wrote Phase 4 procedure sources into the development database and Qdrant collection used by the running app.
- Live retrieve ranking can surface leftover UI-test reference sources ahead of the shipped policy.
- Layer B scores must not be reported as live Qdrant quality.
- Local working-tree fixes are not yet represented by the failing CI commit.

---

## 16. Failed scenarios and root-cause analysis

| Failure | Evidence | Root cause |
|---|---|---|
| Committed labelled-name overflow | CI unit tests on merge `5a0c970` | Committed `parseDocumentFields` name regex still allows `\s`, so the next label can be captured. Local working tree and Docker image use `[ \t]`. |
| Registration ID, courses, proficiency not extracted | Extraction eval recall 0.0% | Parser does not implement those fields |
| Poor / rotated OCR rejected | 3 LOW_CONFIDENCE samples | Confidence below 0.65; names and other fields then remain null |
| Scanned PDF extraction failed | TRN-EDGE-SCANPDF-01 | Pages are not rasterized before Tesseract |
| Product classification n/a | Extraction eval | `AiService.executeOperation` returns `STUB_NOT_EXECUTED` |
| APP-NONAME overall PASSED | Verification eval | `TRN-EVAL-NONAME-01` has no student name. Identity consistency collects only extracted names, so agreeing degree and language names plus dates of birth can still produce `PASSED` |
| Insufficient-evidence Q&A 0.0% | RAG eval, database test, E2E, Compose probe | Fallback answer path returns a retrieved chunk when score ≥ 0.35 instead of refusing |
| Live GPA question cited the wrong procedure | RAG eval HTTP Q&A | Live retrieval ranked `Phase 4 RAG Eval Resubmission Procedure` first for a GPA-requirement question |
| Live retrieve first hit is a UI-test source | Compose retrieve probe | Development Qdrant collection contains leftover and evaluation sources in addition to the shipped policy |
| Jest / CI HTTP verify and Q&A 503 | E2E logs, `.env.test` | Stub embedding provider throws 503 |
| CI backend tests failed | GitHub Actions | Unit job stops at the two committed field-parser assertions |
| Prompted verification inaccurate | Prompt comparison | Local model often emitted FAIL, NEEDS_REVIEW, or UNKNOWN instead of the scenario gold status |

---

## 17. Recommended improvements

1. Commit and CI-verify the labelled-name parser change that already passes locally.
2. Add parser support for registration/certificate IDs, course rows, and proficiency level, or stop scoring unimplemented fields as product extraction capability.
3. Rasterize scanned PDF pages before local OCR, and keep low-confidence results as honest `LOW_CONFIDENCE`.
4. Make identity consistency return `NEEDS_REVIEW` when a required document has no extracted applicant name.
5. Make Q&A refuse when the question is outside retrieved admissions evidence, including housing, scholarship, and visa questions.
6. Keep default CI offline, and keep a separately labelled live-embedding evaluation for the Compose local provider and any later OpenAI-compatible provider.
7. Implement live `AiService.executeOperation` before treating prompt comparison as product classification quality.
8. Keep production prompts at 1.0.0 until a larger evaluation confirms any candidate change.
9. Isolate evaluation and UI-test reference sources from the development knowledge base used for reviewer retrieval.
10. Add browser E2E coverage for submission, status, review, correction, and resubmission.
11. Record wall-clock duration in future extraction evaluation reports.
12. Run a moderated usability study; do not treat this report as user-acceptance evidence.
13. Keep `docs/testing.md` aligned with the current local suite result of 134 passed and 2 failed.

---

## 18. Conclusion

Phase 4 produced a synthetic academic dataset, measured OCR/extraction results, Layer B verification and RAG evaluations, a completed A/B/C prompt comparison, expanded automated tests, CI jobs that execute those tests, and a live local-embedding probe of the running Compose services.

The academic workflow is functionally present: registration, upload, status tracking, extraction failure handling, advisory verification, correction, document request, resubmission, decision, audit, and grounded completeness Q&A all have passing evidence. The current local working-tree suite is **134 passed / 2 failed / 0 skipped**. CI on the merged commit is **not green**.

The main unfinished product contract is unsupported-question refusal. Product classification remains unmeasured because the AI service is stubbed. OpenAI-compatible embeddings remain unconfigured. Default Jest and CI still use stub embeddings. Local Compose verification, ingest, retrieve, and Q&A HTTP paths returned success with local lexical embeddings, while Layer B remained the scoring path for accuracy metrics. No usability study was completed.

Member 1 Phase 4 evaluation documentation is complete as a measured record. Phase 4 is not fully closed while the two failing Q&A assertions, stubbed product LLM, CI failure on the committed parser, and live-provider gaps remain.

---

## Artifact index

| Artifact | Path |
|---|---|
| Extraction summary | `reports/phase-4/extraction-classification-summary.md` |
| Verification summary | `reports/phase-4/verification-accuracy-summary.md` |
| RAG summary | `reports/phase-4/rag-evaluation/rag-evaluation-summary.md` |
| Prompt comparison | `reports/phase-4/prompt-comparison/` |
| Automated testing record | `reports/phase-4/automated-testing-results.md` |
| Dataset labels | `backend/tests/fixtures/phase-4/ground-truth/labels.json` |
| CI workflow | `.github/workflows/ci.yml` |
| Planning set | `docs/phase-4/` |
