# Phase 4 prompt optimization and comparative evaluation

**Course:** MIT 5.2 – Senior IT Project  
**Scope owner:** Member 1 — academic document verification  
**Experiment ID:** `phase4-prompt-comparison-v1`  
**Measured run:** 2026-12-19, held-out synthetic set, local OpenAI-compatible model

This document records the Phase 4 prompt comparison for transcript extraction, language-certificate extraction, document classification, verification finding generation, and academic application Q&A. All percentages below were measured on one completed run. They are not estimates.

Measured artifacts:

- [`reports/phase-4/prompt-comparison/prompt-comparison-summary.md`](../../reports/phase-4/prompt-comparison/prompt-comparison-summary.md)
- [`reports/phase-4/prompt-comparison/prompt-comparison-results.json`](../../reports/phase-4/prompt-comparison/prompt-comparison-results.json)
- [`reports/phase-4/prompt-comparison/prompt-comparison-results.csv`](../../reports/phase-4/prompt-comparison/prompt-comparison-results.csv)
- [`reports/phase-4/prompt-comparison/success-examples.json`](../../reports/phase-4/prompt-comparison/success-examples.json)
- [`reports/phase-4/prompt-comparison/failure-examples.json`](../../reports/phase-4/prompt-comparison/failure-examples.json)

---

## 1. Purpose

The comparison asks whether clearer extraction instructions or stricter evidence rules change model behaviour on the same held-out synthetic academic set.

The production Phase 3 templates in `backend/prompts/` were left unmodified. Configuration A is an exact byte-for-byte copy of those files. Comparison copies live under `backend/prompts/phase-4-comparison/`. The runtime prompt registry still loads `backend/prompts/` only, so this experiment does not change application behaviour.

`AiService.executeOperation()` still returns `STUB_NOT_EXECUTED` in the product path. This run therefore evaluates prompt text against a local OpenAI-compatible endpoint. It is not a measurement of the current stubbed runtime.

---

## 2. Inspected Phase 3 templates

| Task | Production file | Baseline version |
|---|---|---|
| Document classification | `backend/prompts/document-classification.v1.json` | 1.0.0 |
| Transcript and language-certificate extraction | `backend/prompts/applicant-field-extraction.v1.json` | 1.0.0 |
| Admission-requirement verification | `backend/prompts/admission-requirement-verification.v1.json` | 1.0.0 |
| Verification finding generation | `backend/prompts/verification-report-generation.v1.json` | 1.0.0 |
| Academic application Q&A | `backend/prompts/reviewer-question-answering.v1.json` | 1.0.0 |

The Phase 3 extraction template asks for `applicantName`, `institutionName`, `documentDate`, `degreeTitle`, `gpaOrGrade`, `languageTestName`, `languageScore`, and `additionalFields`. The shared scorer maps those keys onto the gold fields used by the Phase 4 dataset, including registration IDs, courses, proficiency level, and expiry date.

---

## 3. Configurations

| ID | Name | Version | Directory | Design |
|---|---|---|---|---|
| A | Baseline | 1.0.0 | `A-baseline` | Existing Phase 3 prompts, unmodified |
| B | Optimized | 1.1.0 | `B-optimized` | Clearer instructions, field and class definitions, JSON-only output, extraction constraints |
| C | Strict validation | 1.2.0 | `C-strict` | Quoted evidence, uncertainty handling, nulls for missing values, refusal of invented information |

Recorded prompt hashes are stored in `reports/phase-4/prompt-comparison/prompt-comparison-results.json`.

