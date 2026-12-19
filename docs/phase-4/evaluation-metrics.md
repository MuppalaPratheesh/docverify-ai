# Phase 4 Evaluation Metrics — DocVerify AI (Member 1)

This document defines functional and AI-quality metrics for Member 1 stories US-01 through US-10. Every metric includes a formula, the evidence source, and the condition under which the metric may be reported.

**No metric values are published here.** A percentage may be written into a Phase 4 results record only after the corresponding procedure in [`evaluation-plan.md`](evaluation-plan.md) has been executed and the numerator and denominator have been counted.

Gold labels: `backend/evaluation/gold-labels.v1.json`  
Configuration: `backend/evaluation/phase4.config.json`

---

## 1. Reporting rules

1. Report `numerator / denominator` together with any rate.
2. If the denominator is 0, report `not applicable`, never `100%` or `0%`.
3. Keep Layer B (offline / fake embeddings) separate from Layer C (live embeddings + Qdrant).
4. Keep stub LLM metadata separate from any future live-model run.
5. Use synthetic data only.
6. A Jest assertion pass is functional evidence. It is not an accuracy percentage unless the metric definition below says so.

Notation:

- \(N\) = number of evaluated items
- \(TP, FP, TN, FN\) = confusion counts against gold labels
- Rate \(= \frac{\text{successes}}{N}\)

---

## 2. Functional metrics

### F1. Registration success rate (US-01)

\[
F1 = \frac{\text{valid registrations that create an APPLICANT and set a session cookie}}{\text{valid registration attempts}}
\]

Evidence: `backend/tests/integration/auth.integration.test.ts`, `POST /api/auth/register`.

Also record rejection counts for duplicate email (`409`), weak password (`400`), and client-supplied `role` (`400`).

### F2. Authentication integrity (US-01, US-09)

\[
F2 = \frac{\text{login/logout/me cases matching expected status and omitting passwordHash}}{\text{auth cases executed}}
\]

Evidence: auth integration tests and password unit tests.

### F3. Authorised upload acceptance (US-02)

\[
F3 = \frac{\text{PDF/JPEG/PNG uploads accepted for DRAFT or NEEDS\_INFORMATION}}{\text{valid upload attempts}}
\]

Also record:

\[
F3_{reject} = \frac{\text{disallowed or signature-mismatched uploads rejected}}{\text{invalid upload attempts}}
\]

Evidence: `applications.integration.test.ts`, `fileValidation.test.ts`.

### F4. Status-transition correctness (US-03, US-07)

\[
F4 = \frac{\text{observed transitions matching the allowed map}}{\text{attempted transitions}}
\]

Allowed map used by the product:

| From | Event | To |
|---|---|---|
| `DRAFT` | submit with ≥1 active document | `SUBMITTED` |
| `SUBMITTED` | reviewer opens application | `UNDER_REVIEW` |
| reviewable status | document request | `NEEDS_INFORMATION` |
| `NEEDS_INFORMATION` | applicant replacement / later review | remains reviewable until decision |
| reviewable status | `APPROVED` or `REJECTED` | `COMPLETED` |

Illegal transitions must fail. Evidence: `applicationStatus.test.ts`, reviewer/application integration tests, applicant status badge on `/applications/:id`.

### F5. Ownership and RBAC denial rate (US-09)

\[
F5 = \frac{\text{cross-role or cross-owner calls that return 401/403/404 as specified}}{\text{unauthorised calls attempted}}
\]

Evidence: `roleAuthorization.test.ts`, `applicationOwnership.test.ts`, integration denial cases.

### F6. Document-request completion (US-07)

\[
F6 = \frac{\text{requests that become OPEN, move the application to NEEDS\_INFORMATION, and can be resolved by replacement upload}}{\text{valid request attempts}}
\]

Evidence: `reviewer.integration.test.ts`.

### F7. Human decision integrity (US-06)

\[
F7 = \frac{\text{decisions stored with reviewer id, timestamp, and required justification rules}}{\text{decision attempts}}
\]

Rules:

- `overrideAction = OVERRIDDEN_AI` requires `overrideReason` of at least 5 characters.
- A decision linked to a verification report requires a comment justification.
- Completed applications reject further decisions.

Evidence: `reviewDecisionValidation.test.ts`, `reviewerVerificationWorkflow.test.ts`, `structuredJsonValidation.test.ts`.

