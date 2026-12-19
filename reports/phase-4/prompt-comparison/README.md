# Phase 4 prompt comparison reports

This directory holds the measured Member 1 prompt comparison for configurations A (baseline 1.0.0), B (optimized 1.1.0), and C (strict validation 1.2.0).

| File | Content |
|---|---|
| `prompt-comparison-summary.md` | Comparison tables, field metrics, latency, tokens, and examples |
| `prompt-comparison-results.json` | Full measured rows, prompt hashes, and summaries |
| `prompt-comparison-results.csv` | Per-configuration, per-task metrics |
| `success-examples.json` | Representative successful outputs |
| `failure-examples.json` | Representative failed outputs |
| `configurations.json` | Experiment ID, dataset paths, and model settings |
| `metrics-and-assumptions.md` | Scoring rules and limitations |
| `prompt-comparison-checkpoint.json` | Cached model calls for a repeatable resume |

The published results are from the full held-out run: 34 extraction/classification samples, 17 verification scenarios, and 29 Q&A questions. `dataset.limit` is null.

If the local OpenAI-compatible endpoint cannot be reached, the runner marks A, B, and C as not evaluated and writes no accuracy figures.

Interpretation and recommendations: [`docs/phase-4/prompt-optimization.md`](../../../docs/phase-4/prompt-optimization.md).
