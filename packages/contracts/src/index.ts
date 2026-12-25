/** CiteVault AI API contract — the exact shapes apps/api serves and apps/web consumes. */

export type Role = "owner" | "admin" | "editor" | "analyst" | "viewer";

export interface User { id: string; email: string; name: string; totp_enabled: boolean }
export interface Org { id: string; name: string; slug: string; plan: string; monthly_budget_inr: number }
export interface AuthResponse { user: User; org: Org; role: Role; mfa_required?: boolean }
export interface MfaChallenge { mfa_required: true; challenge: string }

export interface Collection {
  id: string; org_id: string; name: string; description: string;
  document_count: number; created_at: string | null;
}
export interface CollectionAcl { collection_id: string; group_ids: string[]; user_ids: string[]; roles: string[] }
export interface Group { id: string; name: string; user_ids: string[] }

export interface DocumentSummary {
  id: string; org_id: string; collection_id: string; title: string;
  source_type: "upload" | "url" | "webhook" | "seed"; source_url: string; mime: string;
  sha256: string; version: number; status: "indexed" | "needs_ocr" | "failed" | "deleted";
  needs_ocr: boolean; redact_pii: boolean; pii_redactions: number; injection_flags: number;
  chunk_count: number; deleted_at: string | null; created_at: string | null; deduped?: boolean;
}
export interface DocElement { kind: "heading" | "paragraph" | "table" | "list"; text: string; page: number | null; section: string; level: number }
export interface DocChunk {
  id: string; ordinal: number; text: string; contextual_text: string; parent_text: string;
  section: string; page: number | null; heading_path: string; token_count: number;
}
export interface DocumentDetail extends DocumentSummary { elements: DocElement[]; chunks: DocChunk[] }
export interface Job { id: string; kind: string; status: string; detail: Record<string, unknown>; error: string; created_at: string | null }

export interface Citation {
  n: number; chunk_id: string; document_id: string; document_title: string;
  page: number | null; section: string; quote: string;
}
export interface QueryStage { name: string; ms: number; detail: string }
export interface QueryRequest { question: string; collection_ids?: string[]; stream?: boolean }
export interface QueryResponse {
  answer: string; citations: Citation[]; abstained: boolean; missing: string[];
  confidence: number; trace_id: string; latency_ms: number; cost_inr: number;
  cached: boolean; stages: QueryStage[];
}
export type QueryStreamEvent =
  | { event: "stage"; data: QueryStage }
  | { event: "token"; data: { token: string } }
  | { event: "final"; data: QueryResponse };

export interface TraceChunkScore {
  chunk_id: string; document_id: string; document_title: string;
  dense: number; bm25: number; rrf: number; rerank: number; section: string; page: number | null;
}
export interface Trace {
  id: string; question: string; answer: string; abstained: boolean; confidence: number;
  intent: string; citations: Citation[]; latency_ms: number; cost_inr: number; cached: boolean;
  created_at: string | null; rewrites?: string[]; chunks?: TraceChunkScore[]; stages?: QueryStage[];
  latency_breakdown?: Record<string, number>; tokens_in?: number; tokens_out?: number;
}

export interface EvalDataset { id: string; name: string; description: string; item_count: number }
export interface EvalItemInput {
  question: string; expected_answer?: string; expected_keywords?: string[];
  expected_document_title?: string; should_abstain?: boolean;
}
export interface EvalMetrics {
  faithfulness: number; relevancy: number; context_precision: number; context_recall: number;
  citation_accuracy: number; p95_latency_ms: number; cost_per_query_inr: number; items: number;
}
export interface EvalRun { id: string; dataset_id: string; metrics: EvalMetrics; results: Array<Record<string, unknown>>; created_at: string | null }

export interface Plan {
  id: "starter" | "growth" | "enterprise"; name: string; price_paise: number; price_inr: number;
  currency: "INR"; gst_rate: 18;
  limits: { collections: number; documents: number; queries_per_month: number; members: number };
  features: string[];
}
export interface Invoice {
  id: string; number: string; plan: string; subtotal_paise: number; gst_paise: number;
  cgst_paise: number; sgst_paise: number; igst_paise: number; total_paise: number; total_inr: number;
  currency: string; status: string; gstin: string; place_of_supply: string; payment_ref: string;
  created_at: string | null;
}
export interface BillingProfile { billing_name: string; billing_email: string; gstin: string; state_code: string; billing_address: string }
export interface RazorpayOrder {
  order_id: string; razorpay_order_id: string; key_id: string | null; amount_paise: number;
  currency: "INR"; plan: string; mode: "live" | "local_simulation";
}

export interface Member { id: string; user_id: string; email: string; name: string; role: Role; totp_enabled: boolean }
export interface ApiKeySummary { id: string; name: string; prefix: string; role: Role; last_used_at: string | null; created_at: string | null }
export interface ApiKeyCreated extends Omit<ApiKeySummary, "last_used_at" | "created_at"> { key: string; shown_once: true }
export interface AuditEntry {
  id: string; actor: string; action: string; detail: Record<string, unknown>;
  prev_hash: string; entry_hash: string; created_at: string | null;
}
export interface Overview {
  collections: number; documents: number; chunks: number; members: number;
  queries_this_month: number; abstention_rate: number; avg_latency_ms: number;
  avg_confidence: number; cost_this_month_inr: number; monthly_budget_inr: number;
  plan: string; role: Role;
}
export interface ExportBundle {
  manifest: Record<string, unknown>; algorithm: "Ed25519"; key_source: "env" | "ephemeral";
  signature_b64: string; public_key_b64: string; manifest_sha256: string;
}

/** All cookie-authenticated mutations must send this header (CSRF defence). */
export const CSRF_HEADER = { "X-Requested-With": "XMLHttpRequest" } as const;

export const ENDPOINTS = {
  register: "/api/v1/auth/register", login: "/api/v1/auth/login", logout: "/api/v1/auth/logout",
  me: "/api/v1/auth/me", refresh: "/api/v1/auth/refresh",
  mfaVerify: "/api/v1/auth/mfa/verify", mfaEnroll: "/api/v1/auth/mfa/enroll",
  mfaVerifyEnroll: "/api/v1/auth/mfa/verify-enroll", mfaDisable: "/api/v1/auth/mfa/disable",
  collections: "/api/v1/collections", groups: "/api/v1/groups",
  documents: "/api/v1/documents", documentUpload: "/api/v1/documents/upload",
  documentUrl: "/api/v1/documents/url", jobs: "/api/v1/jobs",
  query: "/api/v1/query", queryStream: "/api/v1/query/stream", traces: "/api/v1/traces",
  evalDatasets: "/api/v1/evals/datasets", evalRun: "/api/v1/evals/run", evalRuns: "/api/v1/evals/runs",
  billingPlans: "/api/v1/billing/plans", billingOverview: "/api/v1/billing/overview",
  billingInvoices: "/api/v1/billing/invoices", billingProfile: "/api/v1/billing/profile",
  razorpayOrder: "/api/v1/billing/razorpay/order", razorpayVerify: "/api/v1/billing/razorpay/verify",
  stripeCheckout: "/api/v1/billing/stripe/checkout",
  members: "/api/v1/members", apiKeys: "/api/v1/api-keys", audit: "/api/v1/audit",
  auditVerify: "/api/v1/audit/verify", exportBundle: "/api/v1/exports/bundle",
  overview: "/api/v1/overview", healthz: "/healthz", readyz: "/readyz",
} as const;
