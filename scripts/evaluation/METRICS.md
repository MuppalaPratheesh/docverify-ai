# Phase 4 extraction and classification metrics

These formulas are applied by `scripts/evaluation/metrics.ts` after values are normalized by `scripts/evaluation/normalize.ts`.

## Normalization

- Missing values: `null`, `undefined`, blank strings, and empty arrays.
- Names, institutions, and qualifications: lowercase, punctuation removed, whitespace collapsed.
- Registration numbers and certificate IDs: uppercase alphanumeric characters only.
- Dates: `YYYY-MM-DD` when the value is already ISO or `DD/MM/YYYY`; otherwise the same text normalization as names. Calendrically invalid printed dates are compared as printed.
- Marks, GPA, and language scores: numeric equality with absolute tolerance `1e-6`.
- Proficiency levels: trimmed uppercase strings.
- Course rows: normalized JSON of the extracted course list. Partial course lists are mismatches.

## Field outcomes

For each labelled field on each scored sample:

| Gold | Prediction | Outcome |
|---|---|---|
| missing | missing | TN, exact match |
| missing | present | FP |
| present | missing | FN |
| present | present and normalized values equal | TP, exact match |
| present | present and normalized values differ | MISMATCH, counted as both FP and FN |

A mismatch is an incorrect extraction, not a missing-field success.

## Rates

\[
\text{Exact match accuracy} = \frac{\text{exact matches}}{N}
\]

\[
\text{Precision} = \frac{TP}{TP + FP}
\]

\[
\text{Recall} = \frac{TP}{TP + FN}
\]

\[
\text{F1} = \frac{2 \cdot Precision \cdot Recall}{Precision + Recall}
\]

\[
\text{Missing-field detection rate} = \frac{TN}{\text{samples where gold is missing}}
\]

If a denominator is 0, the metric is `n/a`. A rate is never reported as 100% merely because no positive gold cases existed.

## Classification

Classification predictions may be scored only when the existing AI service returns a `predictedDocumentType`.

\[
\text{Document classification accuracy} = \frac{\text{predictions equal to gold class}}{\text{samples with a predicted class}}
\]

Transcript accuracy, language-certificate accuracy, and unknown-document detection use the same formula on the corresponding gold subset. Incorrect classification count is the number of produced predictions that differ from gold.

While `AiService.executeOperation()` returns `STUB_NOT_EXECUTED`, no predicted class exists and these metrics are `n/a`.

## Assumptions

- Only the evaluation split is scored.
- Predictions come from `DocumentExtractionService.extractFromFile`, `parseDocumentFields`, and `AiService.executeOperation`. Handwritten predictions are not used.
- Gold values come from labelled visible fields when a key is present, including explicit null. Otherwise they come from the printed `sourceLines`.
- `parseDocumentFields` does not extract registration numbers, certificate IDs, course rows, proficiency levels, or expiry dates. A null prediction against a printed gold value is a false negative.
- Marks, grades, and scores are scored as GPA for transcripts and numeric language score for language certificates. Course-level marks and grades are scored in the `courses` field.
- The synthetic language certificates print a test/issue date and do not print a separate expiry date, so gold `expiryDate` is missing unless a fixture prints one.
- Classification is prompted with `declaredDocumentType=UNSPECIFIED` so the gold class is not given to the model.
- Extraction still requires a supported document type. The runner passes the sample's declared supported type only to satisfy that extractor gate. The extractor does not use that type to invent field values.
- Reference-split samples are excluded.
