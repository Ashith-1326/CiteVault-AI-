// Same-origin API via Next rewrite proxy (/api/* -> API origin).
// Sessions are HttpOnly cookies set by the API; no token is stored in JS.
// credentials:"include" sends cookies; X-Requested-With on every mutation
// satisfies the API CSRF custom-header check.
export class ApiError extends Error {
  status: number; code?: string;
  constructor(status: number, detail: string, code?: string) { super(detail); this.status = status; this.code = code; }
}
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
function headersFor(init: RequestInit): Headers {
  const h = new Headers(init.headers);
  const method = (init.method || "GET").toUpperCase();
  if (MUTATING.has(method)) h.set("X-Requested-With", "XMLHttpRequest");
  if (init.body && typeof init.body === "string" && !h.has("Content-Type")) h.set("Content-Type", "application/json");
  return h;
}
async function raw(path: string, init: RequestInit): Promise<Response> {
  return fetch(`/api/v1${path}`, { ...init, headers: headersFor(init), credentials: "include" });
}
let refreshing: Promise<boolean> | null = null;
function refreshOnce(): Promise<boolean> {
  refreshing ??= raw("/auth/refresh", { method: "POST" }).then((r) => r.ok).catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}
async function parseError(res: Response): Promise<ApiError> {
  let detail = `Request failed (${res.status})`, code: string | undefined;
  try {
    const d = await res.json();
    if (typeof d?.detail === "string") detail = d.detail;
    else if (Array.isArray(d?.detail) && d.detail[0]?.msg) detail = String(d.detail[0].msg);
    else if (typeof d?.message === "string") detail = d.message;
    code = d?.code;
  } catch { /* non-JSON error body */ }
  return new ApiError(res.status, detail, code);
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const attempt = async (): Promise<Response> => {
    try { return await raw(path, init); }
    catch { throw new ApiError(0, "Cannot reach the CiteVault API. Check that the API service is running, then retry."); }
  };
  let res = await attempt();
  const noRefresh = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/mfa"].some((p) => path.startsWith(p));
  if (res.status === 401 && !noRefresh && (await refreshOnce())) res = await attempt();
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  try { return (await res.json()) as T; }
  catch { throw new ApiError(res.status, "The API returned an unreadable response. Try again."); }
}
export const post = <T,>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: "PUT", body: JSON.stringify(body) });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body: JSON.stringify(body) });
export const del = <T,>(path: string) => api<T>(path, { method: "DELETE" });
export async function upload<T>(path: string, form: FormData): Promise<T> {
  // No Content-Type: browser sets multipart boundary. CSRF header still set.
  return api<T>(path, { method: "POST", body: form });
}
export async function logout(): Promise<boolean> {
  try { return (await raw("/auth/logout", { method: "POST" })).ok; } catch { return false; }
}
export async function download(path: string, filename: string): Promise<void> {
  let res: Response;
  try { res = await raw(path, { method: "POST" }); if (res.status === 405 || res.status === 404) res = await raw(path, {}); }
  catch { throw new ApiError(0, "Cannot reach the CiteVault API."); }
  if (!res.ok) throw await parseError(res);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
export const isAuthError = (e: unknown) => e instanceof ApiError && e.status === 401;

/* ---- Streaming query (SSE over fetch; EventSource cannot POST) ---- */
export interface StreamHandlers {
  onStage?: (stage: string, detail?: string) => void;
  onToken?: (token: string) => void;
  onFinal?: (result: unknown) => void;
}
export async function streamQuery(body: unknown, h: StreamHandlers, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await raw("/query/stream", { method: "POST", body: JSON.stringify(body), signal, headers: { Accept: "text/event-stream" } });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Cannot reach the CiteVault API. Check that the API service is running, then retry.");
  }
  if (!res.ok) throw await parseError(res);
  if (!res.body) throw new ApiError(res.status, "Streaming is not available in this browser response.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", final: unknown = null;
  const dispatch = (event: string, data: string) => {
    let payload: unknown = data;
    try { payload = JSON.parse(data); } catch { /* plain-text token */ }
    const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
    const type = event || (typeof p.type === "string" ? p.type : "");
    if (type === "stage" || typeof p.stage === "string" && type !== "final" && type !== "token")
      h.onStage?.(String(p.stage ?? p.name ?? "working"), typeof p.detail === "string" ? p.detail : undefined);
    else if (type === "token" || type === "delta")
      h.onToken?.(typeof payload === "string" ? payload : String(p.token ?? p.text ?? p.delta ?? ""));
    else if (type === "final" || type === "done" || type === "result") {
      final = (p.result && typeof p.result === "object" ? p.result : payload);
      h.onFinal?.(final);
    } else if (type === "error") throw new ApiError(0, String(p.detail ?? p.message ?? "The query stream failed."));
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0 || (idx = buffer.indexOf("\r\n\r\n")) >= 0) {
      const sepLen = buffer.startsWith("\r\n\r\n", idx) ? 4 : 2;
      const block = buffer.slice(0, idx); buffer = buffer.slice(idx + sepLen);
      let event = ""; const dataLines: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length) dispatch(event, dataLines.join("\n"));
    }
  }
  if (buffer.trim()) { // trailing frame without blank line
    const data = buffer.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
    if (data) dispatch("", data);
  }
  return final;
}
