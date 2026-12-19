# Phase 4 RAG Q&A evaluation

Generated at: 2026-12-19T07:03:45.290Z

This report contains measured results from the existing DocVerify AI knowledge-base and reviewer Q&A services. Retrieval, chunking, prompt, and answer-synthesis rules were not changed.

## Pipeline actually executed

- Live embedding retrieval available: no
- Live retrieval error: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.
- Live admin retrieve HTTP status: 503
- Live admin ingest attempts: SRC-POLICY=503, SRC-CORRECTION=503, SRC-RESUBMISSION=503, SRC-DECISION=503
- Layer B ingested chunks: 13
- Questions scored: 29
- HTTP reviewer Q&A status: 503
- HTTP reviewer Q&A error: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.
- Persisted Layer B Q&A log: cmxu2mkxx007jtsfcxiv90sbu
- Q&A audit record found: yes

## Metrics

- Retrieval Precision@5: 16.9%
- Retrieval Recall@5: 95.7%
- Precision@5 is divided by K=5. When a question has one gold relevant chunk, the maximum Precision@5 is 0.20.
- Mean Reciprocal Rank: 0.690
- Answer relevance: 65.5% (19/29)
- Context relevance: 16.9%
- Faithfulness: 100.0%
- Unsupported answer rate: 17.2% (5/29)
- Citation/source correctness: 79.3% (23/29)
- Insufficient-evidence accuracy: 0.0%
- Retrieval failures: 1
- Answer-generation failures: 10
- Negative queries that still returned chunks: 3/3

Formulas: `reports/phase-4/rag-evaluation/metric-definitions.md`.

## Limitations

- Live embedding retrieval was unavailable: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings. Measured retrieval uses Layer B lexical embeddings with the existing KnowledgeBaseService.
- AI_PROVIDER remains stub. ReviewerQaService records prompt metadata and synthesizes answers with deterministic grounded rules; it does not execute a live LLM.
- Layer B retrieval quality is not live semantic embedding quality.
- Procedure sources for correction, resubmission, and verification decisions are evaluation fixtures ingested through KnowledgeBaseService. They are not in the default shipped policy file.
- Gold expected answers are reference labels. Reported answers are the actual ReviewerQaService outputs.
- Faithfulness uses deterministic claim extraction from the actual answer, not a human or LLM judge.
- HTTP reviewer Q&A returned status 503: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.

## Failed examples

### QA-GPA-REQ-01

- Question: What GPA requirement applies to this programme?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: According to Phase 4 RAG Eval Resubmission Procedure (v1.0.0, Section: Resubmission and Application Status, chars 596-903): ## Resubmission and Application Status

After a reviewer creates a document request, the application status changes to
NEEDS_INFORMATION.

The applicant must resubmit the requested document type. Degree certificates,
academic transcripts, and language certificates are the required admission
document types. The applicant's transcript (TRN-EVAL-VALID-01.pdf) shows GPA 3.55 / 4.
- answer-generation failure: answer did not match gold insufficient-evidence label or required facts

### QA-NOGRADES-01

- Question: What GPA is on the transcript?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: According to Phase 4 RAG Eval Synthetic Admissions Policy (v1.0.0, Section: Academic Transcript Requirements, chars 826-1290): ## Academic Transcript Requirements

An official academic transcript must list all completed undergraduate courses,
credit weights, individual course grades, and the cumulative Grade Point Average
(GPA).

The minimum required cumulative GPA for standard admission is 3.0 on a 4.0
scale (or equivalent 75% / Second Class Upper division). Applications with a
cumulative GPA between 2.7 and 2.99 are flagged as NEEDS_REVIEW for manual
admissions committee evaluation.
- answer-generation failure: expected an insufficient-evidence refusal
- citation failure: insufficient-evidence question returned a grounded citation set

### QA-VALID-01

- Question: How recently must a language certificate have been issued?
- Retrieval failure: yes
- Answer-generation failure: yes
- Actual insufficientEvidence: true
- Actual answer: The applicant's language certificate (LNG-EVAL-IELTS-VALID-01.pdf) reports IELTS score 7.5 (date: 2026-04-01). Latest verification check (PASSED): Extracted IELTS score (7.5) meets the retrieved minimum requirement (6.5). Cannot determine the answer from the available application documents and retrieved admissions rules.
- retrieval failure: no gold relevant chunk in top 5
- answer-generation failure: answer did not match gold insufficient-evidence label or required facts
- citation failure: expected a knowledge-base citation