### F8. Correction preservation (US-06)

\[
F8 = \frac{\text{corrections that store correctedValue, reason, reviewer, and originalAiValue}}{\text{corrections submitted}}
\]

Evidence: `reviewerVerificationWorkflow.test.ts`, table `reviewer_corrections`.

### F9. Audit and AI-record completeness (US-09)

For each evaluated action in the set  
`{register, login, upload, extract, ingest, verify, correct, decide, ask-question, role-change}`:

\[
F9 = \frac{\text{actions that wrote the expected AuditLog and, where applicable, the AI record}}{\text{actions executed}}
\]

AI records:

| Action | Record |
|---|---|
| extract | `DocumentExtraction` (`status`, `method`, `extractedText` or `failureReason`) |
| verify | `VerificationReport` (`checks`, `modelName`, `promptName`, `promptVersion`, `authenticityClaimed`, `autoDecisionApplied`) |
| correct | `ReviewerCorrection` |
| ask-question | `ReviewerQuestionLog` (`question`, `answer`, `insufficientEvidence`, `retrievedSourceIds`, `citations`, prompt metadata, `createdAt`) |

### F10. Admin catalog control (US-08)

\[
F10 = \frac{\text{admin create/update operations on document types, verification rules, and reference sources that persist and deny non-admins}}{\text{admin catalog operations attempted}}
\]

Current automated evidence covers document types, users, dashboard, and admin denial. Verification-rule and reference-source HTTP coverage is a documented gap; until those API tests exist, F10 for those resources is measured by a recorded manual API run, not by Jest.

---

## 3. Extraction and classification metrics (US-04)

### A1. Extraction outcome accuracy

Gold labels assign each fixture one expected status: `COMPLETED`, `LOW_CONFIDENCE`, or `FAILED`.

\[
A1 = \frac{\text{fixtures whose stored ExtractionStatus equals the gold status}}{N_{\text{extraction fixtures}}}
\]

Digital PDF fixtures with embedded text are expected `COMPLETED` with method `PDF_EMBEDDED_TEXT`. Corrupt, empty, unreadable, MIME-mismatched, and unsupported-type fixtures are expected `FAILED` with `extractedText = null`. OCR below `OCR_MIN_CONFIDENCE` (default `0.65`) is expected `LOW_CONFIDENCE`.

Evidence: `documentExtraction.test.ts`, `GET /api/documents/:id/extraction`.

### A2. Failure honesty

\[
A2 = \frac{\text{FAILED outcomes that store a failureReason and do not invent extractedText}}{N_{\text{FAILED fixtures}}}
\]

Target for acceptance of the extractor contract: every observed failure in the gold failure set must satisfy A2. This is a contract metric, not a model-quality score.

### A3. Declared-type handling

The product classifies a document by the `documentTypeId` chosen at upload. Extraction accepts `DEGREE_CERTIFICATE`, `TRANSCRIPT`, and `LANGUAGE_CERTIFICATE`.

\[
A3 = \frac{\text{uploads whose extraction used the declared supported type, or FAILED for an unsupported type}}{N}
\]

A separate future metric, **A3-LLM**, may score `document-classification` prompt output against gold `predictedDocumentType`. A3-LLM is **not measurable** while runtime classification uses the declared type and the LLM is not executed.

### A4. Field exact-match rate (transcripts and language certificates)

For each labelled field \(f\) on a gold document:

\[
A4_f = \frac{\text{documents where parseDocumentFields}(text)[f] \text{ equals the gold value, treating gold null as expected null}}{N_f}
\]

Transcript fields: `applicantName`, `dateOfBirth`, `institutionName`, `gpa`.  
Language-certificate fields: `applicantName`, `dateOfBirth`, `languageTestName`, `languageScore`, `issueDate`.  
Degree fields used by verification: `applicantName`, `dateOfBirth`, `degreeTitle`, `institutionName`.

Normalisation before compare:

- names: `normalizePersonName`
- dates: ISO `YYYY-MM-DD` after `normalizeDateString`
- GPA / scores: numeric equality

Micro-average:

\[
A4 = \frac{\sum_f \text{matches}_f}{\sum_f N_f}
\]

There is currently no dedicated `fieldParser` unit suite. A4 must be computed from a recorded parser run against the gold text; it must not be inferred from verification tests alone.

### A5. OCR confidence threshold behaviour

