# Phase 4 RAG Q&A evaluation limitations

- Live embedding retrieval was unavailable: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings. Measured retrieval uses Layer B lexical embeddings with the existing KnowledgeBaseService.
- AI_PROVIDER remains stub. ReviewerQaService records prompt metadata and synthesizes answers with deterministic grounded rules; it does not execute a live LLM.
- Layer B retrieval quality is not live semantic embedding quality.
- Procedure sources for correction, resubmission, and verification decisions are evaluation fixtures ingested through KnowledgeBaseService. They are not in the default shipped policy file.
- Gold expected answers are reference labels. Reported answers are the actual ReviewerQaService outputs.
- Faithfulness uses deterministic claim extraction from the actual answer, not a human or LLM judge.
- HTTP reviewer Q&A returned status 503: Embedding provider is set to "stub". Configure EMBEDDING_PROVIDER=openai-compatible and EMBEDDING_API_KEY to generate live embeddings.