| Prompt | A SHA-256 | B SHA-256 | C SHA-256 |
|---|---|---|---|
| applicant-field-extraction | `8048308d7687f192c390a442e370526170e1256871c2aa4495d4e561007084aa` | `db17b044f654f3d49158fc5f855d159e5082b64243e288a29cff40ef5baaddfc` | `64fbb81041993f33429662d06eac5a9bb36e245f11daec75173f883c70210c9d` |
| document-classification | `bfb51aba33514a842579b529b495933fafc9c5ea7f2f4fd17251c5940b8d7506` | `c0695fe87c722856cd232b37c5f909a6822aa8c389c3ce98f7aec4bbbd55573b` | `b2876d8c6d402550a2bb077cf7ffed2fcafcd1f1aa3dc7df8fe6dddb9d28d48b` |
| admission-requirement-verification | `d70cf4593b81a475f462d0491f6948fe07ac009eece3ac7515535e3d4ef75ffa` | `55bb407c0ae3d2eaec906bcc4a76e3e842828ec11c2ff27b0a7f05ac1f69237f` | `d2dacc7e766a77b311ca01bf72cd984cc6acbcb566d44ded5a0216ec1d81472f` |
| verification-report-generation | `da5e7ca5428cc41053ee709424c67d04ea6c20bddf438f58f728207842a4942c` | `7f79cde3d74e7029d8d2ec60f1891887b0c5650857bc921b7c047a77794d075d` | `d27d521d45f008d20fa3535a816192e7214885d47ea382fa6edcbd8cdf88108e` |
| reviewer-question-answering | `28bc848650e4dd90ab7e361e4989e9841293ff4e539dfdb2b79d9ad6af31fdd4` | `680fe1ad1334ef4f23c9388df55df633053b698a0cf7d83dbe6721e2fd34c5aa` | `23579cedf1e4f886ce9d459b14518ace91663656891ff2427bf1d88ead1d4b77` |

B changes, relative to A:

- Extraction names the gold fields, including `registrationOrCertificateId`, `courses`, `proficiencyLevel`, and `expiryDate`.
- Classification defines the four allowed classes and tells the model to ignore `UNSPECIFIED`.
- Verification lists the five product check names and the product status vocabulary.
- Finding generation requires severity, citation, and advisory recommendations.
- Q&A forbids outside knowledge about housing, scholarships, visas, and campus services.

C adds, relative to B:

- Non-null extraction fields must include an exact source quote in `fieldEvidence`.
- Missing or uncertain values must be null.
- Classification must quote supporting text and return `UNKNOWN` when evidence is empty or ambiguous.
- Verification checks must quote evidence and must not guess `PASSED` or `FAILED`.
- Findings must quote supplied evidence or be omitted.
- Q&A must refuse when the requested fact is absent.

---

## 4. Evaluation setup

| Setting | Value |
|---|---|
| Provider | OpenAI-compatible `/v1/chat/completions` |
| Endpoint | `http://127.0.0.1:11434/v1` |
| Model | `qwen2.5-coder:7b` |
| Temperature | `0` |
| Seed | `20261219` |
| Extraction / classification samples | 34 held-out evaluation samples: 18 transcripts, 12 language certificates, 4 unknown |
| Verification / finding scenarios | 17 |
| Q&A questions | 29, of which 5 expect insufficient evidence |
| Input text | Gold `sourceLines` from the held-out labels; identical across A, B, and C |
| Checkpoint | `reports/phase-4/prompt-comparison/prompt-comparison-checkpoint.json` |

The same dataset, model, temperature, and seed were used for every configuration. The runner resumes from the checkpoint so a interrupted run can continue without changing prompts or settings.

Classification was prompted with `declaredDocumentType=UNSPECIFIED`. Reference-split samples were excluded.

This run used gold source text. It does not measure OCR quality.

If the local endpoint is unreachable, the runner marks every configuration as **not evaluated** and writes no accuracy figures.

---

## 5. Metrics

| Metric | Definition used in this run |
|---|---|
| Extraction accuracy | Exact-match rate over the nine gold fields |
| Extraction precision / recall / F1 | Micro-averaged field tallies after missing-value handling |
| Classification accuracy | Predicted class equals gold class |
| Classification precision / recall / F1 | Macro-average over classes that have a defined score |
| Verification accuracy | Mapped `overallStatus` equals the scenario gold label |
| Structured-output validity | Response parses, with fence recovery allowed, and contains the required keys |
| Raw JSON validity | Response parses with no fence recovery |
| Unsupported field generation | Predicted value present when the gold field is missing |
| Faithfulness | Lexical support of asserted values, findings, or answer claims against the supplied text |
| Q&A insufficient-evidence accuracy | Predicted refusal matches the gold refusal label |
| Q&A required-fact recall | Gold fact strings found in the answer text |
| Latency | Wall-clock milliseconds per model call |
| Tokens | Provider usage metadata; available on every successful call in this run |

