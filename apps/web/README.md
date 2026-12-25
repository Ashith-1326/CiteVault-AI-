# CiteVault AI — web

Next.js (App Router) + TypeScript + Tailwind CSS v4 + Framer Motion. Bright corporate theme, India-first (₹, IST, en-IN).

## Run

```bash
npm install
API_INTERNAL_URL=http://localhost:8000 npm run dev   # or NEXT_PUBLIC_API_URL
npm run typecheck && npm run build
```

The browser only talks to the web origin: `/api/*` is rewritten to the API origin
(`API_INTERNAL_URL`, falling back to `NEXT_PUBLIC_API_URL`, default `http://localhost:8000`),
so session cookies stay first-party HttpOnly. Mutations send `X-Requested-With: XMLHttpRequest`
and `credentials: "include"`. No token is stored in JS.

## Routes

- `/` flagship landing (Canvas2D citation mesh, sandbox-labelled), `/login`, `/register` (incl. MFA challenge)
- `/app` overview KPIs · `/app/chat` streaming cited answers (SSE `/query/stream`, stage pills,
  citation drawer with exact quote, abstention state) · `/app/knowledge` collections, upload/URL,
  ACL editor, ingestion jobs · `/app/evals` datasets, runs, metric comparison · `/app/traces` inspector
- `/app/billing` ₹ plans, Razorpay checkout.js + server verify, GST invoices/profile
- `/app/audit` hash-chain verify + export bundle · `/app/settings` members, `cv_live_` API keys, TOTP MFA
- Cmd+K palette; MotionEngineProvider Full/Balanced/Reduced (persisted, respects prefers-reduced-motion)

Demo (sandbox): `demo@citevault.dev` / `citevault-demo`. App pages show API data only — no fake data.
