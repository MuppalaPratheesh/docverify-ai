# DocVerify AI

**Academic Document Verification Platform**  
MIT 5.2 – Senior IT Project | Winter Semester 2026/27  
Repository: https://github.com/MuppalaPratheesh/docverify-ai  
Demo Video: **[TODO: Insert demo video URL here]** *(placeholder — will replace with the real link later)*

DocVerify AI is a TypeScript web app for collecting, reviewing, and verifying academic application documents like transcripts, degree certificates, and language certificates.

It was built across three main stages:
- **Phase 2 (Core platform):** Login and registration with HttpOnly JWT cookies, role-based access (`APPLICANT`, `REVIEWER`, `ADMIN`), application drafts and submission, validated file uploads/replacements, manual review workflows, admin catalogs, audit logs, PostgreSQL + Prisma, Docker Compose, Jest/Supertest tests, and GitHub Actions CI.
- **Phase 3 (AI & RAG):** Versioned prompt templates, pluggable AI and embedding providers (with offline `stub` and `local` modes), digital PDF text extraction plus a local Tesseract OCR adapter, Qdrant vector storage, advisory RAG verification with citations, reviewer field corrections/overrides, and grounded reviewer Q&A (`US-10`).
- **Phase 4 (Evaluation & QA):** Synthetic dataset config, gold labels, offline evaluation scripts, prompt comparisons (`A-baseline`, `B-optimized`, `C-strict`), and `US-01`–`US-10` automated tests.

> *Quick note on this local copy:* Several source files (`backend/src/**`, `backend/prisma/schema.prisma`, `.github/workflows/ci.yml`, `frontend/src/**`, `docs/phase-4/**`) aren't in this checkout. Everything below matches the configs, Dockerfiles, scripts, and `docs/*.md` files that are here; Phase 3 table columns and raw CI steps should be double-checked once those files are restored.

---

## Contents