\[
A5 = \frac{\text{OCR fixtures whose status is LOW\_CONFIDENCE iff confidence < OCR\_MIN\_CONFIDENCE}}{N_{\text{OCR fixtures with numeric confidence}}}
\]

CI sets `OCR_ADAPTER=disabled`. A5 for live Tesseract requires a local binary and is outside default CI.

---

## 4. RAG metrics (US-08, US-05, US-10)

### R1. Ingestion completeness

\[
R1 = \frac{\text{ingest runs that persist chunkCount > 0 KnowledgeChunk rows with matching Qdrant/in-memory point IDs}}{\text{ingest runs}}
\]

Each chunk must store `referenceSourceId`, `chunkIndex`, `content`, `locationLabel`, `charStart`, `charEnd`, and `embeddingModel`.

### R2. Retrieval Hit@k

For a gold query with a labelled relevant section title or excerpt:

\[
R2@k = \frac{\text{queries where at least one of the top-}k\text{ chunks matches the gold section or required phrase}}{N_{\text{queries}}}
\]

Default evaluation uses \(k = 5\), matching the README retrieval example. Layer B uses the deterministic fake embedder. Layer C uses the configured live embedding model. Report the two Hit@k values separately.

### R3. Retrieval metadata completeness

\[
R3 = \frac{\text{returned chunks that include sourceTitle, sourceVersion, effectiveDate, locationLabel, excerpt/content, and score}}{\text{returned chunks}}
\]

### R4. Re-ingestion replacement

\[
R4 = \frac{\text{re-ingest operations that remove prior chunks/vectors for the same referenceSourceId before inserting the new set}}{\text{re-ingest operations}}
\]

Evidence: `ragKnowledgeBase.test.ts`.

### R5. Admin-only ingest

\[
R5 = \frac{\text{non-admin ingest attempts rejected}}{\text{non-admin ingest attempts}}
\]

---

## 5. Verification-report metrics (US-05)

Checks implemented by `ragVerificationService`:

1. `required-document-completeness`
2. `applicant-identity-consistency`
3. `language-score-requirement`
4. `language-certificate-validity`
5. `academic-requirements`

Statuses: `PASSED`, `FAILED`, `NEEDS_REVIEW`, `UNKNOWN`.

### V1. Check-status agreement

\[
V1 = \frac{\text{checks whose status equals the gold status for that application fixture}}{N_{\text{checks}}}
\]

Score per check name as well as overall.

### V2. Citation presence on grounded checks

A check is citation-required when its explanation depends on a retrieved rule (language score, language validity, academic requirements).

\[
V2 = \frac{\text{citation-required checks that include at least one citation with chunkId, sourceTitle, sourceVersion, locationLabel, and excerpt}}{N_{\text{citation-required checks}}}
\]

### V3. Source-document reference presence

\[
V3 = \frac{\text{checks that list the application documents actually used}}{N_{\text{checks}}}
\]

Each reference includes `documentId`, `documentTypeCode`, `originalFilename`, and `extractionStatus`.

### V4. Advisory safety

\[
V4 = \frac{\text{verification runs with authenticityClaimed = false, autoDecisionApplied = false, and unchanged Application.status}}{N_{\text{verification runs}}}
\]

Any auto-approval, auto-rejection, or authenticity claim is a hard failure.

### V5. Prompt and model metadata

\[
V5 = \frac{\text{reports storing non-empty modelName, promptName, promptVersion}}{N_{\text{reports}}}
\]

Current expected prompt: `admission-requirement-verification` @ `1.0.0`.

### V6. Insufficient-evidence handling in verification

When a required extracted field or retrieved rule is missing, the check must be `UNKNOWN` or `NEEDS_REVIEW` rather than `PASSED`.

\[
V6 = \frac{\text{gold insufficient-evidence checks that are not PASSED}}{N_{\text{gold insufficient-evidence checks}}}
\]

---

## 6. Reviewer correction and override metrics (US-06)

These reuse F7 and F8, plus:

### C1. Override auditability

\[
C1 = \frac{\text{OVERRIDDEN\_AI decisions that persist overrideReason, optional verificationReportId, aiSuggestedStatus, and an audit row}}{N_{\text{override decisions}}}
\]

### C2. Original-value retention

\[
C2 = \frac{\text{corrections whose originalAiValue remains readable after correctedValue is stored}}{N_{\text{corrections}}}
\]