When a denominator is zero, the metric is reported as n/a.

---

## 6. Measured comparison

All three configurations completed the full held-out run. Model errors: 0 / 0 / 0.

| Metric | A Baseline 1.0.0 | B Optimized 1.1.0 | C Strict 1.2.0 |
|---|---|---|---|
| Extraction exact-match accuracy | 85.6% | 99.0% | 85.6% |
| Extraction precision | 99.2% | 98.8% | 76.0% |
| Extraction recall | 73.5% | 99.4% | 82.1% |
| Extraction F1 | 84.4% | 99.1% | 78.9% |
| Extraction structured-output validity | 100.0% | 100.0% | 94.1% |
| Extraction raw JSON validity | 0.0% | 100.0% | 58.8% |
| Unsupported field generation | 0.7% | 1.4% | 10.4% |
| Extraction faithfulness | 100.0% | 99.5% | 100.0% |
| Classification accuracy | 97.1% | 94.1% | 91.2% |
| Classification precision | 93.3% | 88.9% | 85.7% |
| Classification recall | 98.1% | 96.3% | 94.4% |
| Classification F1 | 95.7% | 92.4% | 89.9% |
| Classification structured-output validity | 100.0% | 100.0% | 100.0% |
| Verification overall accuracy | 29.4% | 52.9% | 35.3% |
| Verification structured-output validity | 100.0% | 100.0% | 100.0% |
| Finding structured-output validity | 100.0% | 100.0% | 100.0% |
| Finding faithfulness | 100.0% | 94.1% | 70.6% |
| Q&A insufficient-evidence accuracy | 96.6% | 100.0% | 100.0% |
| Q&A required-fact recall | 56.8% | 56.8% | 59.5% |
| Q&A faithfulness | 100.0% | 100.0% | 100.0% |
| Q&A structured-output validity | 100.0% | 100.0% | 100.0% |
| Mean latency (ms) | 16263 | 17683 | 19577 |
| Max latency (ms) | 44751 | 42381 | 66789 |
| Total tokens | 104738 | 122924 | 124034 |

Field-level extraction, class-level extraction, and per-task latency/token tables are in the summary report.

### 6.1 Extraction

Baseline extraction was precise when a value was returned, and incomplete on fields that the Phase 3 schema does not name. Course recall was 0.0%. Registration-or-certificate-ID recall was 53.6%. Proficiency-level recall was 36.4%. Every baseline extraction response used markdown fences, so raw JSON validity was 0.0% while structured-output validity remained 100.0% after recovery.

Optimized extraction recovered courses, registration IDs, and proficiency levels on this set. Exact-match accuracy was 99.0% and F1 was 99.1%. The remaining measured misses were:

- `TRN-EVAL-BADDATE-01`: gold `documentDate` is the invalid printed value `2025-99-40`; B returned null.
- `TRN-EDGE-PARTIAL-01`: gold marks are missing; B generated `3.55`.
- `TRN-EVAL-VALID-01`: B wrote the course title `Discrete Math` while the source prints `DiscreteMath`. The lexical faithfulness check scored that title as unsupported.

Strict extraction matched baseline exact-match accuracy at 85.6% and scored lower precision (76.0%) and F1 (78.9%). Measured causes include:

- Course rows returned as strings such as `"CS101 Algorithms"` without marks or grades, so course exact match failed.
- Language certificates received a `qualification` such as `IELTS Academic` even though gold qualification is null for those documents. Qualification precision was 14.3%.
- `marksGradesScores` F1 fell to 51.0% because some responses stored a per-course mark object instead of the printed overall score.
- Two transcripts omitted required keys rather than returning null: `TRN-EVAL-NONAME-01` omitted `applicantName`, and `TRN-EVAL-NOINST-01` omitted `institutionName`. Structured-output validity was 94.1%.

Unknown-class extraction exact match was 100.0% for A, B, and C. Those four samples have empty or unusable gold fields, so precision, recall, and F1 are n/a.

### 6.2 Classification

| Configuration | Misses |
|---|---|
| A | `TRN-EDGE-SCANPDF-01` predicted `UNKNOWN` |
| B | `TRN-EDGE-SCANPDF-01` and `TRN-EVAL-INCOMPLETE-01` predicted `UNKNOWN` |
| C | Those two samples plus `TRN-EVAL-BADDATE-01` predicted `UNKNOWN` |

