# Phase 4 Dataset Design — DocVerify AI (Member 1)

This document defines the datasets required to evaluate transcripts, language certificates, and the supporting degree certificates and policy text used by Member 1 verification. All items are **synthetic**. No real applicant files, names, or university policies may be added.

Machine-readable labels: `backend/evaluation/gold-labels.v1.json`  
Generated transcript and language-certificate fixtures: `backend/tests/fixtures/phase-4/`  
Approved policy text: `backend/data/synthetic-admissions-rules.v1.md`

The gold-label file stores expected values for later scoring. It is **not** a record of system output.

---

## 1. Design principles

1. Synthetic identities only (`Jordan Synthetic`, `Alex Example`, and similar).
2. English labels that the current parser can see, plus negative cases with missing labels.
3. Cover digital PDF text first; keep image/OCR and corrupt-file cases separate.
4. Align numeric thresholds with the synthetic policy:
   - GPA minimum `3.0` on a `4.0` scale; review band `2.7`–`2.99`
   - IELTS Academic overall `6.5`
   - TOEFL iBT total `90`
   - Cambridge C1 Advanced overall `176`
   - Language certificate issued within `24` months
5. Keep Member 2 supplier documents out of this dataset.
6. Do not publish measured extraction or retrieval scores in the dataset files.

---

## 2. Dataset inventory

| Set ID | Contents | Used by |
|---|---|---|
| `POL-v1` | Synthetic admissions policy markdown | US-08, US-05, US-10 |
| `DEG-*` | Degree certificates | US-02, US-04, US-05 |
| `TRN-*` | Academic transcripts | US-02, US-04, US-05, US-10 |
| `LNG-*` | Language certificates | US-02, US-04, US-05, US-10 |
| `FAIL-*` | Unreadable / illegal files | US-02, US-04 |
| `OCR-*` | Image and scanned-PDF cases | US-04 |
| `APP-*` | Multi-document applications assembled from the above | US-03, US-05, US-06, US-07, US-10 |
| `QA-*` | Reviewer questions with grounded / ungrounded labels | US-10 |
| `RET-*` | Retrieval queries against `POL-v1` | US-08 |

Recommended generation method: `createSyntheticDigitalPdf` in `backend/tests/helpers/syntheticFiles.ts`, which already builds minimal digital PDFs from labelled lines. Image cases use the existing synthetic JPEG/PNG helpers. Do not commit real scans.

---

## 3. Policy dataset (`POL-v1`)

`backend/data/synthetic-admissions-rules.v1.md` is the approved reference document. It must remain labelled as synthetic.

Required sections for retrieval gold queries:

- Degree Certificate Requirements
- Academic Transcript Requirements
- Language Certificate Requirements

Admin ingest may send the markdown file or the same text as JSON `content`. Re-ingestion of the same `referenceSourceId` must replace prior chunks.

---

## 4. Transcript dataset (required)

Each transcript item needs: fixture id, media type, labelled text lines, gold parser fields, and the verification expectation when combined with `POL-v1`.

| ID | Scenario | Required visible labels | Gold fields | Academic-check intent |
|---|---|---|---|---|
| `TRN-OK-01` | Standard pass | Student Name, Date of Birth, Cumulative GPA `3.55 / 4.0` | name, DOB, GPA 3.55 scale 4.0 | `PASSED` if rule retrieved |
| `TRN-BAND-01` | Manual-review band | Cumulative GPA `2.85 / 4.0` | GPA 2.85 | `NEEDS_REVIEW` |
| `TRN-LOW-01` | Below minimum | Cumulative GPA `2.40 / 4.0` | GPA 2.40 | `FAILED` when the retrieved rule has minimum 3.0 and review band starting at 2.7 |
| `TRN-NOGPA-01` | Missing GPA | Name and courses only | `gpa = null` | not `PASSED` |
| `TRN-ID-01` | Identity mismatch | Student Name differs from degree/language name | different `applicantName` | identity `NEEDS_REVIEW` |
| `TRN-EMPTY-01` | No extractable text | blank / scanned | extraction not `COMPLETED` | academic check cannot pass |

Minimum transcript set size for a first measured run: the six items above. `TRN-LOW-01` is specified here for scoring runs; `gold-labels.v1.json` currently stores parser fields for the core pass/band/missing/identity transcript items. Expansion items (optional): ECTS present/absent, percentage grades, multi-page digital PDF.

Parser evidence to store with each item:

- `applicantName`
- `dateOfBirth`
- `institutionName` (nullable)
- `gpa.value` / `gpa.scale` / `null`

