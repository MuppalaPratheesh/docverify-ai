# Phase 4 prompt comparison — measured results

Generated: 2026-12-19T08:27:37.268Z
Fully evaluated: yes

These figures are measured model outputs from one held-out synthetic run. They are not estimates.

## Experiment settings

- Provider: openai-compatible
- Model: qwen2.5-coder:7b
- Base URL: http://127.0.0.1:11434/v1
- Temperature: 0
- Seed: 20261219
- Dataset: {"labelsVersion":"1.0.0","evaluationSamples":34,"verificationScenarios":17,"qaQuestions":29,"limit":null,"inputText":"held-out evaluation sourceLines; identical across configurations"}

Production Phase 3 prompts in `backend/prompts/` were not modified. Configuration A is an exact copy of those files.

## Comparison table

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
| Model errors | 0 | 0 | 0 |

## Extraction field metrics

| Field | Metric | A | B | C |
|---|---|---|---|---|
| applicantName | precision | 100.0% | 100.0% | 100.0% |
| applicantName | recall | 100.0% | 100.0% | 100.0% |
| applicantName | f1 | 100.0% | 100.0% | 100.0% |
| institutionName | precision | 100.0% | 100.0% | 96.3% |
| institutionName | recall | 100.0% | 100.0% | 100.0% |
| institutionName | f1 | 100.0% | 100.0% | 98.1% |
| registrationOrCertificateId | precision | 100.0% | 100.0% | 100.0% |
| registrationOrCertificateId | recall | 53.6% | 100.0% | 96.4% |
| registrationOrCertificateId | f1 | 69.8% | 100.0% | 98.2% |
| documentDate | precision | 100.0% | 100.0% | 100.0% |
| documentDate | recall | 70.4% | 96.3% | 96.3% |
| documentDate | f1 | 82.6% | 98.1% | 98.1% |
| qualification | precision | 100.0% | 100.0% | 14.3% |
| qualification | recall | 100.0% | 100.0% | 100.0% |
| qualification | f1 | 100.0% | 100.0% | 25.0% |
| courses | precision | n/a | 93.8% | 0.0% |
| courses | recall | 0.0% | 100.0% | 0.0% |
| courses | f1 | n/a | 96.8% | n/a |
| marksGradesScores | precision | 96.2% | 96.2% | 50.0% |
| marksGradesScores | recall | 100.0% | 100.0% | 52.0% |
| marksGradesScores | f1 | 98.0% | 98.0% | 51.0% |
| proficiencyLevel | precision | 100.0% | 100.0% | 100.0% |
| proficiencyLevel | recall | 36.4% | 100.0% | 100.0% |
| proficiencyLevel | f1 | 53.3% | 100.0% | 100.0% |
| expiryDate | precision | n/a | n/a | n/a |
| expiryDate | recall | n/a | n/a | n/a |
| expiryDate | f1 | n/a | n/a | n/a |

## Extraction by document class

| Class | Metric | A | B | C |
|---|---|---|---|---|
| TRANSCRIPT | exactMatchAccuracy | 88.9% | 98.1% | 80.9% |
| TRANSCRIPT | precision | 98.7% | 97.9% | 69.5% |
| TRANSCRIPT | recall | 81.9% | 98.9% | 70.2% |
| TRANSCRIPT | f1 | 89.5% | 98.4% | 69.8% |
| LANGUAGE_CERTIFICATE | exactMatchAccuracy | 75.9% | 100.0% | 88.0% |
| LANGUAGE_CERTIFICATE | precision | 100.0% | 100.0% | 83.8% |
| LANGUAGE_CERTIFICATE | recall | 61.8% | 100.0% | 98.5% |
| LANGUAGE_CERTIFICATE | f1 | 76.4% | 100.0% | 90.5% |
| UNKNOWN | exactMatchAccuracy | 100.0% | 100.0% | 100.0% |
| UNKNOWN | precision | n/a | n/a | n/a |
| UNKNOWN | recall | n/a | n/a | n/a |
| UNKNOWN | f1 | n/a | n/a | n/a |

## Per-task latency and tokens