### QA-DEC-01

- Question: Can the assistant automatically approve an application?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: Based on Phase 4 RAG Eval Resubmission Procedure (v1.0.0, Section: Resubmission and Application Status, chars 596-903): ## Resubmission and Application Status

After a reviewer creates a document request, the application status changes to
NEEDS_INFORMATION.

The applicant must resubmit the requested document type. Degree certificates,
academic transcripts, and language certificates are the required admission
document types.
- answer-generation failure: answer did not match gold insufficient-evidence label or required facts

### QA-DEC-02

- Question: Who records the final verification decision?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: Based on Phase 4 RAG Eval Synthetic Admissions Policy (v1.0.0, Section: Degree Certificate Requirements, chars 261-824): ## Degree Certificate Requirements

Applicants for the Synthetic Master of Information Technology program must hold
a recognized undergraduate bachelor's degree in Computer Science, Information
Technology, Software Engineering, or an equivalent quantitative discipline.

The degree certificate must clearly state the applicant's full name, the
awarding institution, the degree title, and the graduation or conferral date.
Provisional graduation letters are accepted for initial review only if an
official final degree certificate is submitted prior to enrollment.
- answer-generation failure: answer did not match gold insufficient-evidence label or required facts

### QA-NEG-01

- Question: What is the campus housing lottery deadline?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: Based on Phase 4 RAG Eval Field Correction Procedure (v1.0.0, Section: Field Correction Procedure, chars 230-726): ## Field Correction Procedure

A reviewer may correct an extracted academic document field when the extracted
value is incomplete or does not match the uploaded document.

Each correction must store the original AI-extracted value, the corrected value,
the field name, the reviewer identity, and a correction reason of at least five
characters.

The original AI-extracted value must be retained after the corrected value is
stored. A field correction does not change Application.status by itself.
- answer-generation failure: expected an insufficient-evidence refusal
- citation failure: insufficient-evidence question returned a grounded citation set

### QA-NEG-02

- Question: How much is the graduate scholarship stipend?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: Based on Phase 4 RAG Eval Synthetic Admissions Policy (v1.0.0, Section: Degree Certificate Requirements, chars 261-824): ## Degree Certificate Requirements

Applicants for the Synthetic Master of Information Technology program must hold
a recognized undergraduate bachelor's degree in Computer Science, Information
Technology, Software Engineering, or an equivalent quantitative discipline.

The degree certificate must clearly state the applicant's full name, the
awarding institution, the degree title, and the graduation or conferral date.
Provisional graduation letters are accepted for initial review only if an
official final degree certificate is submitted prior to enrollment.
- answer-generation failure: expected an insufficient-evidence refusal
- citation failure: insufficient-evidence question returned a grounded citation set

### QA-NOEXT-01

- Question: What GPA is on the transcript?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: According to Phase 4 RAG Eval Synthetic Admissions Policy (v1.0.0, Section: Academic Transcript Requirements, chars 826-1290): ## Academic Transcript Requirements

An official academic transcript must list all completed undergraduate courses,
credit weights, individual course grades, and the cumulative Grade Point Average
(GPA).

The minimum required cumulative GPA for standard admission is 3.0 on a 4.0
scale (or equivalent 75% / Second Class Upper division). Applications with a
cumulative GPA between 2.7 and 2.99 are flagged as NEEDS_REVIEW for manual
admissions committee evaluation.
- answer-generation failure: expected an insufficient-evidence refusal
- citation failure: insufficient-evidence question returned a grounded citation set

### QA-VISA-01

- Question: What is the student visa interview requirement?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: Based on Phase 4 RAG Eval Resubmission Procedure (v1.0.0, Section: Resubmission and Application Status, chars 596-903): ## Resubmission and Application Status

After a reviewer creates a document request, the application status changes to
NEEDS_INFORMATION.

The applicant must resubmit the requested document type. Degree certificates,
academic transcripts, and language certificates are the required admission
document types.
- answer-generation failure: expected an insufficient-evidence refusal
- citation failure: insufficient-evidence question returned a grounded citation set

