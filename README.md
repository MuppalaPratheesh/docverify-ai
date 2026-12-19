# DocVerify AI

### Academic Document Verification Platform (Phase 2 & Phase 3)

**MIT 5.2 – Senior IT Project | Winter Semester 2026/27**  
**Repository:** https://github.com/MuppalaPratheesh/docverify-ai

DocVerify AI is a web application that helps educational institutions collect, review, verify, and administer academic documents submitted by applicants. Phase 2 delivers authentication, applications, document uploads, manual reviewer workflows, administration, Docker packaging, automated tests, and CI. Phase 3 adds Member 1's admissions AI & RAG workflow: versioned prompt templates, configurable AI & embedding services, digital PDF text extraction + local OCR adapter interface, Qdrant RAG knowledge base ingestion/retrieval, RAG-based application verification with citations, reviewer field corrections/overrides, and grounded reviewer Q&A (US-10).

---

## 1. Project overview

Applicants register, create applications and upload academic transcripts or language certificates (PDF, JPG or PNG). Reviewers inspect submitted files, leave notes, request additional documents and record approve / needs-information / reject decisions. Administrators manage users, document types, verification rules, reference sources and audit logs.

The system is a TypeScript monorepo with a React frontend and an Express API backed by PostgreSQL (Prisma). Uploaded files are stored on disk (or a Docker volume) and are never served as public static assets.

## 2. Product objectives

- Let applicants submit and track academic applications.
- Let reviewers perform structured manual review.
- Let administrators configure catalog data and roles.
- Enforce authentication and authorization on the backend.
- Provide a reproducible Docker-based local environment.
- Establish automated tests and GitHub Actions CI.
- Keep the architecture ready for Phase 3 AI features without claiming they exist today.

## 3. Implemented Phase 2 features

| Area | Status |
|---|---|
| Applicant registration and login (JWT HttpOnly cookie) | Implemented |
| Role-based access (APPLICANT, REVIEWER, ADMIN) | Implemented |
| Application create / draft / submit | Implemented |
| Document upload, replacement and authorized download | Implemented |
| MIME/signature validation for PDF, JPG, PNG | Implemented |
| Reviewer queue, notes, decisions and document requests | Implemented |
| Administration (users, types, rules, sources, audit logs, dashboard) | Implemented |
| PostgreSQL schema, migrations and seed users | Implemented |
| Docker Compose (frontend, backend, postgres, qdrant) | Implemented |
| Jest + Supertest unit and integration tests | Implemented |
| GitHub Actions CI on `main` | Implemented |
| OCR / LLM / RAG / embeddings | **Not implemented (Phase 3)** |

## 4. Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, React Router |
| Backend | Node.js 20+, Express 5, TypeScript |
| Database | PostgreSQL 16, Prisma ORM |
| Auth | bcrypt password hashing, JWT in HttpOnly cookies |
| Uploads | Multer + magic-byte validation |
| Containers | Docker, Docker Compose, Nginx (frontend image) |
| Vector DB (reserved) | Qdrant (running, unused by Phase 2 app logic) |
| CI | GitHub Actions |
| Tests | Jest, Supertest |

## 5. Application architecture

```text
Browser (React SPA)
        │  HTTPS/HTTP + cookies
        ▼
Express API  ──► PostgreSQL (Prisma)
        │
        ├── local/volume file storage (uploads)
        └── Qdrant (Phase 3 reserved; no Phase 2 queries)
```

- **Frontend:** role-aware routes for applicants, reviewers and admins.
- **Backend:** REST JSON API under `/api/*` with middleware for auth, roles and validation.
- **Database:** relational model for users, applications, documents, reviews and admin catalogs.
- **Compose network:** services communicate on an internal bridge; only published ports are exposed to the host.

More detail: [`docs/architecture.md`](docs/architecture.md).

## 6. Prerequisites

- Node.js 20 or newer and npm
- Git
- Docker Desktop or Docker Engine with Docker Compose
- Optional: `psql` / `curl` for manual checks

## 7. Local installation

```bash
git clone https://github.com/MuppalaPratheesh/docverify-ai.git
cd docverify-ai

cp .env.example .env
cp frontend/.env.example frontend/.env
cp backend/.env.example backend/.env
```

Generate a JWT secret and set it in `.env` and `backend/.env`:

```bash
openssl rand -base64 32
```

Also set synthetic seed passwords (`SEED_*_PASSWORD`) before seeding. Never commit real secrets.

**Start PostgreSQL (host port 5433):**

```bash
docker compose up -d postgres
```

