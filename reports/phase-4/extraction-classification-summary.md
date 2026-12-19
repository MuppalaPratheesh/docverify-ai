# Phase 4 OCR, extraction, and classification evaluation

Generated at: 2026-12-19T06:47:23.042Z

This report contains measured results from the existing DocVerify AI pipeline. Predictions were not handwritten.

## Pipeline actually executed

- Extraction: `DocumentExtractionService.extractFromFile`
- OCR adapter: `LocalTesseractCliOcrAdapter`
- Field parser: `parseDocumentFields`
- Classification: `AiService.executeOperation` with prompt `document-classification@1.0.0`
- AI provider / model: `stub` / `unconfigured-stub-model`
- AI API key present: no
- Evaluation samples scored: 34
- Transcript samples scored: 18
- Language certificate samples scored: 12
- Unknown / invalid samples scored: 4

## Limitations

- AiService.executeOperation currently returns STUB_NOT_EXECUTED and does not call a live LLM, so no classification predictions were produced.
- declaredDocumentType was set to UNSPECIFIED during classification so gold labels were not leaked into the prompt.
- parseDocumentFields does not extract registration numbers, certificate IDs, course rows, proficiency levels, or expiry dates.
- Synthetic language certificates print a test/issue date and do not print a separate expiry date unless a fixture includes one; gold expiryDate is therefore usually null.
- Reference-split samples were excluded from scoring.
- Extraction requires a supported document type. The declared supported type was passed only to satisfy that extractor gate.

## Extraction status counts

- COMPLETED: 26
- LOW_CONFIDENCE: 3
- FAILED: 5

## Classification

- AI classification outputs produced: 0
- Document classification accuracy: n/a (0/0)
- Transcript classification accuracy: n/a (0/0)
- Language certificate classification accuracy: n/a (0/0)
- Unknown document detection: n/a (0/0)
- Incorrect AI classifications observed: 0

Classification metrics are n/a because the existing AI service produced no predictedDocumentType values. AiService.executeOperation currently returns STUB_NOT_EXECUTED and does not call a live LLM.

## Metric formulas

- Exact match accuracy = exact matches / samples. Both gold and prediction missing counts as a match.
- TP: gold present, prediction present, values match after normalization.
- FP: prediction present and gold missing, or both present but values differ.
- FN: gold present and prediction missing, or both present but values differ.
- TN: gold missing and prediction missing.
- Precision = TP / (TP + FP). Recall = TP / (TP + FN). F1 = 2PR / (P + R).
- Missing-field detection rate = TN / gold-missing samples.
- Classification accuracy = correct predicted classes / samples with a predicted class.
- If a denominator is 0, the metric is reported as n/a.

Normalization: names/institutions/qualifications are case-folded and stripped of punctuation; identifiers keep alphanumeric characters; dates prefer ISO `YYYY-MM-DD`; scores compare numerically.

A high exact-match rate with n/a precision and n/a recall means the gold field was missing and the parser also returned missing. That is not evidence that the field can be extracted when it is present.

Full formula notes: `scripts/evaluation/METRICS.md`.

## Extraction metrics — all evaluation samples

### All evaluation samples

| Field | Exact match | Precision | Recall | F1 | Missing-field detection | TP | FP | FN | TN |
|---|---|---|---|---|---|---|---|---|---|
| applicantName | 17.6% (6/34) | 0.0% | 0.0% | n/a | 100.0% | 0 | 25 | 28 | 6 |
| institutionName | 91.2% (31/34) | 100.0% | 88.5% | 93.9% | 100.0% | 23 | 0 | 3 | 8 |
| registrationOrCertificateId | 17.6% (6/34) | n/a | 0.0% | n/a | 100.0% | 0 | 0 | 28 | 6 |
| documentDate | 85.3% (29/34) | 91.7% | 81.5% | 86.3% | 100.0% | 22 | 2 | 5 | 7 |
| qualification | 100.0% (34/34) | 100.0% | 100.0% | 100.0% | 100.0% | 2 | 0 | 0 | 32 |
| courses | 55.9% (19/34) | n/a | 0.0% | n/a | 100.0% | 0 | 0 | 15 | 19 |
| marksGradesScores | 88.2% (30/34) | 95.7% | 88.0% | 91.7% | 88.9% | 22 | 1 | 3 | 8 |
| proficiencyLevel | 67.6% (23/34) | n/a | 0.0% | n/a | 100.0% | 0 | 0 | 11 | 23 |
| expiryDate | 100.0% (34/34) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 34 |

## Extraction metrics — transcripts

