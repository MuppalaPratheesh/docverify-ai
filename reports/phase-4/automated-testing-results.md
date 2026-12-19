# Phase 4 automated testing — measured results

Date: 19 December 2026  
Tree: local working tree  
Database: `docverify_test`  
Providers: `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled`  
Skipped Jest cases: 0

This is an honest record of the Phase 4 suite. Failed assertions were not weakened.

## Full suite

| Metric | Value |
|---|---|
| Jest suites | 27 |
| Jest cases | 136 |
| Passed | 134 |
| Failed | 2 |
| Skipped | 0 |
| Exit code | 1 |
| Jest-reported time | 8.823 s |

## Partitioned jobs

| Command | Passed | Failed | Exit | Runner time |
|---|---|---|---|---|
| `npm run test:unit` | 95 / 95 | 0 | 0 | 1.728 s |
| `npm run test:integration` | 37 / 37 | 0 | 0 | 6.417 s |
| `npm run test:database` | 2 / 3 | 1 | 1 | 0.262 s |
| `npm run test:e2e` | 0 / 1 | 1 | 1 | 0.679 s |
| `npm run test:evaluation` | 23 / 23 | 0 | 0 | 86.903542 ms |
| `npm run lint` | passed, 5 `no-console` warnings | — | 0 | — |
| `npm run typecheck` | passed | — | 0 | — |

## Failed cases

1. US-10 database Q&A: housing-lottery question stored `insufficientEvidence=false` and did not refuse.
2. US-10 E2E Q&A: the same unsupported question failed the insufficient-evidence assertion after the rest of the academic workflow, including the human override decision, had completed.

The local labelled-name parser assertions passed in this working-tree re-run.

Committed GitHub Actions on merge `5a0c970ccdbe7cd744f3437bf666c19adae6b3de` still failed the backend unit job with **2 failed, 93 passed, 95 total**. Those CI failures were the two `fieldParser` labelled-name assertions. Integration, database, E2E, and evaluation steps were skipped after that unit-test failure.

Because the housing-lottery cases fail locally, and the committed parser assertions still fail in CI, the existing GitHub Actions backend test job and CI success gate are expected to remain red until the product contracts are met on the committed tree.