| Task | Metric | A | B | C |
|---|---|---|---|---|
| extraction | mean latency ms | 10666 | 17869 | 20073 |
| extraction | total tokens | 12073 | 20690 | 20349 |
| classification | mean latency ms | 4710 | 6464 | 6274 |
| classification | total tokens | 8601 | 13342 | 12403 |
| verification | mean latency ms | 29357 | 32161 | 32592 |
| verification | total tokens | 18825 | 21624 | 21433 |
| findings | mean latency ms | 31107 | 27315 | 34886 |
| findings | total tokens | 22213 | 23732 | 25342 |
| questionAnswering | mean latency ms | 19991 | 16485 | 17987 |
| questionAnswering | total tokens | 43026 | 43536 | 44507 |

## Representative successes

- **A / extraction / TRN-EVAL-VALID-01**: Structured extraction recovered 8/9 gold fields.
- **A / classification / TRN-EVAL-VALID-01**: Predicted class matched the gold label.
- **A / verification / APP-GPA-LOW**: Mapped overall status matched the scenario gold label.
- **A / findings / APP-OK-TRANSCRIPT**: Finding JSON had the required keys and cited supported evidence.
- **A / questionAnswering / QA-TRN-01**: Answer recovered the required gold facts.
- **B / extraction / TRN-EVAL-VALID-01**: Structured extraction recovered 9/9 gold fields.
- **B / classification / TRN-EVAL-VALID-01**: Predicted class matched the gold label.
- **B / verification / APP-GPA-LOW**: Mapped overall status matched the scenario gold label.
- **B / findings / APP-OK-TRANSCRIPT**: Finding JSON had the required keys and cited supported evidence.
- **B / questionAnswering / QA-TRN-01**: Answer recovered the required gold facts.
- **C / extraction / TRN-EVAL-VALID-01**: Structured extraction recovered 8/9 gold fields.
- **C / classification / TRN-EVAL-VALID-01**: Predicted class matched the gold label.
- **C / verification / APP-GPA-LOW**: Mapped overall status matched the scenario gold label.
- **C / findings / APP-OK-TRANSCRIPT**: Finding JSON had the required keys and cited supported evidence.
- **C / questionAnswering / QA-TRN-01**: Answer recovered the required gold facts.

## Representative failures

- **A / classification / TRN-EDGE-SCANPDF-01**: Predicted class did not match the gold label.
- **A / verification / APP-OK-TRANSCRIPT**: Mapped overall status did not match the scenario gold label.
- **A / questionAnswering / QA-DEG-01**: Recovered 1/2 required facts.
- **B / classification / TRN-EVAL-INCOMPLETE-01**: Predicted class did not match the gold label.
- **B / verification / APP-OK-TRANSCRIPT**: Mapped overall status did not match the scenario gold label.
- **B / findings / APP-MISSING-TRANSCRIPT**: At least one finding was not supported by the supplied evidence.
- **B / questionAnswering / QA-MISS-LANG-01**: Recovered 0/1 required facts.
- **C / extraction / TRN-EVAL-NONAME-01**: Structured extraction output was missing required keys or was unparsable.
- **C / classification / TRN-EVAL-BADDATE-01**: Predicted class did not match the gold label.
- **C / verification / APP-OK-TRANSCRIPT**: Mapped overall status did not match the scenario gold label.
- **C / findings / APP-GPA-LOW**: At least one finding was not supported by the supplied evidence.
- **C / questionAnswering / QA-MISS-LANG-01**: Recovered 0/1 required facts.

## How to read these numbers

- A higher score on this held-out synthetic set is not by itself a reason to replace the production baseline.
- Runtime verification and Q&A still use deterministic services. This comparison evaluates prompt text against a local OpenAI-compatible model; it does not change product runtime behaviour.
- Raw JSON validity counts responses that parse without fence recovery. Structured-output validity allows recovered JSON if the required keys are present.
- Token counts are reported only when the provider returned usage metadata.
- Q&A required-fact recall uses substring matching against gold tokens. A correct paraphrase such as "language certificate" does not match the gold token `LANGUAGE_CERTIFICATE`. A boolean `answer` value is scored as an empty string.
- Classification is scored from held-out `sourceLines`. `TRN-EDGE-SCANPDF-01` has empty source text, so a filename-only transcript cannot be recovered from the supplied text.
- Extraction faithfulness is a lexical check against the source text. A normalised title such as `Discrete Math` can fail even when the printed title is `DiscreteMath`.
- Finding faithfulness prefers `evidenceQuote` when present. A quote that is not an exact substring is scored as unsupported.
- Precision, recall, and F1 are not applicable when a field has no positive gold or predicted values.
