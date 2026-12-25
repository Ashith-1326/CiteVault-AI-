# CiteVault AI — API

FastAPI + async SQLAlchemy + Pydantic v2. Cited RAG over company documents for
Indian teams: Razorpay-first billing with GST invoices, ACL-scoped retrieval,
traces, and golden-set evals. Works with **zero external keys** — a
deterministic local embedder (dim-384 hashing n-gram TF) and extractive
grounded answering are the defaults; OpenAI/Gemini/Ollama plug in via env.

## Run
```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload --port 8000
# demo seed (SEED_DEMO=true): demo@citevault.dev / citevault-demo
.venv/bin/python -m pytest tests -q          # needs requirements-dev.txt
.venv/bin/python scripts/e2e_smoke.py        # seed→login→upload→cited query→abstain→eval
```

## Deploy (Render + Neon, free tier)
- `DATABASE_URL` = Neon Postgres URL (`sslmode=require` is normalised to
  asyncpg `ssl=require` automatically). Vectors are portable JSON columns, so
  the same schema runs on SQLite and Neon; no pgvector dependency.
- `REDIS_URL=memory://` (default) uses in-process cache semantics; set a real
  Redis URL when available — `/readyz` reports the mode honestly.
- Migrations: `alembic upgrade head` (SQLite batch mode + Postgres safe).
  The app also `create_all`s on boot so a fresh free-tier deploy just works.

## RAG pipeline (all real, no stubs)
Parsers: pypdf (per-page) + stdlib zip/XML for DOCX/PPTX/XLSX (tables →
markdown), Markdown/HTML/TXT → structured elements (heading/paragraph/table/
list, page, section). Scanned PDFs are flagged `needs_ocr`, never silently
indexed. Hierarchical parent/child chunking at sentence boundaries with a
stored contextual prepend (title/section/page). SHA-256 dedupe + versioning,
soft delete, optional PII redaction (email/PAN/Aadhaar/card/IN phone),
prompt-injection sanitisation + `<untrusted_document>` wrapping for LLM calls.

Retrieval: **ACL pre-filter inside the candidate SQL** (tenant + collection
ACL + document ACL), dense + BM25 hybrid fused with RRF, cross-feature rerank
scorer, MMR under a token budget. Intent classification, multi-query
expansion, CRAG grader with one corrective rewrite, then abstention with
missing-term reporting instead of fabrication. LLM answers (when configured)
must return JSON with citation chunk IDs; hallucinated IDs are rejected and
the extractive answer is used. Semantic cache is scoped by
tenant + ACL hash and invalidated on any ingest/ACL change. Monthly budget
cap (₹) enforced per org; every query writes a trace with rewrites, per-chunk
dense/BM25/RRF/rerank scores, latency breakdown, tokens and cost.

Evals compute faithfulness, relevancy, context precision/recall, citation
accuracy, p95 latency and cost/query from real pipeline runs.

## Auth & security
HttpOnly `SameSite=Strict` cookies (`cv_access` JWT + `cv_refresh` opaque,
server-side sessions with rotation), Argon2id passwords, login backoff
lockout, TOTP MFA, CSRF custom-header requirement on cookie mutations,
RBAC owner/admin/editor/analyst/viewer, `cv_live_` API keys (SHA-256 hashed,
shown once), hash-chained audit log with `/audit/verify`, Ed25519-signed
export bundles, SSRF-guarded URL ingestion, HMAC-verified inbound webhooks
(Confluence/Notion/Slack) with idempotency — all fail-closed (503) when
secrets are unconfigured.

## Billing (India-first)
Plans ₹4,999 / ₹19,999 / ₹79,999 per month excl. 18% GST. Razorpay primary
(UPI/cards/netbanking); Stripe secondary, env-gated fail-closed 503. GST
invoices split CGST+SGST intra-state, IGST inter-state, with GSTIN +
place of supply. Without Razorpay keys, non-production returns a clearly
labelled `local_simulation` order; production fails closed with 503.

## Honest limits
- Local embedder is lexical (hashing n-grams), not a semantic transformer;
  set `EMBEDDING_PROVIDER=openai|gemini|ollama` for true semantic vectors.
- Extractive answers quote source sentences; set `LLM_PROVIDER` for synthesis.
- Candidate scoring loads up to 5,000 ACL-filtered chunks per query — fine for
  SME corpora; move to pgvector ANN beyond that.
- OCR is flagged (`needs_ocr`), not performed. Ingestion is synchronous
  (recorded as jobs); a queue is the next step at scale.