### Transcripts

| Field | Exact match | Precision | Recall | F1 | Missing-field detection | TP | FP | FN | TN |
|---|---|---|---|---|---|---|---|---|---|
| applicantName | 11.1% (2/18) | 0.0% | 0.0% | n/a | 100.0% | 0 | 14 | 16 | 2 |
| institutionName | 88.9% (16/18) | 100.0% | 86.7% | 92.9% | 100.0% | 13 | 0 | 2 | 3 |
| registrationOrCertificateId | 11.1% (2/18) | n/a | 0.0% | n/a | 100.0% | 0 | 0 | 16 | 2 |
| documentDate | 83.3% (15/18) | 92.9% | 81.3% | 86.7% | 100.0% | 13 | 1 | 3 | 2 |
| qualification | 100.0% (18/18) | 100.0% | 100.0% | 100.0% | 100.0% | 2 | 0 | 0 | 16 |
| courses | 16.7% (3/18) | n/a | 0.0% | n/a | 100.0% | 0 | 0 | 15 | 3 |
| marksGradesScores | 83.3% (15/18) | 92.3% | 85.7% | 88.9% | 75.0% | 12 | 1 | 2 | 3 |
| proficiencyLevel | 100.0% (18/18) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 18 |
| expiryDate | 100.0% (18/18) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 18 |

## Extraction metrics — language certificates

### Language certificates

| Field | Exact match | Precision | Recall | F1 | Missing-field detection | TP | FP | FN | TN |
|---|---|---|---|---|---|---|---|---|---|
| applicantName | 0.0% (0/12) | 0.0% | 0.0% | n/a | n/a | 0 | 11 | 12 | 0 |
| institutionName | 91.7% (11/12) | 100.0% | 90.9% | 95.2% | 100.0% | 10 | 0 | 1 | 1 |
| registrationOrCertificateId | 0.0% (0/12) | n/a | 0.0% | n/a | n/a | 0 | 0 | 12 | 0 |
| documentDate | 83.3% (10/12) | 90.0% | 81.8% | 85.7% | 100.0% | 9 | 1 | 2 | 1 |
| qualification | 100.0% (12/12) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 12 |
| courses | 100.0% (12/12) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 12 |
| marksGradesScores | 91.7% (11/12) | 100.0% | 90.9% | 95.2% | 100.0% | 10 | 0 | 1 | 1 |
| proficiencyLevel | 8.3% (1/12) | n/a | 0.0% | n/a | 100.0% | 0 | 0 | 11 | 1 |
| expiryDate | 100.0% (12/12) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 12 |

## Extraction metrics — unknown / invalid documents

### Unknown documents

| Field | Exact match | Precision | Recall | F1 | Missing-field detection | TP | FP | FN | TN |
|---|---|---|---|---|---|---|---|---|---|
| applicantName | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| institutionName | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| registrationOrCertificateId | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| documentDate | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| qualification | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| courses | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| marksGradesScores | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| proficiencyLevel | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |
| expiryDate | 100.0% (4/4) | n/a | n/a | n/a | 100.0% | 0 | 0 | 0 | 4 |

## Failed or low-confidence extraction cases

- TRN-EDGE-POOR-01 (poor-quality-scanned-document): LOW_CONFIDENCE — OCR confidence (0.27) is below the required threshold (0.65)
- TRN-EDGE-ROT90-01 (rotated-document): LOW_CONFIDENCE — OCR confidence (0.31) is below the required threshold (0.65)
- LNG-EDGE-ROT180-01 (rotated-document): LOW_CONFIDENCE — OCR confidence (0.17) is below the required threshold (0.65)
- TRN-EDGE-SCANPDF-01 (poor-quality-scanned-document): FAILED — OCR extraction failed: Scanned PDF OCR requires rasterizing PDF pages to images before passing to local tesseract CLI
- INV-CORRUPT-PDF-01 (corrupt-pdf): FAILED — Unreadable or corrupted PDF file: Invalid PDF structure
- INV-EMPTY-01 (empty-file): FAILED — Document file is empty and cannot be read
- INV-FAKE-PDF-01 (signature-mismatch): FAILED — Unreadable file: content does not match a valid PDF, JPEG, or PNG signature
- INV-MIME-MISMATCH-01 (mime-mismatch): FAILED — File signature (image/jpeg) does not match declared MIME type (application/pdf)

## Sample-level failure analysis

### TRN-EVAL-VALID-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-VALID-02

- applicantName: gold="Riley Placeholder" predicted="Riley Placeholder\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2003" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-NONAME-01

- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-BADREG-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="INVALID-REG" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-NOINST-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-BADDATE-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-NOGRADES-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-INCONSISTENT-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"92","grade":"F"},{"code":"CS202","title":"Databases","marks":"41","grade":"A"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-INCOMPLETE-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nThis page is"
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-GPA-BAND-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-GPA-LOW-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-DUP-A

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EVAL-DUP-B

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-IELTS-VALID-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-2002" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-TOEFL-VALID-01

- applicantName: gold="Riley Placeholder" predicted="Riley Placeholder\nDate of Birth"
- registrationOrCertificateId: gold="SYN-TOEFL-EVAL-2003" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-CAM-VALID-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-CAM-EVAL-2002" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-EXPIRED-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-EXP-2002" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-NOSCORE-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-NOSCORE" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-NOLEVEL-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-NOLEVEL" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-BADID-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="12" predicted=null
- proficiencyLevel: gold="B2" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-IDMISMATCH-01

- applicantName: gold="Morgan Fixture" predicted="Morgan Fixture\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-MISMATCH" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-LOWSCORE-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-LOW" predicted=null
- proficiencyLevel: gold="B2" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EVAL-NODATE-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-NODATE" predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EDGE-POOR-01

- extraction LOW_CONFIDENCE: OCR confidence (0.27) is below the required threshold (0.65)
- applicantName: gold="Jordan Synthetic" predicted=null
- institutionName: gold="Synthetic Harbor Institute" predicted=null
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- documentDate: gold="2025-07-01" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- marksGradesScores: gold={"value":3.55,"scale":4} predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EDGE-ROT90-01

- extraction LOW_CONFIDENCE: OCR confidence (0.31) is below the required threshold (0.65)
- applicantName: gold="Jordan Synthetic" predicted=null
- institutionName: gold="Synthetic Harbor Institute" predicted=null
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- documentDate: gold="2025-07-01" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- marksGradesScores: gold={"value":3.55,"scale":4} predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EDGE-ROT180-01

- extraction LOW_CONFIDENCE: OCR confidence (0.17) is below the required threshold (0.65)
- applicantName: gold="Jordan Synthetic" predicted=null
- institutionName: gold="Synthetic Harbor Institute" predicted=null
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-SCAN" predicted=null
- documentDate: gold="2026-04-01" predicted=null
- marksGradesScores: gold=7.5 predicted=null
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EDGE-PARTIAL-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- documentDate: gold="2025-07-01" predicted="2425-87-41"
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- marksGradesScores: gold=null predicted=3.55
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### LNG-EDGE-LOWCONTRAST-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-IELTS-EVAL-SCAN" predicted=null
- documentDate: gold="2026-04-01" predicted="2626-64-61"
- proficiencyLevel: gold="C1" predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EDGE-SCANPDF-01

- extraction FAILED: OCR extraction failed: Scanned PDF OCR requires rasterizing PDF pages to images before passing to local tesseract CLI
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### TRN-EDGE-ROTATED-PDF-01

- applicantName: gold="Jordan Synthetic" predicted="Jordan Synthetic\nDate of Birth"
- registrationOrCertificateId: gold="SYN-EVAL-2002" predicted=null
- courses: gold=[{"code":"CS101","title":"Algorithms","marks":"78","grade":"B"},{"code":"CS202","title":"Databases","marks":"85","grade":"A"},{"code":"MA110","title":"DiscreteMath","marks":"73","grade":"B"}] predicted=null
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### INV-CORRUPT-PDF-01

- extraction FAILED: Unreadable or corrupted PDF file: Invalid PDF structure
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### INV-EMPTY-01

- extraction FAILED: Document file is empty and cannot be read
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### INV-FAKE-PDF-01

- extraction FAILED: Unreadable file: content does not match a valid PDF, JPEG, or PNG signature
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

### INV-MIME-MISMATCH-01

- extraction FAILED: File signature (image/jpeg) does not match declared MIME type (application/pdf)
- classification: STUB_NOT_EXECUTED; no predictedDocumentType was returned

## Unknown / invalid documents

- INV-CORRUPT-PDF-01: extraction FAILED; AI classification status STUB_NOT_EXECUTED; predicted type none
- INV-EMPTY-01: extraction FAILED; AI classification status STUB_NOT_EXECUTED; predicted type none
- INV-FAKE-PDF-01: extraction FAILED; AI classification status STUB_NOT_EXECUTED; predicted type none
- INV-MIME-MISMATCH-01: extraction FAILED; AI classification status STUB_NOT_EXECUTED; predicted type none