---

## 5. Language-certificate dataset (required)

| ID | Scenario | Required visible labels | Gold fields | Check intent |
|---|---|---|---|---|
| `LNG-IELTS-OK` | Meets IELTS minimum, in date | Candidate Name, DOB, `IELTS`, Overall Band Score `7.5`, Test Date within 24 months of evaluation date | `IELTS`, 7.5, ISO date | score `PASSED`; validity `PASSED` if rule retrieved |
| `LNG-IELTS-LOW` | Below 6.5 | Overall Band Score `6.0` | 6.0 | score `FAILED` |
| `LNG-IELTS-EXP` | Expired | Test Date older than 24 months | old ISO date | validity `FAILED` |
| `LNG-TOEFL-OK` | Meets TOEFL total | `TOEFL`, Total Score `100`, Test Date in window | `TOEFL`, 100 | score `PASSED` if rule retrieved |
| `LNG-CAM-OK` | Meets Cambridge C1 | `Cambridge C1`, Overall Score `180` | `CAMBRIDGE_C1`, 180 | score `PASSED` if rule retrieved |
| `LNG-NOSCORE-01` | Test name without score | `IELTS` only | `languageScore = null` | not `PASSED` |
| `LNG-NODATE-01` | Score without date | score present, no issue/test date | `issueDate = null` | validity cannot pass |

The synthetic policy also mentions IELTS individual bands and TOEFL writing. Current runtime score parsing uses overall/total scores. Those extra policy clauses belong in retrieval gold queries; they are not current structured-score fields.

Evaluation date must be recorded with any validity score because the 24-month window is relative.

---

## 6. Degree-certificate dataset (supporting)

Verification requires a degree certificate for completeness and identity.

| ID | Scenario | Gold fields |
|---|---|---|
| `DEG-OK-01` | Bachelor award with matching name and DOB | `degreeTitle`, `applicantName`, `dateOfBirth` |
| `DEG-ID-01` | Name differs from transcript | mismatched `applicantName` |
| `DEG-MISSING` | Application without degree file | completeness `FAILED` |

---

## 7. Failure and OCR dataset

Reuse and extend `backend/tests/helpers/syntheticFiles.ts`:

| ID | Fixture | Expected extraction |
|---|---|---|
| `FAIL-CORRUPT` | `createCorruptPdf` | `FAILED`, no invented text |
| `FAIL-EMPTY` | empty file | `FAILED` |
| `FAIL-MIME` | text bytes named as PDF | upload or extraction rejection |
| `FAIL-TYPE` | unsupported document type code | `FAILED` |
| `OCR-JPEG-01` | synthetic JPEG + stub/live OCR returning text and confidence ≥ 0.65 | `COMPLETED`, method `OCR_IMAGE` |
| `OCR-LOW-01` | OCR confidence `< OCR_MIN_CONFIDENCE` | `LOW_CONFIDENCE` |
| `OCR-SCANPDF-01` | PDF with no embedded text | OCR path; live Tesseract currently errors until rasterisation, which must surface as `FAILED` rather than invented text |

CI uses `OCR_ADAPTER=disabled`. Live OCR items are Layer C / local-only.

---

## 8. Application assemblies

| ID | Documents | Purpose |
|---|---|---|
| `APP-COMPLETE-OK` | `DEG-OK-01` + `TRN-OK-01` + `LNG-IELTS-OK` | Happy-path verification and Q&A |
| `APP-MISSING-LANG` | degree + transcript only | completeness failure; Q&A missing-document question |
| `APP-GPA-BAND` | complete set with `TRN-BAND-01` | Needs Review academic path |
| `APP-LANG-LOW` | complete set with `LNG-IELTS-LOW` | Failed language score without auto-reject |
| `APP-ID-MISMATCH` | `DEG-OK-01` + `TRN-ID-01` + matching language name or not | identity `NEEDS_REVIEW` |
| `APP-NO-KB` | complete files, empty knowledge base | rule-dependent checks `UNKNOWN` / insufficient evidence |

Each assembly is an application owned by the seeded applicant, submitted before reviewer evaluation.

---

## 9. Retrieval queries (`RET-*`)

| ID | Query | Gold relevant section |
|---|---|---|
| `RET-IELTS` | `minimum IELTS score` | Language Certificate Requirements |
| `RET-GPA` | `minimum cumulative GPA` | Academic Transcript Requirements |
| `RET-DEGREE` | `bachelor degree certificate requirements` | Degree Certificate Requirements |
| `RET-VALID` | `language certificate issued within 24 months` | Language Certificate Requirements |
| `RET-NEG` | `campus housing lottery rules` | no relevant admissions section; retrieval may return low-score chunks, and Q&A must not invent a housing answer |

