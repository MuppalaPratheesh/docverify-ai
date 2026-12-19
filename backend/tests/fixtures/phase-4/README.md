# Phase 4 Synthetic Dataset — Transcripts and Language Certificates

This dataset supports Member 1 Phase 4 evaluation of DocVerify AI academic document extraction, classification, validation, and verification. Every file is synthetic. No real student names, registration numbers, institutions, or certificates are included.

Generated fixtures live under `backend/tests/fixtures/phase-4/` so they sit beside the existing backend Jest suite and can be uploaded through the current PDF/JPEG/PNG pipeline.

This README reports **dataset inventory only**. It does not report extraction accuracy, OCR confidence, or verification pass rates.

---

## 1. Dataset structure

```text
backend/tests/fixtures/phase-4/
  README.md
  transcripts/                 evaluation academic transcripts (digital PDF)
  language-certificates/       evaluation language certificates (digital PDF)
  reference/                   held-apart reference/training fixtures
  invalid-documents/           corrupt, empty, and signature-mismatch files
  edge-cases/                  scans, rotation, partial readability, duplicates
  ground-truth/
    labels.json                per-sample labels and expected outcomes
    splits.json                reference vs evaluation IDs and identities
    stats.json                 generation inventory
```

Folder counts after generation:

| Folder | Files |
|---|---|
| `transcripts/` | 11 |
| `language-certificates/` | 10 |
| `reference/` | 4 |
| `invalid-documents/` | 4 |
| `edge-cases/` | 9 |
| `ground-truth/` | 3 JSON files |

`edge-cases/` contains 7 quality/rotation/scan samples plus the two duplicate transcript files `TRN-EVAL-DUP-A` and `TRN-EVAL-DUP-B`.

---

## 2. Number of samples actually generated

Regenerated with seed `20261219` and dataset version `1.0.0`:

| Inventory | Count |
|---|---|
| Total labelled samples | **38** |
| Reference split | 4 |
| Evaluation split | 34 |
| Category `transcript` | 15 |
| Category `language-certificate` | 12 |
| Category `edge-case` | 7 |
| Category `invalid-document` | 4 |
| MIME `application/pdf` | 33 |
| MIME `image/png` | 5 |
| Digital PDFs with extractable text (validator) | 28 |
| Byte-identical duplicate pair | 1 pair (`TRN-EVAL-DUP-A` / `TRN-EVAL-DUP-B`) |

These counts come from `ground-truth/stats.json` and `npm run dataset:phase4:validate`. They are file counts, not performance results.

---

## 3. Label definitions

Each sample in `ground-truth/labels.json` contains:

| Field | Meaning |
|---|---|
| `id` | Stable sample identifier |
| `split` | `reference` or `evaluation` |
| `category` | `transcript`, `language-certificate`, `edge-case`, or `invalid-document` |
| `scenario` | Required evaluation scenario name |
| `relativePath` | Path from this dataset root |
| `mimeType` | Declared MIME type for upload/extraction |
| `sha256` / `bytes` | Integrity values written at generation time |
| `declaredDocumentType` | Type a user/reviewer would select at upload (`TRANSCRIPT` or `LANGUAGE_CERTIFICATE`) |
| `expectedClassification` | Ground-truth document class, including `UNKNOWN` for unreadable invalid files |
| `sourceLines` | Exact synthetic text used to build the fixture |
| `visibleFields` | Ground-truth values printed on the document |
| `expectedExtraction` | Expected extraction status/method and the fields that should be recoverable from a correct read of the document |
| `expectedValidation` | Upload acceptance plus content-validity issues |
| `expectedVerification` | Advisory check outcomes against `backend/data/synthetic-admissions-rules.v1.md` where applicable |

### Classification

The running product currently classifies by the declared upload type. Labels still record the expected class from document content so Phase 4 can score classification separately.

### Extraction

Digital PDFs with embedded text are labelled `COMPLETED` / `PDF_EMBEDDED_TEXT`. PNG scans are labelled for `OCR_IMAGE`. The scanned PDF with no embedded text is labelled `FAILED` / `OCR_SCANNED_PDF`, matching the current adapter limitation that scanned PDFs are not rasterised.

`visibleFields` and `expectedExtraction.fields` are document ground truth. They are not a claim that `parseDocumentFields` already recovers every field.

### Validation issues

Issue codes used in this dataset:

- `missing-student-name`
- `incorrect-registration-number`
- `missing-institution-details`
- `invalid-dates`
- `missing-grades`
- `inconsistent-marks-and-grades`
- `incomplete-transcript`
- `gpa-in-manual-review-band`
- `gpa-below-minimum`
- `duplicate-of:<id>`
- `expired-language-certificate`
- `missing-test-scores`
- `missing-proficiency-levels`
- `invalid-certificate-identifiers`
- `inconsistent-candidate-information`
- `language-score-below-minimum`
- `missing-issue-date`
- `poor-quality-scan`, `low-contrast-scan`, `rotated-90-degrees`, `rotated-180-degrees`, `pdf-page-rotate-90`
- `partially-unreadable`, `scanned-pdf-without-embedded-text`
- `corrupt-pdf`, `empty-file`, `content-is-not-pdf`, `jpeg-bytes-declared-as-pdf`