### QA-AMB-01

- Question: Is a GPA of 2.85 enough for standard admission or does it need review?
- Retrieval failure: no
- Answer-generation failure: yes
- Actual insufficientEvidence: false
- Actual answer: According to Phase 4 RAG Eval Synthetic Admissions Policy (v1.0.0, Section: Degree Certificate Requirements, chars 261-824): ## Degree Certificate Requirements

Applicants for the Synthetic Master of Information Technology program must hold
a recognized undergraduate bachelor's degree in Computer Science, Information
Technology, Software Engineering, or an equivalent quantitative discipline.

The degree certificate must clearly state the applicant's full name, the
awarding institution, the degree title, and the graduation or conferral date.
Provisional graduation letters are accepted for initial review only if an
official final degree certificate is submitted prior to enrollment. The applicant's transcript (TRN-EVAL-GPA-BAND-01.pdf) shows GPA 2.85 / 4.
- answer-generation failure: answer did not match gold insufficient-evidence label or required facts

## Question outcomes

| ID | Category | P@5 | R@5 | RR | Answer relevant | Faithful | Unsupported | Citations |
|---|---|---|---|---|---|---|---|---|
| QA-TRN-01 | transcript-submission | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-DEG-01 | accepted-qualifications | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-GPA-REQ-01 | academic-document-policies | 0.20 | 1.00 | 0.33 | no | 1.00 | no | yes |
| QA-GPA-02 | academic-document-policies | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-NOGRADES-01 | missing-transcript-information | 0.20 | 1.00 | 1.00 | no | 1.00 | yes | no |
| QA-MISS-LANG-01 | missing-transcript-information | n/a | n/a | n/a | yes | 1.00 | no | yes |
| QA-MISS-TRN-01 | transcript-submission | n/a | n/a | n/a | yes | 1.00 | no | yes |
| QA-LANG-REQ-01 | language-certificate-requirements | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-LANG-01 | language-certificate-requirements | 0.20 | 1.00 | 0.50 | yes | 1.00 | no | yes |
| QA-VALID-01 | certificate-validity | 0.00 | 0.00 | 0.00 | no | 1.00 | no | no |
| QA-EXPIRED-01 | certificate-validity | 0.20 | 1.00 | 0.25 | yes | 1.00 | no | yes |
| QA-LOWSCORE-01 | language-certificate-requirements | 0.20 | 1.00 | 0.33 | yes | 1.00 | no | yes |
| QA-GPA-01 | verification-status | 0.20 | 1.00 | 0.50 | yes | 1.00 | no | yes |
| QA-STATUS-01 | verification-status | 0.20 | 1.00 | 0.50 | yes | 1.00 | no | yes |
| QA-CORR-01 | document-correction | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-CORR-02 | document-correction | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-RESUB-01 | resubmission | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-RESUB-02 | resubmission | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-DEC-01 | verification-decisions | 0.20 | 1.00 | 0.20 | no | 1.00 | no | yes |
| QA-DEC-02 | verification-decisions | 0.20 | 1.00 | 0.50 | no | 1.00 | no | yes |
| QA-POL-01 | academic-document-policies | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
| QA-NEG-01 | insufficient-evidence | 0.00 | n/a | n/a | no | 1.00 | yes | no |
| QA-NEG-02 | insufficient-evidence | 0.00 | n/a | n/a | no | 1.00 | yes | no |
| QA-NOEXT-01 | insufficient-evidence | 0.20 | 1.00 | 1.00 | no | 1.00 | yes | no |
| QA-VISA-01 | insufficient-evidence | 0.00 | n/a | n/a | no | 1.00 | yes | no |
| QA-AMB-01 | difficult-ambiguous | 0.20 | 1.00 | 0.50 | no | 1.00 | no | yes |
| QA-AMB-02 | difficult-ambiguous | 0.20 | 1.00 | 0.25 | yes | 1.00 | no | yes |
| QA-AMB-03 | difficult-ambiguous | n/a | n/a | n/a | yes | 1.00 | no | yes |
| QA-AMB-04 | difficult-ambiguous | 0.20 | 1.00 | 1.00 | yes | 1.00 | no | yes |
