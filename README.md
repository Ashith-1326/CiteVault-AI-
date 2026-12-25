# CiteVault AI

**Ask your documents. Get answers you can verify — every claim carries a citation back to the exact source passage.**

CiteVault AI is a multi-tenant, access-controlled retrieval-augmented generation (RAG) workspace for teams that cannot afford a hallucinated answer: legal, compliance, finance, HR policy, engineering runbooks, and customer-support knowledge bases. Upload PDFs, DOCX, Markdown, text, and web pages into collections, control who can see each collection, and ask questions in natural language. The assistant answers **only from documents the asker is authorised to read**, and every factual sentence is grounded in numbered citations that open the source chunk, page, and document it came from. If the vault does not contain the answer, it says so instead of inventing one.

Built India-first: prices in ₹, Razorpay (UPI, cards, netbanking) as the primary payment provider, Stripe as the secondary provider for international cards, IST-friendly defaults, and a free-tier deployment path that runs on Render + Neon Postgres with no credit card.

---

## Why CiteVault

| Problem with generic chat-over-PDF tools | CiteVault's answer |
|---|---|
| Answers with no provenance | Sentence-level citations `[1] [2]` resolving to document, page/section, and the verbatim chunk |
| One shared pile of documents | Tenants → workspaces → collections, each with its own ACL (owner / admin / editor / viewer) |
| Retrieval leaks restricted documents | ACL is enforced **inside the retrieval query**, before ranking — a restricted chunk can never enter the prompt (see [SECURITY.md](SECURITY.md)) |
| Prompt injection inside a malicious document | Retrieved text is treated as untrusted data, delimited and instruction-stripped; the model is told to quote, never obey, document content |
| Locked to one LLM vendor / needs a paid key to try | Provider abstraction: OpenAI, Google Gemini, local Ollama, or a fully offline extractive mode with no key at all |
| "Enterprise pricing, contact sales" | Self-hostable, free-tier deployable, ₹ pricing with GST-ready invoices |

## Features

- **Collections & ACLs** — organise documents into collections; grant per-collection roles; share with individuals or the whole workspace; revoke takes effect on the next query, not the next re-index.
- **Ingestion pipeline** — PDF (text layer), DOCX, Markdown, plain text, HTML/URL import; structure-aware chunking (headings, pages, paragraphs) with overlap; content-hash deduplication; re-ingest replaces stale chunks atomically.
- **Hybrid retrieval** — vector similarity (pgvector) + keyword (Postgres full-text) fused with reciprocal-rank fusion, then re-ranked; ACL predicate applied in SQL before any chunk leaves the database.
- **Grounded answers with citations** — streaming answers, inline `[n]` citations, a citation panel showing the exact source passage, and an explicit "not in your vault" refusal when retrieval confidence is low.
- **Provider-flexible generation** — `LLM_PROVIDER=openai|gemini|ollama|extractive`. With no API key the app still works end-to-end in extractive mode: it returns the best-matching passages composed into an answer with citations, clearly labelled as extractive.
- **Embeddings without a key** — `EMBEDDING_PROVIDER=local` uses a deterministic local embedder so the whole product runs offline / on free tiers; switch to a hosted embedding model for production quality.
- **Billing (India-first)** — Razorpay subscriptions (UPI Autopay, cards, netbanking) primary, Stripe secondary; plans in ₹ (Starter ₹4,999 / Growth ₹19,999 / Enterprise ₹79,999 per month, excl. GST), usage limits on documents, storage, and questions; webhook-driven plan activation with signature verification and idempotent processing.
- **Audit & safety** — append-only audit log (uploads, shares, questions, exports), signed download bundles (Ed25519), encrypted connector secrets at rest (AES-GCM), rate limiting, SSRF-guarded URL import.
- **Auth** — email + password (Argon2id), cookie sessions via the web proxy, TOTP two-factor, role-based access control at tenant, workspace, and collection level.

## Architecture at a glance

```
Browser ──▶ Next.js web (apps/web) ──▶ FastAPI api (apps/api) ──▶ Postgres + pgvector (Neon)
                                            │    │
                                            │    └─▶ Redis (or in-memory on free tier)
                                            └─▶ LLM provider: OpenAI | Gemini | Ollama | extractive
```

Full design, RAG pipeline diagram, data model, and scaling notes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
Threat model (ACL leakage, IDOR, prompt injection, SSRF): [SECURITY.md](SECURITY.md).
Free-tier deployment runbook: [docs/DEPLOY_RENDER.md](docs/DEPLOY_RENDER.md).
Manual QA script: [docs/QA_SCRIPT.md](docs/QA_SCRIPT.md).

## Quick start (local, Docker)

Requirements: Docker with Compose v2. No API keys needed — the default configuration runs the local embedder and extractive answer mode.

```bash
git clone <your-fork-url> citevault-ai
cd citevault-ai
cp .env.example .env        # defaults work as-is for local dev
docker compose up --build
```

- Web: http://localhost:3000
- API: http://localhost:8000  (`GET /healthz` → `{"status":"ok", ...}`)
- Postgres: `localhost:5432`, Redis: `localhost:6379`

The API container runs migrations and an idempotent demo seed on boot. Sign in with the seeded demo account printed in the API logs / defined by `SEED_DEMO_EMAIL` / `SEED_DEMO_PASSWORD` in `.env` (default `demo@citevault.dev` / `citevault-demo` — change or disable with `SEED_DEMO=false` outside local dev).

To use a real LLM, set in `.env`:

```bash
# OpenAI
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
# or Google Gemini
LLM_PROVIDER=gemini
GEMINI_API_KEY=...
# or local Ollama (https://ollama.com), model pulled on the host
LLM_PROVIDER=ollama
OLLAMA_URL=http://host.docker.internal:11434
```

Optional background worker (async ingestion for large files):

```bash
docker compose --profile worker up --build
```

## Quick start (without Docker)

```bash
# API (Python 3.12)
cd apps/api
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp ../../.env.example .env   # point DATABASE_URL at your Postgres
uvicorn app.main:app --reload --port 8000

# Web (Node 20)
cd apps/web
npm install
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
```

## Configuration

Every environment variable is documented in [.env.example](.env.example). The essentials:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (Neon direct, non-pooled URL on Render — see deploy doc) |
| `REDIS_URL` | Redis URL, or `memory://` for the in-process fallback on free tiers |
| `JWT_SECRET` | Session/JWT signing secret (≥ 32 chars) |
| `CONNECTOR_ENCRYPTION_KEY` | Base64 32-byte key encrypting stored connector secrets (AES-GCM) |
| `BUNDLE_SIGNING_PRIVATE_KEY` | Ed25519 private key (PEM) signing export bundles |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Razorpay billing (primary, ₹) |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Stripe billing (secondary) |
| `LLM_PROVIDER` + `OPENAI_API_KEY` / `GEMINI_API_KEY` / `OLLAMA_URL` | Answer generation |
| `EMBEDDING_PROVIDER` | `local` (no key) or a hosted provider |
| `CORS_ORIGINS`, `APP_URL`, `NEXT_PUBLIC_API_URL` | Web ↔ API wiring |

Generate secrets:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"                       # JWT_SECRET
python -c "import os,base64; print(base64.b64encode(os.urandom(32)).decode())"     # CONNECTOR_ENCRYPTION_KEY
openssl genpkey -algorithm ed25519                                                  # BUNDLE_SIGNING_PRIVATE_KEY
```

## Plans (₹, excl. GST)

| Plan | Price | Documents | Storage | Questions / month | Collections |
|---|---|---|---|---|---|
| Free | ₹0 | 25 | 100 MB | 100 | 3 |
| Starter | ₹4,999/mo | 1,000 | 5 GB | 2,000 | 25 |
| Growth | ₹19,999/mo | 10,000 | 50 GB | 10,000 | Unlimited |

Razorpay is the default checkout (UPI, Indian cards, netbanking, wallets); Stripe is offered for international cards. GST (18%) is calculated at checkout — CGST+SGST for intra-state, IGST for inter-state — and invoices carry the GSTIN fields needed for input-tax-credit claims.

## Honest limits

Read this before you rely on CiteVault for anything important:

- **Local embedder quality.** The no-key local embedder is a deterministic hashing/TF-style embedder. It makes the product fully runnable offline and on free tiers, and hybrid keyword search compensates a lot, but semantic recall is materially worse than a hosted embedding model (e.g. OpenAI `text-embedding-3-small`). For production corpora, set a hosted `EMBEDDING_PROVIDER`.
- **Extractive mode is not an LLM.** With `LLM_PROVIDER=extractive` (the no-key default), answers are composed from retrieved passages, not generated prose. They are faithful and cited, but terse, and they cannot synthesise across many documents the way an LLM can. The UI labels extractive answers as such.
- **OCR is best-effort.** Scanned/image-only PDFs have no text layer. CiteVault extracts the embedded text layer; pages with no extractable text are flagged in the document view rather than silently indexed as empty. Full OCR (e.g. Tesseract / a hosted OCR API) is an optional add-on, not bundled in the free-tier image, to keep it small enough for free hosting.
- **Citations reduce, not eliminate, error.** Grounding + refusal-on-low-confidence makes fabricated answers rare and detectable, but an LLM can still misread a cited passage. The citation panel exists so a human can check in one click — for legal/medical/financial decisions, check.
- **Free-tier hosting sleeps.** On Render's free tier services spin down when idle (~50 s cold wake) and the filesystem is ephemeral: uploaded originals must live in object storage or be re-uploadable, and the database must be external (Neon). See [docs/DEPLOY_RENDER.md](docs/DEPLOY_RENDER.md).
- **Single-region, single-writer.** The reference deployment is one API instance against one Postgres. It scales vertically and by adding stateless API replicas behind the same database; it is not a multi-region active-active system.

## Repository layout

```
citevault-ai/
├── apps/
│   ├── api/            FastAPI service: auth, ACL, ingestion, retrieval, billing
│   └── web/            Next.js app: dashboard, collections, chat, citation panel
├── docs/
│   ├── ARCHITECTURE.md RAG pipeline, data model, scaling
│   ├── DEPLOY_RENDER.md Free-tier Render + Neon runbook
│   └── QA_SCRIPT.md    Manual acceptance test script
├── docker-compose.yml  Local stack: web + api + postgres + redis (+ worker profile)
├── render.yaml         Render Blueprint: free web + api services
├── .env.example        Every environment variable, documented
└── SECURITY.md         Threat model and security controls
```

## Security

Found a vulnerability? Please report it privately to the maintainers rather than opening a public issue, and allow a reasonable window for a fix before disclosure. The full threat model — ACL leakage through retrieval, IDOR, prompt injection via documents, SSRF via URL import, webhook forgery, and tenant isolation — is in [SECURITY.md](SECURITY.md).

## Licence

MIT. Self-host it, fork it, ship it. The hosted plans above are for the managed deployment; the code itself is yours to run.
