# Phase 4 automated testing — measured results

Date: 19 December 2026  
Database: `docverify_test`  
Providers: `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled`  
Skipped Jest cases: 0

This is an honest record of the Phase 4 suite. Failed assertions were not weakened.

## Full suite

| Metric | Value |
|---|---|
| Jest suites | 27 |
| Jest cases | 136 |
| Passed | 132 |
| Failed | 4 |
| Skipped | 0 |
| Exit code | 1 |

## Partitioned CI jobs

| Command | Passed | Failed | Exit |
|---|---|---|---|
| `npm run test:unit` | 93 / 95 | 2 | 1 |
| `npm run test:integration` | 37 / 37 | 0 | 0 |
| `npm run test:database` | 2 / 3 | 1 | 1 |
| `npm run test:e2e` | 0 / 1 | 1 | 1 |
| `npm run test:evaluation` | 15 / 15 | 0 | 0 |
| `npm run lint` | passed | — | 0 |
| `npm run typecheck` | passed | — | 0 |

## Failed cases

1. US-04 field parser, transcript labelled name: expected `Jordan Synthetic`, received `Jordan Synthetic\nDate of Birth`.
2. US-04 field parser, language labelled name: expected `Jordan Synthetic`, received `Jordan Synthetic\nOverall Band Score`.
3. US-10 database Q&A: housing-lottery question stored `insufficientEvidence=false` and answered from the academic transcript requirements chunk.
4. US-10 E2E Q&A: the same unsupported question failed the insufficient-evidence assertion after the rest of the academic workflow, including the human override decision, had completed.

The housing-lottery answer stored in the isolated test database began:

```text
Based on DocVerify Verification Baseline (v1.0.0, Section: Academic Transcript Requirements, chars 826-1290)
```

Because these cases fail, the existing GitHub Actions backend test job and CI success gate are expected to fail until the product contract is met.