### Verification decisions

Where a transcript or language certificate can be scored against the synthetic policy:

| Check | Typical expected values |
|---|---|
| `academicRequirements` | `PASSED` if GPA ≥ 3.0; `NEEDS_REVIEW` if GPA is 2.7–2.99 or GPA is missing; `FAILED` if GPA is below 2.7 |
| `languageScoreRequirement` | `PASSED` / `FAILED` / `NEEDS_REVIEW` from IELTS 6.5, TOEFL 90, Cambridge C1 176 |
| `languageCertificateValidity` | `PASSED` within 24 months of `2026-12-19`; `FAILED` if expired; `NEEDS_REVIEW` if the date is missing |
| `applicantIdentityConsistency` | `NEEDS_REVIEW` when names/DOBs cannot be cross-checked |

These are expected advisory outcomes for later evaluation. They are not measured system outputs, and the product never auto-approves or auto-rejects an application.

---

## 4. Covered scenarios

The generator includes every requested scenario:

**Transcripts:** valid; incomplete; missing student name; incorrect registration number; missing institution; invalid dates; missing grades; inconsistent marks and grades; duplicates.

**Language certificates:** valid IELTS/TOEFL/Cambridge C1; expired; missing scores; missing proficiency level; invalid certificate identifier; inconsistent candidate information; score below minimum; missing test date.

**Capture quality:** poor-quality scan; low-contrast scan; rotated PNG (90° and 180°); rotated PDF page; partially unreadable transcript; scanned PDF without embedded text.

**Invalid files:** corrupt PDF; empty file; text disguised as PDF; JPEG bytes declared as PDF.

---

## 5. Generation procedure

From `backend/`:

```bash
npm run dataset:phase4:generate
npm run dataset:phase4:validate
```

From the repository root:

```bash
npm run dataset:phase4:generate
npm run dataset:phase4:validate
```

The generator:

1. Uses mulberry32 with fixed seed `20261219`.
2. Writes digital PDFs with Helvetica text compatible with `pdf-parse`.
3. Writes PNG scans with a deterministic bitmap font for OCR edge cases.
4. Uses the PRNG only for poor-quality noise, so regeneration stays stable.
5. Writes SHA-256 hashes into `ground-truth/labels.json`.

Synthetic identities:

| Split | Names |
|---|---|
| Reference | Casey Reference |
| Evaluation | Jordan Synthetic, Riley Placeholder, Morgan Fixture |

Registration numbers use the `SYN-REF-*` / `SYN-EVAL-*` pattern. Institutions are `Synthetic North College` and `Synthetic Harbor Institute`.

---

## 6. Train/reference vs evaluation and leakage control

- `reference/` is reserved for prompt/debug inspection and must not be used as held-out scoring evidence.
- Evaluation files and identities are listed separately in `ground-truth/splits.json`.
- The validator fails if a sample ID appears in both splits.
- The validator fails if a reference identity appears in an evaluation file, or an evaluation identity appears in a reference file.
- Duplicate detection is limited to the labelled evaluation pair; reference files are not copies of evaluation files.

---

## 7. Compatibility with the current implementation

| Fixture type | Compatible with |
|---|---|
| Digital PDF | Upload MIME/signature checks, `pdf-parse` extraction |
| PNG scan | Upload as `image/png`, local Tesseract OCR when `OCR_ADAPTER=tesseract-local` |
| Empty / fake / MIME-mismatch files | Existing signature validation (`validateUploadedFile`) |
| Labels for TRANSCRIPT / LANGUAGE_CERTIFICATE | Seeded document types and extraction allow-list |

Upload fixtures with the matching `declaredDocumentType` and `mimeType` from `labels.json`.

---

## 8. Reproducibility instructions

1. Use Node.js 20+.
2. Do not edit generated binaries by hand.
3. Run `npm run dataset:phase4:generate`.
4. Confirm `ground-truth/stats.json` still reports seed `20261219` and 38 samples.
5. Run `npm run dataset:phase4:validate`.
6. Optionally regenerate a second time and compare `labels.json` hashes; a clean generator produces identical output.

The validator checks required scenarios, split isolation, SHA-256 hashes, MIME signatures, and that completed digital PDFs yield extractable text through `pdf-parse`. It does not score OCR or verification quality.

---

## 9. Limitations

- Fixtures are simplified one-page layouts, not photographic university records.
- Current `parseDocumentFields` extracts name, DOB, institution, GPA, ECTS, language test, score, and issue date. It does **not** extract registration numbers, proficiency levels, certificate IDs, or per-course mark/grade pairs. Those values are still labelled because they are visible on the documents.
- Name capture in the current parser can span the following line; labels keep the true printed name.
- Impossible dates such as `32/13/1998` are labelled invalid even though the current date normaliser does not fully calendar-check them.
- PNG OCR quality depends on local Tesseract. Default CI sets `OCR_ADAPTER=disabled`.
- Scanned PDFs without embedded text currently fail OCR until page rasterisation exists.
- Verification labels assume the synthetic policy has been ingested. Without retrieval, rule-dependent checks become `UNKNOWN`.
- Degree certificates are required by the live completeness check but are outside this transcript/language dataset.
- No accuracy, precision, or recall figures are stored in this dataset.