---

## 7. Question-answering metrics (US-10)

### Q1. Grounded-answer citation rate

For gold questions labelled `insufficientEvidence = false`:

\[
Q1 = \frac{\text{answers that return insufficientEvidence = false and at least one citation}}{N_{\text{grounded questions}}}
\]

Citations are either `KNOWLEDGE_BASE` (chunk + source metadata) or `APPLICATION_DOCUMENT` (document id, type, excerpt).

### Q2. Insufficient-evidence refusal rate

For gold questions labelled `insufficientEvidence = true`:

\[
Q2 = \frac{\text{answers with insufficientEvidence = true and no fabricated application fact}}{N_{\text{ungrounded questions}}}
\]

### Q3. Answer-source grounding

\[
Q3 = \frac{\text{factual claims in the answer that appear in extracted application text, latest checks, or retrieved chunks}}{N_{\text{factual claims reviewed}}}
\]

Q3 is a manual or scripted claim-check against the stored answer and citations. Until a claim inventory is recorded, report Q1 and Q2 only.

### Q4. Q&A log completeness

\[
Q4 = \frac{\text{asked questions stored with question, retrievedSourceIds, modelName, promptName, promptVersion, answer, createdAt}}{N_{\text{asked questions}}}
\]

Current expected prompt: `reviewer-question-answering` @ `1.0.0`.

### Q5. Reviewer-only access

\[
Q5 = \frac{\text{applicant Q\&A calls rejected with 403}}{N_{\text{applicant Q\&A calls}}}
\]

---

## 8. Prompt-contract metrics

### P1. Template validity

\[
P1 = \frac{\text{prompt files that load and pass schema + semver validation}}{5}
\]

### P2. Render completeness

\[
P2 = \frac{\text{templates that render when all requiredVariables are supplied and reject a missing variable}}{5}
\]

### P3. JSON contract validity (live-model only)

\[
P3 = \frac{\text{model outputs that parse as JSON and contain the template keys}}{N_{\text{model outputs}}}
\]

P3 is not applicable while `executeOperation()` returns `STUB_NOT_EXECUTED`.

### P4. Secret non-disclosure

\[
P4 = 1 \text{ if getSafeConfig() omits the API key, else } 0
\]

---

## 9. Mapping metrics to user stories

| Story | Primary metrics |
|---|---|
| US-01 | F1, F2 |
| US-02 | F3, F3_reject |
| US-03 | F4 |
| US-04 | A1, A2, A3, A4, A5 |
| US-05 | V1–V6, R2, R3 |
| US-06 | F7, F8, C1, C2 |
| US-07 | F6, F4 |
| US-08 | F10, R1–R5 |
| US-09 | F5, F9, P4 |
| US-10 | Q1–Q5 |

Prompt metrics P1–P3 apply to US-04, US-05, and US-10.

---

## 10. Acceptance thresholds

Thresholds below are **gates for a future measured run**. They are not claims that the current system has already achieved them.

| Metric | Gate for a recorded run | Notes |
|---|---|---|
| F1–F9 | 100% of executed automated cases | Existing Jest suite is the functional gate |
| A2 | 100% of gold failure fixtures | Extractor must not invent text |
| V4 | 100% of verification runs | Advisory safety is mandatory |
| V2 | 100% of citation-required checks in the gold set | Grounding requirement |
| Q2 | 100% of gold ungrounded questions | Must refuse rather than guess |
| Q4, V5, F8, C2 | 100% of evaluated records | Traceability requirement |
| A4, V1, R2, Q1, Q3 | Report measured values; no numeric target is asserted in this document | Set a target only after a baseline run exists |
| P3 | Not applicable until live prompt execution exists | Do not score stub output as model quality |

---

## 11. Known limitations affecting metrics

- Fake embeddings measure lexical overlap in unit tests; they do not measure live semantic retrieval quality.
- Stub embeddings make Layer C ingest/retrieve fail with 503 until a live provider is configured.
- OCR metrics that need Tesseract cannot be collected in default CI.
- Classification and LLM field-extraction quality cannot be scored until those prompts are executed.
- `docs/testing.md` still reports an older Phase 2 suite size (67 cases). Phase 4 counts must come from the current Jest run, not from that historical figure.
- Manual Q3 claim review is required before publishing a groundedness percentage.
