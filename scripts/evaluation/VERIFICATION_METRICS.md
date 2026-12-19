# Phase 4 verification accuracy metrics

These formulas score the existing DocVerify AI verification workflow. They do not change verification business rules.

## Positive class

For precision, recall, F1, false acceptance, and false rejection, the positive class is `PASSED`.

Any gold or predicted status other than `PASSED` is treated as not accepted.

## Confusion counts

| Gold | Predicted | Count |
|---|---|---|
| PASSED | PASSED | TP |
| not PASSED | PASSED | FP |
| PASSED | not PASSED | FN |
| not PASSED | not PASSED | TN |

\[
Precision = \frac{TP}{TP + FP}
\]

\[
Recall = \frac{TP}{TP + FN}
\]

\[
F1 = \frac{2 \cdot Precision \cdot Recall}{Precision + Recall}
\]

\[
False\ acceptance\ rate = \frac{FP}{FP + TN}
\]

\[
False\ rejection\ rate = \frac{FN}{FN + TP}
\]

If a denominator is 0, the metric is `n/a`.

These rates are computed separately for:

- labelled verification checks
- application overall status

## Other rates

\[
Manual\ review\ classification\ accuracy = \frac{\text{gold NEEDS\_REVIEW items whose predicted status is NEEDS\_REVIEW}}{\text{gold NEEDS\_REVIEW items}}
\]

\[
Missing\ document\ detection\ accuracy = \frac{\text{missing-document scenarios whose completeness check is FAILED}}{\text{missing-document scenarios}}
\]

\[
Rule\ execution\ correctness = \frac{\text{rule-backed checks whose status equals gold}}{\text{rule-backed checks scored}}
\]

Rule-backed checks are `language-score-requirement`, `language-certificate-validity`, and `academic-requirements`.

## Assumptions

- Gold check statuses come from Phase 4 dataset `expectedVerification` labels and the synthetic admissions policy. They are not rewritten to match observed parser or OCR failures.
- Current verification does not extract registration numbers, certificate IDs, or per-course mark/grade consistency. Dataset notes for those cases are preserved in the scenario gold labels.
- Verification reports are advisory. `authenticityClaimed` and `autoDecisionApplied` must remain false, and verification must not change `Application.status`.
- Document requests are created by an authorised reviewer. The current product does not auto-create requests from a verification report.
- Live embedding retrieval is attempted first. If `EMBEDDING_PROVIDER=stub` or no embedding API key is configured, Layer C retrieval is reported as unavailable. Rule-execution measurement then uses the same `KnowledgeBaseService` and `RagVerificationService` with an in-memory vector store and a local lexical embedder. That Layer B run is labelled separately and is not reported as live embedding quality.
- The LLM path remains `STUB_NOT_EXECUTED`. Verification decisions are produced by the deterministic check engine, not by a live model.