**Backend** (http://localhost:4000):

```bash
cd backend
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev
```

**Frontend** (http://localhost:3000):

```bash
cd frontend
npm install
npm run dev
```

Health check:

```bash
curl http://localhost:4000/api/health
```

## 8. Environment configuration

| File | Purpose |
|---|---|
| `.env.example` | Documented root variables for Compose |
| `.env` | Local Compose secrets (gitignored) |
| `backend/.env.example` | Backend-local development template |
| `backend/.env` | Backend secrets (gitignored) |
| `backend/.env.test` | Dedicated test DB settings (`docverify_test`) |
| `frontend/.env.example` | `VITE_API_BASE_URL` for the SPA |

Important variables:

- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — signing key (min. 16 characters)
- `CORS_ORIGIN` / `FRONTEND_URL` — browser origin (default `http://localhost:3000`)
- `UPLOAD_DIR` — file storage path
- `QDRANT_URL` — reserved for Phase 3 (`http://qdrant:6333` in Compose)
- `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL`, `AI_PROMPTS_DIR` — Phase 3 AI foundation settings (API keys come only from env; live model calls and RAG are not enabled yet)
- `SEED_*` — synthetic demo accounts only

## 9. Docker Compose startup

```bash
cp .env.example .env
# Set JWT_SECRET and SEED_* passwords in .env

docker compose up --build
```

| Service | Host port | Notes |
|---|---|---|
| frontend | 3000 | Nginx serves the production React build |
| backend | 4000 | Waits for Postgres, runs migrations + seed, then starts API |
| postgres | 5433 | Named volume `postgres_data` |
| qdrant | 6333 | Named volume `qdrant_data` (unused by Phase 2 logic) |

Uploads persist in volume `backend_uploads`.

```bash
docker compose ps
docker compose logs -f
docker compose down
```

Full guide: [`docs/docker-setup.md`](docs/docker-setup.md).

## 10. Database migration and seed

```bash
cd backend
npx prisma migrate dev          # local development
npx prisma migrate deploy       # Docker / CI
npx prisma db seed
```

Seeded synthetic users (passwords come from env):

| Role | Default email (example) |
|---|---|
| ADMIN | `admin@docverify.local` |
| REVIEWER | `reviewer@docverify.local` |
| APPLICANT | `applicant@docverify.local` |

Schema details: [`docs/database-design.md`](docs/database-design.md).

## 11. API endpoint overview

Base URL: `http://localhost:4000/api`

| Group | Examples |
|---|---|
| Health | `GET /health` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Applications | `GET/POST /applications`, submit, upload documents |
| Documents | `GET /documents/:id/download` |
| Reviewer | dashboard, queue, decisions, document requests |
| Admin | users, document types, rules, sources, audit logs |
| Catalog | `GET /document-types` (authenticated) |

Full reference: [`docs/api-documentation.md`](docs/api-documentation.md).

## 12. User roles and permissions

| Capability | Applicant | Reviewer | Admin |
|---|---|---|---|
| Register / login | Yes | Yes (seeded) | Yes (seeded) |
| Own applications & uploads | Yes | No | Limited (admin tools) |
| Reviewer APIs | No | Yes | Yes |
| Admin APIs | No | No | Yes |
| Change own role | No | No | No (blocked) |
| Download another applicant’s files | No | Yes (review) | Yes |

Authorization is enforced in Express middleware and service-layer ownership checks, not only in the UI.

## 13. Automated test commands

```bash
# From repository root
npm test
npm run test:unit
npm run test:integration
npm run test:database
npm run test:e2e
npm run test:phase4
npm run test:evaluation

# Backend only
cd backend
npm run test:unit
npm run test:integration
npm run test:database
npm run test:e2e
npm run test:phase4
npm run test:evaluation
npm test
```

Tests use PostgreSQL database `docverify_test`, synthetic fixtures only, and reset transactional data between cases. Default CI keeps AI, embeddings, and OCR offline. See [`docs/testing.md`](docs/testing.md) for the measured Phase 4 results, including currently failing product-contract cases.

Local quality checks:

```bash
npm run lint
npm run typecheck
npm run build
```

## 14. GitHub Actions

Workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

Triggers: push to `main`, pull requests targeting `main`, manual `workflow_dispatch`.

Jobs:

1. Frontend lint, typecheck, build  
2. Backend lint and typecheck  
3. Backend unit, integration, database, E2E, and evaluation-metric tests (Postgres service)  
4. Prisma validate / migrate deploy / migrate status  
5. Docker Compose config check + frontend/backend image builds  
6. CI success gate  

Example successful run on `main`:  
https://github.com/MuppalaPratheesh/docverify-ai/actions/runs/44698784811

Inspect: GitHub → **Actions** → **CI** → open a run → expand job logs.  
CLI: `gh run list --branch main` then `gh run view <id>`.

## 15. Phase 3 AI & RAG setup (Member 1)

### Phase 3 environment variables

All API keys must come strictly from environment variables (`.env` and `backend/.env` are gitignored; `.env.example` contains placeholders only):

| Variable | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | `stub` | `stub` or `openai-compatible` |
| `AI_MODEL` | `unconfigured-stub-model` | Model identifier recorded on AI operations |
| `AI_API_KEY` | *(empty)* | API key for live provider (never committed) |
| `AI_BASE_URL` | *(empty)* | Optional OpenAI-compatible base URL |
| `AI_PROMPTS_DIR` | `./prompts` (`/app/prompts` in Docker) | External versioned prompt templates directory |
| `OCR_ADAPTER` | `tesseract-local` | Local OCR adapter (`tesseract-local` or `disabled`; never uses external AI services) |
| `OCR_TESSERACT_PATH` | `tesseract` | Path to local `tesseract` binary |
| `OCR_MIN_CONFIDENCE` | `0.65` | Minimum OCR confidence before flagging `LOW_CONFIDENCE` |
| `QDRANT_URL` | `http://qdrant:6333` | Existing Qdrant Docker service URL |
| `QDRANT_API_KEY` | *(empty)* | Optional Qdrant API key |
| `QDRANT_COLLECTION` | `admissions_knowledge_base` | Qdrant collection name for admissions rules |
| `EMBEDDING_PROVIDER` | `stub` | `stub` or `openai-compatible` |
| `EMBEDDING_MODEL` | `unconfigured-embedding-model` | Embedding model name |
| `EMBEDDING_API_KEY` | *(empty)* | Embedding API key (falls back to `AI_API_KEY`) |
| `EMBEDDING_DIMENSIONS` | `384` | Vector size for Qdrant collection |

### Synthetic sample-data setup

- Run `npx prisma migrate deploy && npx prisma db seed` in `backend/` to seed synthetic `ADMIN`, `REVIEWER`, and `APPLICANT` accounts plus the three supported admissions document types: `DEGREE_CERTIFICATE`, `TRANSCRIPT`, and `LANGUAGE_CERTIFICATE`.
- An approved synthetic admissions policy document is provided at `backend/data/synthetic-admissions-rules.v1.md` (strictly synthetic; no real university or personal data).

### Administrator RAG ingestion steps

1. Start PostgreSQL and Qdrant: `docker compose up -d postgres qdrant` (or full stack `docker compose up --build`).
2. Configure `EMBEDDING_PROVIDER=openai-compatible` and `EMBEDDING_API_KEY` in `.env` / `backend/.env`.
3. Log in as an `ADMIN` user (`POST /api/auth/login`).
4. Create a reference source (`POST /api/admin/reference-sources`) with `title`, `version`, and `effectiveDate`.
5. Ingest the synthetic policy file or inline text (`POST /api/admin/reference-sources/:id/ingest` with multipart `file` for `.pdf`/`.txt`/`.md` or JSON `{ "content": "..." }`).
6. Verify retrieval (`POST /api/admin/knowledge-base/retrieve` with `{ "query": "minimum IELTS score", "limit": 5 }`).
7. Reviewers can then trigger `POST /api/documents/:id/extract`, `POST /api/reviewer/applications/:id/verify`, record field corrections (`POST /api/reviewer/applications/:id/corrections`), ask grounded questions (`POST /api/reviewer/applications/:id/questions`), and record a final human decision (`POST /api/reviewer/applications/:id/decisions`).

### Phase 3 test commands

```bash
cd backend
npm run test:unit           # Offline unit tests (no API keys or external services required)
npm run test:integration    # PostgreSQL-backed integration tests (requires docverify_test)
npm run test:database       # Database constraints and persisted AI records
npm run test:e2e            # Academic application workflow over the API
npm run test:evaluation     # Phase 4 metric tests
npm test                    # Full backend test suite
npm run lint && npm run typecheck && npm run build

cd ../frontend
npm run lint && npm run typecheck && npm run build
```

### Known limitations

- **Advisory AI only:** RAG verification and Q&A never certify document authenticity and never automatically approve or reject an applicant; a human reviewer must record the final decision with justification.
- **Local OCR dependency:** Image uploads and scanned PDFs require a local `tesseract` binary when `OCR_ADAPTER=tesseract-local`; scanned PDFs also require page rasterization before CLI OCR.
- **Live embeddings / LLM calls:** Default `stub` providers keep local development and CI offline with zero API keys. Live semantic embeddings require configuring `EMBEDDING_PROVIDER=openai-compatible` and `EMBEDDING_API_KEY`.
- **Storage & notifications:** File storage is local/volume-based (not object storage), and email notifications are not implemented.

## 16. Phase 4 evaluation (Member 1)

Phase 4 evaluates US-01 through US-10 with synthetic academic data. Measured results are recorded in [`docs/phase-4/evaluation-report.md`](docs/phase-4/evaluation-report.md). That report publishes only figures taken from evaluation artifacts or executed tests. It does not invent accuracy percentages.

| Document | Content |
|---|---|
| [`docs/phase-4/evaluation-plan.md`](docs/phase-4/evaluation-plan.md) | Objectives, scope, methodology, prompt evaluation, reproducible procedure |
| [`docs/phase-4/evaluation-metrics.md`](docs/phase-4/evaluation-metrics.md) | Functional and AI-quality metric definitions and formulas |
| [`docs/phase-4/test-strategy.md`](docs/phase-4/test-strategy.md) | Unit, integration, API, E2E requirements and US-01–US-10 coverage matrix |
| [`docs/phase-4/dataset-design.md`](docs/phase-4/dataset-design.md) | Transcript, language-certificate, and supporting dataset design |
| [`docs/phase-4/prompt-optimization.md`](docs/phase-4/prompt-optimization.md) | Prompt comparison method, measured A/B/C results, and recommendations |
| [`docs/phase-4/evaluation-report.md`](docs/phase-4/evaluation-report.md) | Final Member 1 evaluation report with measured results, traceability, and outstanding tasks |

Configuration and gold labels (expected values, not measured results):

- `backend/evaluation/phase4.config.json`
- `backend/evaluation/gold-labels.v1.json`
- `backend/tests/fixtures/phase-4/` (synthetic transcripts and language certificates)

Default evaluation stays offline (`AI_PROVIDER=stub`, `EMBEDDING_PROVIDER=stub`, `OCR_ADAPTER=disabled`). Run `npm run test:phase4` to check that the evaluation config, gold labels, prompt versions, and synthetic policy stay aligned.

Measured OCR, extraction, and classification results are produced by `npm run eval:phase4:extraction`. The runner calls the existing extraction service, local Tesseract adapter, `parseDocumentFields`, and `AiService.executeOperation`, then writes `reports/phase-4/`. Classification accuracy is reported only when the AI service returns a predicted document type.

Measured verification accuracy for US-05 through US-08 is produced by `npm run eval:phase4:verification`. That runner submits synthetic applications, extracts documents, runs verification, records reviewer corrections, document requests, and decisions, then writes `reports/phase-4/verification-accuracy-summary.md`. Metric tests: `npm run test:evaluation`. Formulas: [`scripts/evaluation/METRICS.md`](scripts/evaluation/METRICS.md) and [`scripts/evaluation/VERIFICATION_METRICS.md`](scripts/evaluation/VERIFICATION_METRICS.md).

Measured US-10 RAG Q&A results are produced by `npm run eval:phase4:rag`. That runner ingests the synthetic policy and evaluation procedure sources through `KnowledgeBaseService`, asks the gold questions through `ReviewerQaService`, and writes actual retrieval and answer outputs to `reports/phase-4/rag-evaluation/`. Formulas: [`scripts/evaluation/RAG_METRICS.md`](scripts/evaluation/RAG_METRICS.md).

Measured prompt-comparison results for baseline, optimized, and strict templates are produced by `npm run eval:phase4:prompts`. That runner keeps `backend/prompts/` unmodified, evaluates A/B/C on the same held-out synthetic inputs, and writes `reports/phase-4/prompt-comparison/`. If the local OpenAI-compatible endpoint is unavailable, the configurations are marked not evaluated. Method and measured results: [`docs/phase-4/prompt-optimization.md`](docs/phase-4/prompt-optimization.md).

---

## Further documentation

| Document | Content |
|---|---|
| [`docs/architecture.md`](docs/architecture.md) | System architecture |
| [`docs/database-design.md`](docs/database-design.md) | Schema and relationships |
| [`docs/api-documentation.md`](docs/api-documentation.md) | API reference |
| [`docs/docker-setup.md`](docs/docker-setup.md) | Container setup |
| [`docs/testing.md`](docs/testing.md) | Automated tests, coverage, and measured Phase 4 results |
| [`docs/sprint-documentation.md`](docs/sprint-documentation.md) | Sprint report |
| [`docs/authentication.md`](docs/authentication.md) | Auth details |
| [`docs/applications.md`](docs/applications.md) | Applicant flows |
| [`docs/reviewer.md`](docs/reviewer.md) | Reviewer flows |
| [`docs/admin.md`](docs/admin.md) | Admin panel |
| [`docs/phase-4/evaluation-plan.md`](docs/phase-4/evaluation-plan.md) | Phase 4 Member 1 evaluation plan |
| [`docs/phase-4/prompt-optimization.md`](docs/phase-4/prompt-optimization.md) | Phase 4 prompt optimization and comparative evaluation |
| [`docs/phase-4/evaluation-report.md`](docs/phase-4/evaluation-report.md) | Phase 4 Member 1 final evaluation report |

---

MIT 5.2 – Senior IT Project  
Winter Semester 2026/27  
Individual academic project — documentation reflects implemented Phase 2 behaviour only.
