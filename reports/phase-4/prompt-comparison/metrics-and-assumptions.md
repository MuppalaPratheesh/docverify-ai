# Prompt comparison metrics and assumptions

Experiment: `phase4-prompt-comparison-v1`  
Model: `qwen2.5-coder:7b` at `http://127.0.0.1:11434/v1`  
Temperature: `0`  
Seed: `20261219`

## Inputs

- Extraction and classification use the held-out evaluation split in `backend/tests/fixtures/phase-4/ground-truth/labels.json`.
- The runner sends gold `sourceLines`, not live OCR text.
- Verification and findings use the 17 scenarios in `scripts/evaluation/verificationScenarios.ts`.
- Q&A uses `reports/phase-4/rag-evaluation/dataset/rag-qa-dataset.v1.json`.
- The same inputs are used for A, B, and C.

## Scoring

- Extraction exact match compares nine gold fields after key mapping. Baseline `degreeTitle` maps to `qualification`. Baseline `gpaOrGrade` maps to `marksGradesScores`.
- Course rows match after code, title, marks, and grade normalisation.
- Classification predictions are upper-cased before comparison with the gold class.
- Verification `PASS`/`FAIL`/`PASSED`/`FAILED`/`NEEDS_REVIEW`/`INSUFFICIENT_EVIDENCE` are mapped onto the product overall labels. `UNKNOWN` remains `UNKNOWN` and does not match a gold overall label.
- Structured-output validity allows fenced JSON recovery if the required keys are present.
- Raw JSON validity requires a parseable object with no fences.
- Unsupported field generation counts a predicted value when the gold field is missing.
- Faithfulness is a lexical support check against the supplied source text.
- Q&A required-fact recall is substring matching, with numeric token matching for numeric facts.
- Token counts are taken from provider usage metadata.

## Assumptions and limitations

- Production prompts in `backend/prompts/` are the preserved baseline. Configuration A must remain an exact copy.
- `AiService.executeOperation()` is not used for this comparison because it currently returns `STUB_NOT_EXECUTED`.
- Empty `sourceLines` on `TRN-EDGE-SCANPDF-01` mean the classifier sees no document text.
- A boolean Q&A `answer` is scored as an empty string.
- Gold fact `LANGUAGE_CERTIFICATE` does not match the paraphrase `language certificate`.
- Finding faithfulness prefers `evidenceQuote` when that key is present.
- A higher score on this small synthetic set is not sufficient to replace the production baseline.
- If the endpoint is unavailable, configurations are marked not evaluated.