1. [How It Works](#1-how-it-works)
2. [Tech Stack](#2-tech-stack)
3. [System Architecture](#3-system-architecture)
4. [Database & ER Diagram](#4-database--er-diagram)
5. [RAG & AI Architecture](#5-rag--ai-architecture)
6. [API Reference](#6-api-reference)
7. [Roles & Permissions](#7-roles--permissions)
8. [CI/CD Pipeline](#8-cicd-pipeline)
9. [Environment Variables](#9-environment-variables)
10. [Local Setup](#10-local-setup)
11. [Docker Compose & Deployment](#11-docker-compose--deployment)
12. [Migrations & Seed Data](#12-migrations--seed-data)
13. [Setting Up the RAG Knowledge Base](#13-setting-up-the-rag-knowledge-base)
14. [Testing & Evaluation](#14-testing--evaluation)
15. [Known Limitations & More Docs](#15-known-limitations--more-docs)

---

## 1. How It Works

Applicants sign up, start an application, and upload their supporting files (`PDF`, `JPG`, or `PNG`). Files are checked by magic bytes (not just their extension) and stored outside public web folders, so downloads always go through backend auth checks.

Reviewers pick up submitted applications, optionally run text extraction and RAG verification against uploaded policy rules, ask questions grounded in those rules, request missing documents, or fix extracted fields. The AI is strictly advisory — it never auto-approves or rejects anyone. A human reviewer always makes the final call (`APPROVED`, `NEEDS_INFORMATION`, or `REJECTED`).

Admins handle user roles, document types, verification rules, reference sources (including ingesting them into Qdrant), and audit logs.

### Application status flow

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create application
    DRAFT --> SUBMITTED: Submit (requires >= 1 active document)
    SUBMITTED --> UNDER_REVIEW: Reviewer opens application
    UNDER_REVIEW --> NEEDS_INFORMATION: Document request or NEEDS_INFORMATION decision
    NEEDS_INFORMATION --> UNDER_REVIEW: Applicant uploads requested/replacement document
    UNDER_REVIEW --> COMPLETED: APPROVED or REJECTED decision
    COMPLETED --> [*]
```

---

## 2. Tech Stack

| Layer | What we use |
|---|---|
| Frontend | React `^19.3.1`, React Router `^7.18.5`, Vite `^8.3.6`, TypeScript `~5.8.3` |
| Web server | Nginx `1.27-alpine` (SPA routing + `/health`) |
| Backend | Node.js `>=20`, Express `^5.3.0`, TypeScript `~5.8.3` |
| Database & ORM | PostgreSQL `16-alpine`, Prisma `^6.19.0` |
| Vector store | Qdrant `v1.13.2` (HTTP `:6333`, gRPC `:6334`) |
| Security & validation | Zod `^4.6.7`, Helmet `^8.3.0`, CORS `^2.8.6`, bcrypt `^6.0.0`, JWT (`jsonwebtoken` `^9.0.3`) in HttpOnly cookies |
| Files & extraction | Multer `^2.5.0`, magic-byte checks, `pdf-parse` `^1.1.1`, `uuid` `^14.0.3`, local Tesseract OCR (`tesseract-ocr`, `tesseract-ocr-eng`) |
| AI & embeddings | Pluggable `stub`, `local` (`local-lexical-v1`), or `openai-compatible` providers with JSON prompts in `backend/prompts/` |
| Logging | Morgan `^1.12.1` |
| Containers & CI | Docker, Docker Compose v2, GitHub Actions (`.github/workflows/ci.yml`) |
| Testing | Jest `^30.5.2`, ts-jest, Supertest `^7.3.2`, Node `tsx --test`, ESLint, Prettier |

---

## 3. System Architecture

In Docker Compose, all four services talk to each other over an internal bridge network (`docverify_net`). Only the mapped ports are exposed to your machine.

```mermaid
flowchart TB
    User["Browser Client (Applicant / Reviewer / Admin)"]

    subgraph DockerHost["Docker Compose Network: docverify_net"]
        FE["Frontend Container - Nginx 1.27 (:3000) serving React 19 SPA"]
        BE["Backend Container - Express 5 API (:4000, non-root user)"]

        subgraph Middleware["Express Middleware & Services"]
            MW["Helmet / CORS / Cookie Parser / JWT Auth / RBAC / Zod / Multer"]
            Core["Core Services: Auth, Applications, Documents, Reviewer, Admin, Audit"]
            AI["AI & RAG Services: Extraction, OCR, Knowledge Base, Verification, Q&A"]
        end

        PG[("PostgreSQL 16 (:5432 internal / :5433 host) - volume: postgres_data")]
        QD[("Qdrant v1.13.2 (:6333 HTTP / :6334 gRPC) - volume: qdrant_data")]
        FS[("Upload Storage (/app/uploads) - bind/volume mount")]
        PR[("Prompt Templates (/app/prompts) & Synthetic Policy (/app/data)")]
        OCR["Local Tesseract OCR CLI (tesseract-ocr-eng)"]
    end

    ExtLLM["Optional OpenAI-Compatible LLM / Embedding Endpoint"]

    User -->|"HTTP/HTTPS"| FE
    User -->|"REST API + HttpOnly JWT Cookie"| BE
    BE --> MW --> Core
    MW --> AI
    Core -->|"Prisma ORM"| PG
    Core -->|"Authorized read/write"| FS
    AI -->|"Persist extractions, reports, Q&A, corrections"| PG
    AI -->|"Read uploaded PDF/JPG/PNG"| FS
    AI -->|"Vector upsert & similarity search"| QD
    AI -->|"Load versioned JSON prompts"| PR
    AI -->|"Scanned PDF / Image OCR"| OCR
    AI -.->|"Only when provider=openai-compatible"| ExtLLM
```

### Repo layout

```text
docverify-ai/
├── frontend/               React 19 + Vite app, Nginx config, Dockerfile
├── backend/                Express 5 API, Prisma, prompts, tests, Dockerfile
│   ├── data/               Synthetic admissions policy (synthetic-admissions-rules.v1.md)
│   ├── evaluation/         Phase 4 eval config and gold labels
│   ├── prisma/             Schema, migrations, and seed script
│   ├── prompts/            Versioned prompt templates + A/B/C comparison sets
│   ├── src/                Routes, middleware, validators, services, utils
│   └── tests/              Unit, integration, database, and E2E tests
├── docs/                   Detailed design, API, DB, Docker, testing, and sprint docs
├── scripts/evaluation/     Phase 4 extraction, verification, RAG, and prompt eval runners
├── tests/evaluation/       Evaluation metric unit tests (tsx --test)
├── .github/workflows/      GitHub Actions CI (ci.yml)
├── docker-compose.yml      Four-service Compose stack
├── .env.example            Root Compose env template
└── package.json            Shared monorepo scripts
```

---

## 4. Database & ER Diagram

PostgreSQL holds all relational data, managed with Prisma (`cuid()` string IDs). Below is the Phase 2 core schema documented in [`docs/database-design.md`](docs/database-design.md) and [`docs/database.md`](docs/database.md).

```mermaid
erDiagram
    User ||--o{ Application : "applies (applicantId, Restrict)"
    User ||--o{ Document : "uploads (uploadedById, Restrict)"
    User ||--o{ ReviewAction : "reviews (reviewerId, Restrict)"
    User ||--o{ DocumentRequest : "requests (reviewerId, Restrict)"
    User ||--o{ AuditLog : "acts (actorId, SetNull)"

    Application ||--o{ Document : "contains (Cascade)"
    Application ||--o{ ReviewAction : "has (Cascade)"
    Application ||--o{ DocumentRequest : "tracks (Cascade)"

    DocumentType ||--o{ Document : "classifies (Restrict)"
    DocumentType ||--o{ DocumentRequest : "specifies (Restrict)"
    DocumentType ||--o{ VerificationRule : "governs (Restrict)"

    Document |o--o{ Document : "supersedes (supersededDocumentId, SetNull)"

    User {
        string id PK "cuid"
        string name "user display name"
        string email UK "lowercased, unique"
        string passwordHash "bcrypt hash (never exposed)"
        enum role "APPLICANT | REVIEWER | ADMIN"
        datetime createdAt
    }

    Application {
        string id PK "cuid"
        string applicationNumber UK "APP-YYYYMMDD-..."
        string applicantId FK "references User.id"
        enum status "DRAFT | SUBMITTED | UNDER_REVIEW | NEEDS_INFORMATION | COMPLETED"
        string notes "applicant notes (editable in DRAFT)"
        string reviewerNotes "internal reviewer notes"
        datetime createdAt
    }

    DocumentType {
        string id PK "cuid"
        string code UK "e.g. TRANSCRIPT, LANGUAGE_CERTIFICATE, DEGREE_CERTIFICATE"
        boolean active "inactive blocked for new uploads"
    }

    Document {
        string id PK "cuid"
        string applicationId FK "references Application.id"
        string documentTypeId FK "references DocumentType.id"
        string uploadedById FK "references User.id"
        string supersededDocumentId FK "nullable self-ref"
        string originalFilename
        string storedFilename "UUID filename"
        string storagePath "path under UPLOAD_DIR"
        string mimeType "PDF / JPEG / PNG"
        int fileSize "bytes (max 10 MB default)"
        enum status "ACTIVE | REPLACED"
        datetime uploadedAt
    }

    ReviewAction {
        string id PK "cuid"
        string applicationId FK "references Application.id"
        string reviewerId FK "references User.id"
        enum decision "APPROVED | NEEDS_INFORMATION | REJECTED"
        string comment "optional"
        datetime createdAt
    }

    DocumentRequest {
        string id PK "cuid"
        string applicationId FK "references Application.id"
        string reviewerId FK "references User.id"
        string documentTypeId FK "references DocumentType.id"
        string message "explanation for applicant"
        enum status "OPEN | RESOLVED"
        datetime createdAt
    }

    VerificationRule {
        string id PK "cuid"
        string documentTypeId FK "references DocumentType.id"
        string title
        string description
        datetime effectiveDate
        boolean isActive
    }

    ReferenceSource {
        string id PK "cuid"
        string title "unique with version"
        string version "unique with title"
        datetime effectiveDate
    }

    AuditLog {
        string id PK "cuid"
        string actorId FK "nullable references User.id"
        string action "event name"
        string entityType
        string entityId
        json metadata
        datetime createdAt
    }
```

### Migrations in the repo

Phase 3 added five more migrations on top of the core schema for extraction, RAG chunks, verification reports, human corrections, and Q&A history:

| Migration | What it adds |
|---|---|
| `20261115170835_init_core_schema` | Core tables and enums |
| `20261120065054_add_reviewer_notes` | `reviewerNotes` on `Application` |
| `20261211070000_add_document_extraction` | Stored text extraction / OCR results |
| `20261211073000_add_rag_knowledge_chunks` | RAG knowledge chunks linked to reference sources |
| `20261211080000_add_verification_reports` | Advisory verification reports + prompt/model metadata |
| `20261211083000_add_reviewer_corrections_and_overrides` | Reviewer field corrections and decision overrides |
| `20261211090000_add_reviewer_question_logs` | Reviewer Q&A logs (`insufficientEvidence`, citations, metadata) |

*(Because `backend/prisma/schema.prisma` isn't in this local checkout, the exact column names for the five Phase 3 tables aren't listed here.)*

---

## 5. RAG & AI Architecture

The AI side is split into four steps: ingesting policy docs, extracting text from applicant uploads, running RAG-backed verification or Q&A, and keeping a human reviewer in charge of the final decision.

```mermaid
flowchart LR
    subgraph Ingestion["1. Knowledge Base Ingestion (Admin)"]
        Src["Reference Source (.pdf / .txt / .md or inline text)"]
        RExt["referenceTextExtractor"]
        Chunk["textChunker"]
        Emb1["embeddingProvider (local-lexical-v1 / openai-compatible / stub)"]
        QDB[("Qdrant: admissions_knowledge_base")]
        PGChunk[("PostgreSQL: RAG chunk records")]
        Src --> RExt --> Chunk --> Emb1 --> QDB
        Chunk --> PGChunk
    end

    subgraph Extraction["2. Document Extraction & Parsing"]
        Doc["Uploaded Document (PDF / JPG / PNG)"]
        Route{"Digital PDF or Image/Scanned?"}
        PDFExt["pdfTextExtractor (pdf-parse)"]
        Tess["ocrAdapter (tesseract-local CLI)"]
        Conf{"Confidence >= OCR_MIN_CONFIDENCE (0.65)?"}
        Flag["Flag LOW_CONFIDENCE"]
        Parser["fieldParser (structured fields)"]
        PGExt[("PostgreSQL: extraction records")]

        Doc --> Route
        Route -->|"Digital PDF"| PDFExt --> Parser
        Route -->|"Image / Scanned"| Tess --> Conf
        Conf -->|"Yes"| Parser
        Conf -->|"No"| Flag --> Parser
        Parser --> PGExt
    end

    subgraph Verify["3. Advisory RAG Verification & Q&A (Reviewer)"]
        ReqV["Verify Application / Ask Question (US-10)"]
        Ret["knowledgeBaseService (top-k vector retrieval)"]
        PReg["promptRegistry (AI_PROMPTS_DIR versioned JSON)"]
        AISvc["aiService (stub / openai-compatible)"]
        Out["Advisory Report or Grounded Answer with Citations"]
        Guard["Insufficient Evidence Check"]
        PGAI[("PostgreSQL: verification reports & Q&A logs")]

        ReqV --> Ret
        QDB -.->|"Similarity search"| Ret
        PGExt -.->|"Extracted applicant fields"| AISvc
        Ret --> PReg --> AISvc --> Guard --> Out --> PGAI
    end

    subgraph HITL["4. Human-in-the-Loop Governance"]
        Corr["Reviewer Field Corrections & Overrides"]
        Dec["Final Human Decision (APPROVED / NEEDS_INFORMATION / REJECTED)"]
        Audit[("PostgreSQL: AuditLog")]
        Out --> Corr --> Dec --> Audit
    end
```

### Prompts & provider modes

Prompt templates live outside the code in `backend/prompts/`:
- `document-classification.v1.json`
- `applicant-field-extraction.v1.json`
- `admission-requirement-verification.v1.json`
- `verification-report-generation.v1.json`
- `reviewer-question-answering.v1.json`
- Phase 4 comparison sets under `backend/prompts/phase-4-comparison/` (`A-baseline`, `B-optimized`, `C-strict`)

You can run the AI/embedding stack in three ways:

| Mode | Settings | How it behaves |
|---|---|---|
| **Offline / CI** (default in `.env.test`) | `AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled` | No API keys or Tesseract needed. Live RAG, verify, and Q&A routes return `503`. |
| **Docker Compose local** | `EMBEDDING_PROVIDER=local` (`local-lexical-v1`, 64-dim), `OCR_ADAPTER=tesseract-local`, `AI_PROVIDER=stub` | Uses Qdrant search and container-installed Tesseract without external API keys. |
| **OpenAI-compatible** | `AI_PROVIDER=openai-compatible`, `EMBEDDING_PROVIDER=openai-compatible`, `AI_API_KEY` (+ optional base URLs) | Calls your configured LLM and embedding endpoints using keys from env vars only. |

---

## 6. API Reference

**Base URL:** `http://localhost:4000/api`  
Requests and responses are JSON unless uploading files (`multipart/form-data`). Auth uses an HttpOnly cookie (`COOKIE_NAME`, default `docverify_session`), so browser callers need `credentials: 'include'`.

Responses follow a consistent wrapper, and `passwordHash` is never returned:

```json
// Success
{ "success": true, "data": {} }

// Error
{ "success": false, "error": { "message": "..." } }
```

### Health & Auth

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/health` | Public | Liveness check |
| `POST` | `/auth/register` | Public | Always creates an `APPLICANT` and sets the cookie. Rejects client-supplied `role` (`400`) and duplicate email (`409`). |
| `POST` | `/auth/login` | Public | Verifies credentials and sets the cookie (`401` if invalid) |
| `POST` | `/auth/logout` | Signed in | Clears the cookie and logs `USER_LOGOUT` |
| `GET` | `/auth/me` | Signed in | Returns the current user (used on page reload) |

Passwords need at least 8 characters with uppercase, lowercase, and a number:

```json
{
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "password": "SecurePass1"
}
```

### Document types, Applications & Documents

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/document-types` | Signed in | Active document types for the upload form |
| `POST` | `/applications` | `APPLICANT` (`ADMIN` allowed by service) | Create a `DRAFT` application (`{ "notes": "..." }`) |
| `GET` | `/applications` | Signed in | List applications visible to the caller |
| `GET` | `/applications/:id` | Owner / `REVIEWER` / `ADMIN` | Detail view (`403` for other applicants) |
| `PATCH` | `/applications/:id` | Owner | Edit applicant notes while `DRAFT` |
| `POST` | `/applications/:id/submit` | Owner | Moves `DRAFT` → `SUBMITTED` (needs at least one active doc) |
| `POST` | `/applications/:id/documents` | `APPLICANT` / `ADMIN` | Multipart upload: `file`, `documentTypeId`, optional `replaceDocumentId`. PDF/JPG/PNG only, max `MAX_FILE_SIZE_BYTES` (10 MB default), only during `DRAFT` or `NEEDS_INFORMATION`. |
| `GET` | `/applications/:id/requests` | Owner / `REVIEWER` / `ADMIN` | Document requests for this application |
| `GET` | `/documents/:id/download` | Owner / `REVIEWER` / `ADMIN` | Streams the file after auth check |
| `POST` | `/documents/:id/extract` | Signed in (Phase 3) | Runs PDF text extraction / local OCR and field parsing |
| `GET` | `/documents/:id/extraction` | Signed in (Phase 3) | Returns stored extraction result |

### Reviewer (`/api/reviewer`)

Needs `REVIEWER` or `ADMIN` (`APPLICANT` gets `403`).

| Method | Path | Notes |
|---|---|---|
| `GET` | `/reviewer/dashboard` | Queue counts and recent decisions |
| `GET` | `/reviewer/applications` | Queue list; supports `?status=...&q=...` |
| `GET` | `/reviewer/applications/:id` | Opens detail and moves `SUBMITTED` → `UNDER_REVIEW` |
| `PATCH` | `/reviewer/applications/:id/notes` | Saves internal `reviewerNotes` |
| `POST` | `/reviewer/applications/:id/decisions` | Records `APPROVED`, `NEEDS_INFORMATION`, or `REJECTED` (blocked once `COMPLETED`) |
| `POST` | `/reviewer/applications/:id/requests` | Requests a missing/replacement doc (`documentTypeId`, `message` min 10 chars); moves app to `NEEDS_INFORMATION` |
| `POST` | `/reviewer/applications/:id/verify` | Runs advisory RAG verification (Phase 3; `503` if embeddings stubbed) |
| `POST` | `/reviewer/applications/:id/corrections` | Saves field correction while keeping original AI value (Phase 3) |
| `POST` | `/reviewer/applications/:id/questions` | Grounded Q&A for `US-10` (Phase 3; min 3 chars; `503` if retrieval stubbed) |

Sample payloads:

```json
// POST /api/reviewer/applications/:id/decisions
{ "decision": "APPROVED", "comment": "All academic requirements verified manually." }

// POST /api/reviewer/applications/:id/requests
{ "documentTypeId": "<cuid>", "message": "Please upload a valid language certificate." }
```

### Admin (`/api/admin`)

`ADMIN` only.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/admin/dashboard` | Totals for users, applications by status, and catalog |
| `GET` | `/admin/users` | Search/list users (`?q=...&role=...`) |
| `PATCH` | `/admin/users/:userId/role` | Change role (`{ "role": "REVIEWER" }`); you can't change your own role (`400`) |
| `GET` / `POST` | `/admin/document-types` | List / create document types |
| `PATCH` | `/admin/document-types/:id` | Update or toggle active flag |
| `GET` / `POST` | `/admin/verification-rules` | List / create verification rules |
| `PATCH` | `/admin/verification-rules/:id` | Update a verification rule |
| `GET` / `POST` | `/admin/reference-sources` | List / create versioned reference sources (`title`, `version`, `effectiveDate`) |
| `PATCH` | `/admin/reference-sources/:id` | Update a reference source |
| `POST` | `/admin/reference-sources/:id/ingest` | Ingest into Qdrant (multipart `.pdf`/`.txt`/`.md` or JSON `{ "content": "..." }`; Phase 3) |
| `POST` | `/admin/knowledge-base/retrieve` | Test retrieval (`{ "query": "minimum IELTS score", "limit": 5 }`; Phase 3) |
| `GET` | `/admin/audit-logs` | Searchable audit log |

### Status codes

| Code | When you'll see it |
|---|---|
| `200` / `201` | OK / created |
| `400` | Bad input, invalid state change, self-role edit, or too-short query/question |
| `401` | Missing or invalid session cookie |
| `403` | Signed in, but wrong role or not the owner |
| `404` | Not found |
| `409` | Conflict (like a duplicate email) |
| `503` | Called a live AI/RAG endpoint while the provider is still set to `stub` |

---

## 7. Roles & Permissions

| Action | Applicant | Reviewer | Admin |
|---|---|---|---|
| Public register / login | Yes | Login only | Login only |
| Own applications & uploads | Yes | No | Limited (allowed by service) |
| Download another applicant's file | No (`403`) | Yes | Yes |
| Reviewer queue, verify, corrections, Q&A, decisions | No (`403`) | Yes | Yes |
| Admin panels, RAG ingestion, audit logs | No (`403`) | No (`403`) | Yes |
| Change own role | No | No | No (`400`) |

All checks happen in Express middleware and backend services, not just by hiding buttons in the UI.

---

## 8. CI/CD Pipeline

The workflow lives at `.github/workflows/ci.yml` and runs on pushes to `main`, PRs targeting `main`, and manual `workflow_dispatch`.

```mermaid
flowchart LR
    T["Trigger: push / PR to main / workflow_dispatch"]

    J1["Job 1: Frontend Quality (lint, typecheck, build)"]
    J2["Job 2: Backend Quality (lint, typecheck)"]
    J3["Job 3: Backend Tests (Postgres docverify_test: unit, integration, DB, E2E, evaluation metrics)"]
    J4["Job 4: Prisma Validation (validate, migrate deploy, migrate status)"]
    J5["Job 5: Docker Verification (compose config, build frontend & backend images)"]
    J6["Job 6: CI Success Gate"]

    T --> J1 & J2 & J3 & J4 & J5
    J1 & J2 & J3 & J4 & J5 --> J6
```

**How CI runs:**
- Spins up a PostgreSQL service on port `5432` with database `docverify_test` and synthetic `SEED_*` passwords.
- Keeps AI, embeddings, and OCR offline (`AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled`) so no secrets are needed.
- Fails the success gate if any lint, typecheck, test, migration, or Docker build step fails.

**Recorded runs & honest status:**
- Verified green Phase 2 run on `main` (PR #15): https://github.com/MuppalaPratheesh/docverify-ai/actions/runs/44698784811
- The later Phase 4 test snapshot in [`docs/testing.md`](docs/testing.md) (19 Dec 2026) had no skipped tests: 134/136 Jest cases passed (failing on an unsupported `US-10` housing-lottery refusal check) and 23/23 evaluation metric tests passed.

**Deployment (CD):** There's no automated deploy workflow yet — CI validates the build and Docker images, and deployment runs via `docker-compose.yml` on the target host.

To inspect runs from the CLI:
```bash
gh run list --branch main
gh run view <run-id>
```

---

## 9. Environment Variables

Start from the example files and never commit real `.env` files or API keys:
- `.env.example` → `.env` (Docker Compose)
- `backend/.env.example` → `backend/.env` (local backend)
- `backend/.env.test` (isolated test DB `docverify_test`)
- `frontend/.env.example` → `frontend/.env` (Vite client vars)

| Variable | Default (`.env.example`) | What it's for |
|---|---|---|
| `NODE_ENV` | `production` (Compose) / `development` (local) | Runtime mode |
| `FRONTEND_HOST_PORT` / `BACKEND_HOST_PORT` | `3000` / `4000` | Host ports |
| `POSTGRES_HOST_PORT` | `5433` | Avoids colliding with a local Postgres on `5432` |
| `QDRANT_HOST_PORT` / `QDRANT_GRPC_HOST_PORT` | `6333` / `6334` | Qdrant HTTP and gRPC ports |
| `FRONTEND_URL` / `CORS_ORIGIN` | `http://localhost:3000` | Allowed browser origin (with credentials) |
| `VITE_API_BASE_URL` | `http://localhost:4000/api` | Baked into the frontend bundle at build time |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `docverify_db` / `docverify_user` / *(required)* | DB credentials |
| `DATABASE_URL` | *(depends on host/Docker)* | `postgres:5432` inside Compose, `localhost:5433` locally |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | *(required, >= 16 chars)* / `15m` | Token signing key and lifetime |
| `COOKIE_NAME` / `COOKIE_SECURE` / `COOKIE_HTTP_ONLY` / `COOKIE_SAME_SITE` | `docverify_session` / `false` / `true` / `lax` | Session cookie flags (`COOKIE_SECURE=true` behind HTTPS) |
| `UPLOAD_DIR` / `MAX_FILE_SIZE_BYTES` | `/app/uploads` (Compose) or `./uploads` / `10485760` | Upload folder and 10 MB cap |
| `QDRANT_URL` / `QDRANT_API_KEY` / `QDRANT_COLLECTION` | `http://qdrant:6333` / *(empty)* / `admissions_knowledge_base` | Vector DB connection |
| `EMBEDDING_PROVIDER` | `stub` (Compose sets `local`) | `stub`, `local`, or `openai-compatible` |
| `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | `your_embedding_model_here` / `384` (Compose: `local-lexical-v1` / `64`) | Embedding model and vector size |
| `EMBEDDING_API_KEY` / `EMBEDDING_BASE_URL` / `EMBEDDING_TIMEOUT_MS` | *(empty)* / *(empty)* / `30000` | Optional embedding API settings |
| `AI_PROVIDER` / `AI_MODEL` | `stub` / `your_model_name_here` | `stub` or `openai-compatible` |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_TIMEOUT_MS` | *(empty)* / *(empty)* / `30000` | Optional LLM API settings |
| `AI_PROMPTS_DIR` | `/app/prompts` (Compose) / `./prompts` (local) | Folder with versioned prompt JSONs |
| `OCR_ADAPTER` / `OCR_TESSERACT_PATH` | `tesseract-local` / `tesseract` | `tesseract-local` or `disabled` |
| `OCR_MIN_CONFIDENCE` / `OCR_TIMEOUT_MS` | `0.65` / `30000` | Below `0.65`, OCR gets flagged `LOW_CONFIDENCE` |
| `BCRYPT_SALT_ROUNDS` | `12` (`10` in `.env.test`) | bcrypt cost factor |
| `SEED_ON_START` | `true` | Auto-seed when the backend container starts |
| `SEED_ADMIN_*`, `SEED_REVIEWER_*`, `SEED_APPLICANT_*` | `admin@docverify.local`, etc. | Synthetic demo accounts |

---

## 10. Local Setup

You'll need **Node.js 20+**, **npm**, **Git**, and **Docker** (with Compose v2). If you want local OCR without Docker, install `tesseract-ocr` (`tesseract-ocr-eng`) too.

**1. Clone and copy env files**

```bash
git clone https://github.com/MuppalaPratheesh/docverify-ai.git
cd docverify-ai

cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Generate a JWT secret (`openssl rand -base64 32`) and put it in both `.env` and `backend/.env`. Also fill in `POSTGRES_PASSWORD` and the three `SEED_*_PASSWORD` values.

**2. Start Postgres and Qdrant**

```bash
docker compose up -d postgres qdrant
```

Postgres is mapped to `localhost:5433` so it won't clash with a local install on `5432`.

**3. Start the backend (`http://localhost:4000`)**

```bash
cd backend
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev
```

**4. Start the frontend (`http://localhost:3000`)**

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

**5. Quick health check**

```bash
curl -fsS http://localhost:4000/api/health
curl -fsS http://localhost:6333/readyz
```

From the repo root, you can also use the shortcuts `npm run db:up`, `npm run db:setup`, `npm run dev:backend`, and `npm run dev:frontend`.

---

## 11. Docker Compose & Deployment

### Running the full stack

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, JWT_SECRET, and SEED_*_PASSWORD first

docker compose up --build -d
docker compose ps
docker compose logs -f backend
```

| Service | Host port | What it runs | Data persistence |
|---|---|---|---|
| `frontend` | `3000` | Multi-stage Vite build on Nginx `1.27-alpine` | Stateless |
| `backend` | `4000` | Express 5 API + Tesseract OCR (non-root `docverify` user) | `./backend/uploads:/app/uploads` |
| `postgres` | `5433` → `5432` | PostgreSQL `16-alpine` | `postgres_data` volume |
| `qdrant` | `6333` / `6334` | Qdrant `v1.13.2` | `qdrant_data` volume |

*(Heads up: `docker-compose.yml` also declares a `backend_uploads` named volume, while the backend service currently bind-mounts `./backend/uploads:/app/uploads` — worth aligning depending on how you deploy.)*

When the backend container boots (`backend/docker-entrypoint.sh`), it waits up to 60 seconds for Postgres, runs `prisma migrate deploy`, seeds if `SEED_ON_START=true`, and starts `node dist/server.js`. Nginx waits for `/api/health` to go green.

### Check that everything is healthy

```bash
curl -fsS http://localhost:3000/health          # ok
curl -fsS http://localhost:4000/api/health      # API health JSON
curl -fsS http://localhost:6333/readyz          # Qdrant ready
docker exec docverify-postgres pg_isready -U docverify_user -d docverify_db
```

Handy Compose commands (or root scripts `npm run docker:up`, `docker:up:detached`, `docker:down`, `docker:ps`, `docker:logs`):

```bash
docker compose config          # validate Compose file
docker compose build backend   # rebuild just the API
docker compose restart backend
docker compose down            # stop, keep data
docker compose down -v         # stop and wipe volumes
```

### Before deploying for real

If you're putting this on a server instead of running locally:
1. Put HTTPS in front of both services (Caddy, Nginx, or a cloud load balancer).
2. Set `COOKIE_SECURE=true`, keep `COOKIE_HTTP_ONLY=true`, update `CORS_ORIGIN` and `FRONTEND_URL` to your real domain, and rebuild the frontend with `--build-arg VITE_API_BASE_URL=https://api.your-domain/api` (Vite bakes it into the static build).
3. Replace every placeholder password/secret using a secret manager or host env, and flip `SEED_ON_START=false` after initial setup.
4. Keep Postgres (`5433`) and Qdrant (`6333`/`6334`) off the public internet, and set `QDRANT_API_KEY` if Qdrant runs across a network.
5. Set up backups for `postgres_data`, `qdrant_data`, and `/app/uploads` (switch to object storage if you ever scale past one API instance).
6. Watch container healthchecks, logs, and `AuditLog` entries.

---

## 12. Migrations & Seed Data

```bash
cd backend
npx prisma generate         # regenerate client
npx prisma validate         # check schema syntax
npx prisma migrate dev      # local dev migrations
npx prisma migrate deploy   # Docker / CI / prod
npx prisma migrate status
npx prisma db seed
npx prisma studio           # browse data in the UI
```

Seeding creates three synthetic accounts (passwords come from `SEED_*_PASSWORD`):

| Role | Default email |
|---|---|
| `ADMIN` | `admin@docverify.local` |
| `REVIEWER` | `reviewer@docverify.local` |
| `APPLICANT` | `applicant@docverify.local` |

It also seeds `DEGREE_CERTIFICATE`, `TRANSCRIPT`, and `LANGUAGE_CERTIFICATE` document types plus a baseline `ReferenceSource`.

---

## 13. Setting Up the RAG Knowledge Base

1. Make sure Postgres and Qdrant are running (`docker compose up -d postgres qdrant`).
2. Compose already uses `EMBEDDING_PROVIDER=local` (`local-lexical-v1`, no key needed). For semantic embeddings instead, set `EMBEDDING_PROVIDER=openai-compatible`, `EMBEDDING_API_KEY`, and the right `EMBEDDING_DIMENSIONS`.
3. Sign in as an `ADMIN` via `POST /api/auth/login`.
4. Create a reference source via `POST /api/admin/reference-sources` (`title`, `version`, `effectiveDate`).
5. Ingest `backend/data/synthetic-admissions-rules.v1.md` (or your own `.pdf`/`.txt`/`.md`/JSON text) with `POST /api/admin/reference-sources/:id/ingest`.
6. Sanity-check search with `POST /api/admin/knowledge-base/retrieve`:
   ```json
   { "query": "minimum IELTS score", "limit": 5 }
   ```
7. Now a `REVIEWER` can run extraction (`POST /api/documents/:id/extract`), verify an application (`POST /api/reviewer/applications/:id/verify`), save corrections (`POST /api/reviewer/applications/:id/corrections`), ask questions (`POST /api/reviewer/applications/:id/questions`), and submit the final decision (`POST /api/reviewer/applications/:id/decisions`).

---

## 14. Testing & Evaluation

Tests run against a separate Postgres database (`docverify_test`, never `docverify_db`) with synthetic files only.

```bash
# From the repo root
npm run lint
npm run typecheck
npm run build
npm test                    # full Jest suite
npm run test:unit
npm run test:integration
npm run test:database
npm run test:e2e
npm run test:phase4         # config & gold-label alignment
npm run test:evaluation     # evaluation metric tests (tsx --test)
```

Phase 4 evaluation runners and dataset helpers:

```bash
npm run eval:phase4:extraction     # OCR / extraction / classification
npm run eval:phase4:verification   # verification accuracy (US-05 to US-08)
npm run eval:phase4:rag            # RAG Q&A (US-10)
npm run eval:phase4:prompts        # A-baseline vs B-optimized vs C-strict

npm run dataset:phase4:generate
npm run dataset:phase4:validate
```

### Common gotchas
- **`docverify_test` missing:** Create that database first before running `npm test` — the app DB user doesn't have permission to create databases.
- **Port `5432` already taken:** Connect your local backend to Docker Postgres on `localhost:5433`.
- **`503` from AI/RAG endpoints:** That's expected whenever `EMBEDDING_PROVIDER` or `AI_PROVIDER` is still set to `stub`.
- **OCR fails outside Docker:** Install `tesseract-ocr` (`tesseract-ocr-eng`) locally, or run the backend in Docker where it's already installed. Scanned PDFs also need page rasterization before CLI OCR.

---

## 15. Known Limitations & More Docs

- **Advisory AI only:** Nothing is auto-approved or rejected, and the system doesn't claim to verify document authenticity.
- **No browser E2E tests:** E2E coverage runs at the API level with Supertest; frontend checks are lint, typecheck, and build (no Playwright/Cypress).
- **Local file storage:** Uploads live on disk / a Docker volume rather than object storage.
- **No email notifications:** Users check status directly in the app.

### Further reading in `docs/`

| File | Covers |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | Phase 2 system architecture |
| [`docs/database-design.md`](docs/database-design.md) | Schema design and integrity rules |
| [`docs/database.md`](docs/database.md) | Postgres setup and model details |
| [`docs/api-documentation.md`](docs/api-documentation.md) | Phase 2 REST API spec |
| [`docs/authentication.md`](docs/authentication.md) | Cookie auth & RBAC |
| [`docs/applications.md`](docs/applications.md) | Applicant flow & upload checks |
| [`docs/reviewer.md`](docs/reviewer.md) | Manual review workflow |
| [`docs/admin.md`](docs/admin.md) | Admin panel & audit actions |
| [`docs/docker-setup.md`](docs/docker-setup.md) | Docker Compose walkthrough |
| [`docs/development.md`](docs/development.md) | Local dev quickstart |
| [`docs/testing.md`](docs/testing.md) | Test strategy & Phase 4 results |
| [`docs/sprint-documentation.md`](docs/sprint-documentation.md) | Phase 2 sprint report & PR history |
