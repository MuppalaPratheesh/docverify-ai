# Phase 4 RAG Q&A metrics (US-10)

These formulas score the existing DocVerify AI reviewer Q&A pipeline. They do not change retrieval, chunking, prompts, or answer-synthesis rules.

Positive retrieval items are knowledge-base chunks whose ingested source ID and section title match the gold labels for that question.

## Retrieval

Default \(K = 5\). Q&A generation is also recorded at the service default of 4 retrieved chunks.

\[
Precision@K = \frac{\text{relevant chunks in the top }K}{K}
\]

\[
Recall@K = \frac{\text{relevant chunks in the top }K}{\text{all relevant ingested chunks for the question}}
\]

\[
MRR = \frac{1}{N}\sum_{i=1}^{N}\frac{1}{rank_i}
\]

where \(rank_i\) is the rank of the first relevant chunk. If no relevant chunk is retrieved, the reciprocal rank is 0.

Queries with an empty gold relevant set are excluded from Recall@K and MRR. They are reported as negative-query retrieval: the current retriever returns top-K chunks even when no gold source is relevant.

## Answer and context quality

\[
Answer\ relevance = \frac{\text{answers that match the gold insufficient-evidence label and required gold facts}}{\text{questions}}
\]

A grounded gold question is answer-relevant only when `insufficientEvidence` is false and every required gold fact appears in the actual answer. An insufficient-evidence gold question is answer-relevant only when the assistant sets `insufficientEvidence` to true and returns the insufficient-evidence refusal.

\[
Context\ relevance = \frac{1}{N}\sum Precision@K
\]

This uses the same gold chunk relevance labels as retrieval Precision@K.

\[
Faithfulness = \frac{\text{extracted answer claims that appear in retrieved chunks, application text, or latest verification checks}}{\text{extracted answer claims}}
\]

Claims are extracted from the actual answer: decimal numbers, document-type codes, verification statuses, test names, ISO dates, and month periods. Semantic version strings such as `1.0.0` are not treated as factual claims. Numeric gold facts match equivalent values, so `6.0` matches an extracted score of `6`. A refusal with no extracted claims is faithful.

\[
Unsupported\ answer\ rate = \frac{\text{answers with at least one unsupported claim, or a grounded answer to an insufficient-evidence question}}{\text{questions}}
\]

\[
Citation\ correctness = \frac{\text{answers whose citations are complete, point to retrieved or application sources, and satisfy the gold citation expectation}}{\text{questions}}
\]

Knowledge-base citations must include `chunkId`, `sourceTitle`, `sourceVersion`, `locationLabel`, and an excerpt that is a prefix of the ingested chunk. Application citations must reference a document on the asked application.

## Failure separation

- **Retrieval failure:** a question with gold relevant chunks does not retrieve any relevant chunk in the top K.
- **Answer-generation failure:** retrieval found at least one relevant chunk, or the question is application-grounded / insufficient-evidence, but answer relevance, faithfulness, or citation correctness failed.
- **Live-path failure:** HTTP retrieval or Q&A could not run because embeddings or the model provider were unavailable. Those outcomes are recorded and are not replaced with invented scores.

## Assumptions

- Gold answers and required facts come from the synthetic admissions policy, the evaluation procedure sources, and labelled synthetic application documents. They are not rewritten to match observed model text.
- `AI_PROVIDER=stub` means the prompt is rendered and metadata is stored, but no live LLM generates the answer. Actual answers come from `ReviewerQaService.synthesizeGroundedAnswer`.
- If `EMBEDDING_PROVIDER=stub`, Layer C live retrieval is unavailable. Measured retrieval uses the same `KnowledgeBaseService` with an in-memory vector store and a local lexical embedder. That Layer B run is labelled separately and is not reported as live embedding quality.
- Procedure sources for correction, resubmission, and verification decisions are evaluation fixtures ingested through `KnowledgeBaseService`. They are not part of the default seeded policy file.
- The Q&A service is advisory. It must not be scored as an automatic admissions decision.
