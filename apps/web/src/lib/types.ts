export type Rec = Record<string, unknown>;
export interface Me { id?: string; email: string; name?: string; role?: string; organization?: string; organization_id?: string; tenant?: string; mfa_enabled?: boolean; [k: string]: unknown }
export interface Collection { id: string; name: string; description?: string; document_count?: number; chunk_count?: number; visibility?: string; created_at?: string; [k: string]: unknown }
export interface Doc { id: string; title?: string; filename?: string; name?: string; collection_id?: string; status?: string; page_count?: number; chunk_count?: number; size_bytes?: number; source_url?: string; created_at?: string; error?: string; [k: string]: unknown }
export interface Job { id: string; kind?: string; type?: string; status: string; progress?: number; document_id?: string; document_title?: string; error?: string; created_at?: string; updated_at?: string; [k: string]: unknown }
export interface Citation { n: number; chunk_id: string; document_id: string; document_title: string; page?: number | null; section?: string | null; quote: string; score?: number }
export interface QueryResult { answer: string; citations: Citation[]; abstained: boolean; missing?: string[] | string | null; confidence?: number | null; trace_id?: string; latency_ms?: number; cost_inr?: number; cached?: boolean }
export interface Trace { id: string; question?: string; answer?: string; abstained?: boolean; confidence?: number; latency_ms?: number; cost_inr?: number; cached?: boolean; created_at?: string; scores?: Rec; citations?: Citation[]; stages?: unknown; [k: string]: unknown }
export interface EvalDataset { id: string; name: string; description?: string; item_count?: number; created_at?: string; [k: string]: unknown }
export interface EvalRun { id: string; dataset_id?: string; dataset_name?: string; status?: string; metrics?: Rec; created_at?: string; [k: string]: unknown }
export interface Member { id: string; email: string; name?: string; role: string; status?: string; [k: string]: unknown }
export interface ApiKey { id: string; name: string; prefix?: string; last4?: string; created_at?: string; last_used_at?: string; key?: string; [k: string]: unknown }
export interface AuditEntry { id: string; action: string; actor?: string; resource?: string; detail?: string; hash?: string; prev_hash?: string; created_at?: string; [k: string]: unknown }
export interface Plan { id: string; name: string; price_inr?: number; price_monthly_inr?: number; amount_inr?: number; features?: string[]; limits?: Rec; [k: string]: unknown }
export interface Invoice { id: string; number?: string; amount_inr?: number; total_inr?: number; gst_inr?: number; status?: string; created_at?: string; period?: string; [k: string]: unknown }

/** Normalise list payloads: bare array, {items}, {data}, {results} or keyed. */
export function asList<T>(v: unknown, ...keys: string[]): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v && typeof v === "object") {
    const o = v as Rec;
    for (const k of [...keys, "items", "data", "results", "rows"]) if (Array.isArray(o[k])) return o[k] as T[];
  }
  return [];
}
export const str = (v: unknown, fallback = "—"): string => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : fallback);
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
