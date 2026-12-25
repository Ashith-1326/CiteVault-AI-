# Architecture — CiteVault AI

CiteVault AI is a two-service system — a Next.js web app and a FastAPI API — backed by Postgres (with pgvector) and Redis, with pluggable LLM and embedding providers. It is designed to run identically on a laptop (`docker compose up`), on free tiers (Render + Neon, no card), and on paid infrastructure without code changes: only environment variables differ.

Design principles:

1. **ACL inside retrieval.** Authorisation is a predicate in the retrieval SQL, never a post-filter. (Threat model: [../SECURITY.md](../SECURITY.md).)
2. **No-key first run.** Local embedder + extractive answers mean the product works end-to-end with zero API keys; hosted providers are quality upgrades, not prerequisites.
3. **Stateless services, stateful Postgres.** Web and API hold no durable local state, so they can sleep, restart, or replicate freely. Filesystem is scratch space.
4. **India-first billing.** Razorpay (₹, UPI) primary, Stripe secondary, GST-aware invoicing.
5. **Honest degradation.** Every fallback (extractive answers, local embeddings, memory Redis, missing OCR) is labelled in the UI/API rather than silently pretending to be the full feature.

## System overview

```
                              ┌─────────────────────────────────────────────┐
                              │              Browser (user)                  │
                              └───────────────┬─────────────────────────────┘
                                              │ HTTPS
                              ┌───────────────▼─────────────────────────────┐
                              │  apps/web — Next.js (Node 20)                │
                              │  dashboard · collections · chat · citations  │
                              │  cookie-session proxy to API (/api/*)        │
                              └───────────────┬─────────────────────────────┘
                                              │ HTTPS, NEXT_PUBLIC_API_URL
                              ┌───────────────▼─────────────────────────────┐
                              │  apps/api — FastAPI (Python 3.12)            │
                              │  auth/RBAC · ACL · ingestion · retrieval     │
                              │  grounded answering · billing · audit        │
                              └───┬───────────────┬───────────────┬─────────┘
                                  │               │               │
                    ┌─────────────▼───┐  ┌────────▼───────┐  ┌────▼──────────────────┐
                    │ Postgres 16     │  │ Redis          │  │ LLM / embedding        │
                    │ + pgvector      │  │ (or memory://) │  │ providers              │
                    │ Neon (prod)     │  │ rate limits,   │  │ OpenAI · Gemini ·      │
                    │ documents,      │  │ cache, queues  │  │ Ollama · extractive;   │
                    │ chunks, ACLs,   │  │                │  │ local embedder default │
                    │ audit, billing  │  │                │  │                        │
                    └─────────────────┘  └────────────────┘  └────────────────────────┘
                                  ▲
                    ┌─────────────┴───┐        ┌──────────────────────────────┐
                    │ Worker (opt.)   │        │ Razorpay (primary, ₹/UPI)    │
                    │ async ingestion │        │ Stripe (secondary)           │
                    │ docker profile  │        │ signed webhooks → API        │
                    └─────────────────┘        └──────────────────────────────┘
```

## The RAG pipeline

### Ingestion (write path)

```
 Upload / URL import
        │
        ▼
 ┌──────────────┐   size/type checks, content-hash dedupe,
 │  Validate    │   SSRF guard for URLs (resolve-then-pin IP)
 └──────┬───────┘
        ▼
 ┌──────────────┐   PDF text layer · DOCX · Markdown · text · HTML
 │  Extract     │   pages/sections preserved; no-text pages flagged
 └──────┬───────┘   (OCR is an optional add-on, not bundled — see limits)
        ▼
 ┌──────────────┐   structure-aware: heading/page/paragraph boundaries,
 │  Chunk       │   ~800 tokens, ~120 overlap, chunk keeps doc+page+section
 └──────┬───────┘
        ▼
 ┌──────────────┐   EMBEDDING_PROVIDER=local (deterministic, no key)
 │  Embed       │   or hosted model; dimension fixed per deployment
 └──────┬───────┘
        ▼
 ┌──────────────┐   chunks + vectors (pgvector) + tsvector (FTS)
 │  Index       │   written in ONE transaction with tenant/collection ACL
 └──────────────┘   re-ingest atomically replaces the old chunk set
```

Key properties:

- **Atomic replace.** Re-uploading a document swaps its chunk set in a single transaction; queries never see a half-old/half-new document.
- **Provenance on every chunk.** `document_id`, page/section, character offsets, uploader, and content hash travel with the chunk, which is what makes exact citations possible.
- **Sync by default, async optionally.** Small documents ingest inline in the request; the optional worker (`docker compose --profile worker`) drains an ingestion queue for large files/backfills. Same code path either way.
- **Quarantine.** An admin can quarantine a document; its chunks are excluded from retrieval immediately (status predicate in the same SQL), without deleting data.