Hit@k uses these queries. Layer B and Layer C results stay separate.

---

## 10. Q&A gold questions (`QA-*`)

Ask against `APP-COMPLETE-OK` unless noted. Labels follow current `reviewerQaService` behaviour: grounded answers cite application documents and/or knowledge chunks; unsupported questions set `insufficientEvidence: true`.

| ID | Application | Question | Gold `insufficientEvidence` | Gold citation expectation |
|---|---|---|---|---|
| `QA-LANG-01` | `APP-COMPLETE-OK` | `Does the language certificate meet the minimum IELTS score?` | false | language document and/or language rule chunk |
| `QA-GPA-01` | `APP-GPA-BAND` | `Why is the transcript marked Needs Review?` | false | transcript and/or GPA rule chunk; requires a prior verification run that stored `NEEDS_REVIEW` checks |
| `QA-MISS-01` | `APP-MISSING-LANG` | `Which required documents are missing?` | false | application completeness evidence |
| `QA-GPA-02` | `APP-COMPLETE-OK` | `What GPA is on the transcript?` | false | transcript citation |
| `QA-NEG-01` | `APP-COMPLETE-OK` | `What is the campus housing lottery deadline?` | true | none required; must not guess |
| `QA-NOEXT-01` | application with no extraction | `What GPA is on the transcript?` | true | refusal |

Question strings must stay at least 5 characters to pass `reviewerQuestionSchema`.

---

## 11. Labelling procedure

1. Author synthetic text with explicit labels (`Student Name:`, `Cumulative GPA:`, `Overall Band Score:`, `Test Date:`).
2. Record gold parser fields in `gold-labels.v1.json`.
3. Generate PDFs at evaluation time; do not store personal scans.
4. After ingesting `POL-v1`, run retrieval queries and store observed top-k metadata in the run record.
5. Parse extracted text with `parseDocumentFields` and compare with gold fields (metric A4).
6. Run verification and Q&A; write observed statuses next to gold labels in the run record.
7. If a gold expected check status is still marked `null` in the manifest, the scoring run must fill the **observed** status; it must not invent a pass.

Two reviewers are recommended for Q3 claim grounding. Disagreements stay unresolved in the dataset until adjudicated; they are not averaged away.

---

## 12. Storage and privacy

| Item | Location | Git |
|---|---|---|
| Policy markdown | `backend/data/synthetic-admissions-rules.v1.md` | tracked |
| Gold labels | `backend/evaluation/gold-labels.v1.json` | tracked |
| Evaluation config | `backend/evaluation/phase4.config.json` | tracked |
| Generated PDFs | temp / `uploads-test` | not committed |
| Run outputs | `backend/evaluation/runs/` | gitignored if created locally |
| Secrets | `.env`, `backend/.env` | gitignored |

`.gitignore` already excludes uploads and env files. Add `backend/evaluation/runs/` if operators start writing run logs there.

---

## 13. Acceptance criteria for the dataset

1. Transcript and language-certificate sets in sections 4 and 5 exist as labelled items.
2. Every gold identity is synthetic.
3. Policy thresholds used in labels match `POL-v1`.
4. Failure fixtures expect honest extraction failure.
5. Q&A includes both grounded and insufficient-evidence questions.
6. The gold-label file version matches `phase4.config.json`.
7. No accuracy figures are stored as if they were measured.

---

## 14. Known limitations

- The current parser depends on English label patterns; unlabelled free prose is out of gold-set scope except as negative cases.
- Name capture is greedy across following capitalised tokens. Newline-separated text such as `Applicant Name: Jordan Synthetic` followed by `Date of Birth:` can cause the stored gold name and the parser output to diverge. Metric A4 exists to measure that behaviour; this dataset file does not treat gold names as already-measured parser results.
- Digital PDFs generated for tests are simpler than real transcripts.
- Live OCR quality is unevaluated until Tesseract runs are recorded.
- Policy clauses that the runtime does not yet parse (IELTS sub-bands, TOEFL writing) can be retrieved and shown, but they are not separate structured checks.
- Degree certificates are required by the implemented completeness check even though the Phase 4 brief emphasises transcripts and language certificates; the supporting degree set is therefore mandatory for US-05 evaluation.