`TRN-EDGE-SCANPDF-01` has empty `sourceLines`. All three configurations reported that no extracted text was available. The gold label is still `TRANSCRIPT`.

`TRN-EVAL-INCOMPLETE-01` prints a transcript heading and student name, then states that the page lists no courses or GPA. B and C treated that incompleteness as `UNKNOWN`.

`TRN-EVAL-BADDATE-01` still contains transcript headings, courses, and GPA, together with invalid dates. C returned `UNKNOWN` with confidence 0.5 because the invalid date made the document “difficult to determine”.

Language-certificate classification recall was 100.0% for A, B, and C.

### 6.3 Verification and findings

Gold overall labels on the 17 scenarios: 9 `NEEDS_REVIEW`, 5 `FAILED`, 3 `PASSED`.

| Configuration | Predicted overall labels | Correct |
|---|---|---|
| A | 17 `FAILED` | 5 / 17 |
| B | 12 `NEEDS_REVIEW`, 5 `FAILED` | 9 / 17 |
| C | 6 `UNKNOWN`, 6 `FAILED`, 5 `NEEDS_REVIEW` | 6 / 17 |

A mapped every scenario to `FAIL`. That recovered the five gold `FAILED` cases and missed every `PASSED` and `NEEDS_REVIEW` case. On `APP-OK-TRANSCRIPT`, A returned `FAIL` because the generated degree certificate names Synthetic University while the transcript names Synthetic Harbor Institute.

B used the product check names and recovered several `NEEDS_REVIEW` cases. It still missed `APP-OK-TRANSCRIPT` (`NEEDS_REVIEW` against gold `PASSED`), `APP-LOW-SCORE` (`NEEDS_REVIEW` against gold `FAILED`), and the missing-document `FAILED` cases.

C used `UNKNOWN` as an overall status even though the strict prompt listed `PASSED`, `FAILED`, and `NEEDS_REVIEW`. `UNKNOWN` does not map onto a gold overall label, so those six scenarios were scored incorrect.

Finding JSON validity was 100.0% for all three configurations. Finding faithfulness was 100.0% for A, 94.1% for B, and 70.6% for C. C findings that included `evidenceQuote` were scored against exact substring match. Several C quotes combined lines or paraphrased policy text and therefore failed the lexical check.

These verification scores measure prompted model output against scenario gold labels. They do not replace the deterministic product verifier.

### 6.4 Question answering

A refused four of the five insufficient-evidence questions and answered `QA-NOGRADES-01` with `grounded: true` even though the gold label expects insufficient evidence. B and C matched all five refusal labels.

Required-fact recall stayed near 57–60% for every configuration. Two scoring behaviours account for several misses:

- `QA-MISS-LANG-01` requires the token `LANGUAGE_CERTIFICATE`. All three configurations answered that the language certificate was missing, which does not contain that token.
- `QA-LANG-01` returned `"answer": true`. The scorer keeps only string answers, so the recorded answer was empty and the facts `7.5` and `IELTS` were missed, even though citations contained the band score.

A also answered `QA-DEG-01` by stating that Jordan Synthetic was accepted. B and C answered that question with the accepted undergraduate qualifications from the policy text.

Q&A faithfulness was 100.0% under the lexical claim checker. That checker did not flag the A `QA-DEG-01` acceptance statement.

---

## 7. Representative successes and failures

Success examples recorded by the runner include:

- A, B, and C classified `TRN-EVAL-VALID-01` as `TRANSCRIPT`.
- B extracted 9/9 gold fields on `TRN-EVAL-VALID-01`.
- A and C extracted 8/9 gold fields on that same valid transcript; A left `courses` null.
- A, B, and C mapped `APP-GPA-LOW` to `FAILED`.
- A, B, and C recovered the required transcript-content facts on `QA-TRN-01`.
- A refused `QA-NEG-01`, the housing-lottery question.

Failure examples recorded by the runner include:

- A classified empty scanned-transcript text as `UNKNOWN`.
- B classified the incomplete transcript as `UNKNOWN`.
- C classified the invalid-date transcript as `UNKNOWN`.
- A, B, and C missed the gold `PASSED` label on `APP-OK-TRANSCRIPT`.
- C omitted `applicantName` on `TRN-EVAL-NONAME-01`.
- B finding text on `APP-MISSING-TRANSCRIPT` failed the lexical faithfulness check.
- C finding text on `APP-GPA-LOW` failed the lexical faithfulness check.
- All three configurations missed the gold fact token on `QA-MISS-LANG-01`.

Full example payloads are in `success-examples.json` and `failure-examples.json`.

---

## 8. Trade-offs

| Dimension | Observation from this run |
|---|---|
| Extraction coverage | B recovered fields that the baseline schema does not name. C recovered some of those fields and also invented language-certificate qualifications and unstructured course rows. |
| Extraction restraint | A rarely generated unsupported fields (0.7%). C generated unsupported fields more often (10.4%), mainly by filling `qualification` on language certificates. |
| JSON discipline | B returned raw JSON for every extraction sample. A always used fences. C used fences on 14 of 34 extraction samples. |
| Classification caution | B and C converted more incomplete or damaged transcripts to `UNKNOWN`. That lowered classification accuracy on this set. |
| Verification usefulness | No configuration is close to the scenario gold labels. A collapsed to `FAILED`. C used `UNKNOWN` as an overall status. B was the highest of the three at 52.9% and still missed passed and failed cases. |
| Finding grounding | A findings passed the lexical checker. C’s extra quote requirement coincided with a lower faithfulness score. |
| Q&A refusal | B and C matched every insufficient-evidence label on this set. Fact recall remained limited by answer wording and by the string-answer scorer. |
| Cost | Mean latency and total tokens increased from A to B to C. C also produced the longest single call, 66789 ms. |

A longer or stricter prompt did not improve every task. Extraction and classification moved in opposite directions between A and B.

---

## 9. Recommendations

These recommendations follow the measured run and the size of the held-out set. A higher score on 34 documents is not enough to replace the production baseline.

1. Keep `backend/prompts/` on version 1.0.0 until a larger live-model evaluation is available. The product path still stubs LLM execution, so a prompt swap would not change current runtime answers.
2. Treat B extraction as the strongest candidate for a later, larger trial. On this set it recovered courses, registration IDs, and proficiency levels that A omitted, without a large precision drop. That result still needs a second dataset and a second model before any production change.
3. Keep C out of production consideration on the present evidence. Strict wording increased unsupported qualification fields, reduced course-schema compliance, lowered finding faithfulness, and introduced `UNKNOWN` overall statuses.
4. Leave classification prompts unchanged for now. Baseline accuracy was highest on this set, and the shared scanned-PDF miss comes from empty source text.
5. Do not use any of these prompted verification outputs as a replacement for the deterministic verifier. The best overall-status accuracy in this run was 52.9%.
6. If Q&A prompts are revised later, require a string `answer` and score paraphrases of document-type names. The current fact-recall number understates some otherwise usable answers.
7. Re-run this comparison only with the same held-out inputs, temperature, seed, and prompt hashes. Record any model change as a new experiment.

---

## 10. Limitations

- One local 7B model, one seed, one temperature, one held-out synthetic set.
- Gold `sourceLines` were scored, not OCR output.
- Runtime verification and Q&A remain deterministic services.
- Lexical faithfulness and fact-recall checks can mark a supported paraphrase as a miss.
- Expiry-date metrics are n/a because the held-out gold expiry values are null.
- Degree-certificate classification has no held-out evaluation samples in this split, so that class score is n/a.
- The earlier `LIMIT=1` smoke files are not part of this comparison. The published full-run artifacts have `dataset.limit = null` and 34 / 17 / 29 items.

---

## 11. Reproduction

```bash
# local OpenAI-compatible endpoint with qwen2.5-coder:7b
npm run test:evaluation
npm run eval:phase4:prompts
```

Optional overrides: `PROMPT_EVAL_BASE_URL`, `PROMPT_EVAL_MODEL`, `PROMPT_EVAL_TIMEOUT_MS`. Do not set `PROMPT_EVAL_LIMIT` for the full comparison.

The runner verifies that `A-baseline` still matches `backend/prompts/` before any model call.