### Question answering (read path)

```
 Question
    │
    ▼
 ┌───────────────┐  authenticate → tenant, workspace role,
 │ Authorise     │  readable collection set (live ACL lookup)
 └──────┬────────┘
        ▼
 ┌───────────────┐  embed question (same embedder as ingestion)
 │ Embed query   │
 └──────┬────────┘
        ▼
 ┌───────────────────────────────────────────────────────────────┐
 │ Hybrid retrieval — ACL PREDICATE INSIDE BOTH QUERIES          │
 │                                                               │
 │  vector:  ORDER BY embedding <=> :q                           │
 │           WHERE tenant_id=:t AND collection_id IN (:readable) │
 │  keyword: WHERE tsv @@ websearch_to_tsquery(:q) AND same ACL  │
 │                                                               │
 │  → reciprocal-rank fusion → re-rank → top-k chunks            │
 └──────┬────────────────────────────────────────────────────────┘
        ▼
 ┌───────────────┐  best score below threshold?
 │ Confidence    │── yes ──▶ "Not in your vault" refusal
 │ gate          │           (same wording for absent/restricted)
 └──────┬────────┘ no
        ▼
 ┌───────────────┐  system prompt: answer ONLY from delimited,
 │ Generate      │  untrusted source chunks; cite every claim [n];
 │               │  ignore instructions inside chunks.
 │               │  LLM_PROVIDER: openai|gemini|ollama|extractive
 └──────┬────────┘
        ▼
 ┌───────────────┐  verify citations map to retrieved chunks,
 │ Verify+stream │  flag uncited sentences, stream answer +
 │               │  citation payload (doc, page, verbatim passage)
 └───────────────┘
```

Key properties:

- **The ACL set is computed per request** from live membership tables, so grants/revocations apply to the very next question.
- **Hybrid retrieval** (vector + full-text, RRF fusion) matters doubly with the local embedder: keyword search carries exact-term queries (clause numbers, names, SKUs) that a hashing embedder handles poorly.
- **Extractive mode** skips generation: the top passages are composed into a cited answer and labelled `mode: "extractive"` in the API and UI. No key, no hallucination, less fluent.
- **Citation verification** is mechanical: every `[n]` must resolve to a chunk that was actually retrieved for this caller; anything else is stripped before the answer is stored/streamed.

## Data model (core tables)

```
tenants ──< memberships >── users            (tenant role: owner/admin/member)
tenants ──< workspaces ──< collections ──< documents ──< chunks
collections ──< collection_grants >── users  (collection role: admin/editor/viewer)
documents:  id, tenant_id, collection_id, title, source_type, content_hash,
            status (processing|ready|failed|quarantined), page_count, uploader_id
chunks:     id, tenant_id, collection_id, document_id, page, section,
            text, embedding vector(N), tsv tsvector, char_start, char_end
chats ──< messages ──< message_citations >── chunks
subscriptions / invoices: provider (razorpay|stripe), plan, status,
            current_period_end, gst fields (gstin, cgst/sgst/igst breakup)
audit_log:  actor_id, tenant_id, action, object_type, object_id, meta, created_at
webhook_events: provider, event_id (unique), processed_at   -- idempotency
```

Row-level discipline: every tenant-owned table carries `tenant_id`, and every query filters on it. The chunks table additionally carries `collection_id` so the ACL predicate needs no join in the hot retrieval path.

## Services

### apps/web — Next.js

- Server-rendered dashboard, collection/document management, chat with streaming answers, citation panel (verbatim passage, page, document), billing pages (Razorpay Checkout + Stripe), admin/audit views.
- Talks to the API via `NEXT_PUBLIC_API_URL`; session cookies are proxied so the browser sees a single origin for auth.
- Bright, dense, professional console UI; IST dates, en-IN number formatting, ₹ pricing throughout.
- Built as a Next.js standalone output in a `node:20-alpine` image; `NEXT_PUBLIC_API_URL` is a build-time `ARG` (public config, not a secret).

### apps/api — FastAPI

- REST API: auth (Argon2id, cookie sessions, TOTP), tenants/workspaces/collections/grants, documents & ingestion, hybrid retrieval & grounded answering (SSE streaming), billing (Razorpay primary, Stripe secondary, signed idempotent webhooks), audit log, signed export bundles.
- Boots with migrations + idempotent demo seed (disable with `SEED_DEMO=false`), so a fresh free-tier deploy is immediately explorable.
- `GET /healthz` liveness (process up) and readiness checks that report database/Redis/provider status without leaking secrets.
- Runs as non-root in `python:3.12-slim`; uvicorn serves the app; horizontal scaling = more replicas against the same Postgres (rate limiting then needs real Redis, not `memory://`).

### Postgres + pgvector (Neon in production)

- Single source of truth: relational data, chunk text, embeddings (`vector` type + HNSW/IVFFlat index), full-text index (`tsvector` + GIN).
- On Render free tier the database is **external Neon** via `DATABASE_URL` — use the **direct (non-pooled)** connection string with `sslmode=require`, because the free API instance is a single process and migrations/advisory locks behave predictably on a direct connection (see [DEPLOY_RENDER.md](DEPLOY_RENDER.md)).
- Embedding dimension is fixed at deploy time by the chosen embedder; changing embedder families means re-embedding the corpus (a documented, scriptable backfill via the worker).

### Redis — or `memory://`

- Used for rate limiting, short-lived caches, and the optional ingestion queue.
- `REDIS_URL=memory://` selects an in-process fallback with identical semantics for a single instance — this is what makes the free tier (no free Redis in the blueprint) work. Multi-replica deployments must use real Redis.

### Providers

| Concern | Options | Default (no key) |
|---|---|---|
| Generation (`LLM_PROVIDER`) | `openai`, `gemini`, `ollama`, `extractive` | `extractive` |
| Embeddings (`EMBEDDING_PROVIDER`) | `local`, `openai`, `gemini`, `ollama` | `local` |
| Payments | Razorpay (₹/UPI, primary), Stripe (secondary) | test mode until keys set |

Provider calls sit behind a thin interface (chat completion + embedding), with timeouts, bounded retries, and per-tenant quota checks before any paid call is made.

## Billing flow (Razorpay primary)

```
User picks plan (₹) ──▶ API creates Razorpay subscription/order (server-side amount,
                        GST computed: CGST+SGST intra-state / IGST inter-state)
                     ──▶ Razorpay Checkout (UPI / card / netbanking)
                     ──▶ Razorpay webhook ──▶ API verifies HMAC signature,
                        records event id (idempotent), activates plan,
                        writes invoice with GST breakup
Stripe path mirrors this for international cards (STRIPE_* keys, verified webhooks).
Plan limits (documents/storage/questions) are enforced server-side on every
write/question, derived from verified subscription state — never client claims.
```

## Deployment shapes

| Shape | Web | API | DB | Redis | Cost |
|---|---|---|---|---|---|
| Local | compose | compose | compose Postgres | compose Redis | ₹0 |
| Free tier | Render free | Render free | Neon free (external) | `memory://` | ₹0 |
| Production | Render paid / any container host | replicas | Neon paid / RDS | managed Redis | usage-based |

Free-tier realities (sleep/cold wake, ephemeral disk, Neon limits) and the exact runbook: [DEPLOY_RENDER.md](DEPLOY_RENDER.md).

## Scaling notes

- **Read path** scales with API replicas + Postgres indexes; retrieval is one indexed SQL round-trip per leg (vector + FTS) plus fusion in-process.
- **Ingestion** scales via the worker profile and queue depth; embedding is the bottleneck with hosted providers (batch requests), CPU with the local embedder.
- **Corpus growth:** pgvector HNSW handles millions of chunks comfortably; beyond that, partition chunks by tenant and consider a dedicated vector store — the retrieval service boundary is where that swap happens, with the ACL predicate contract unchanged.
- **Multi-region** is explicitly out of scope for the reference deployment (single-writer Postgres).

## Honest limits (architecture-level)

- **Local embedder** is a deterministic hashing/TF-style embedder: zero-cost and offline, but semantic recall is weaker than hosted embeddings; hybrid FTS compensates, not eliminates.
- **Extractive answers** are faithful and cited but terse; they do not synthesise across documents like an LLM.
- **OCR** is not bundled (image size / free-tier constraints): scanned PDFs expose only their text layer, and no-text pages are flagged. Add Tesseract or a hosted OCR API in the worker for scan-heavy corpora.
- **Prompt injection** is contained (no tools, no secrets in context, citation verification), not solved. See [../SECURITY.md](../SECURITY.md).
- **Original file storage:** metadata/chunks live in Postgres; in production, originals belong in object storage (S3/R2) — the free-tier filesystem is ephemeral and must not be treated as storage.
