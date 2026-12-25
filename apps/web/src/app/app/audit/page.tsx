"use client";
import { useState } from "react";
import { api, download, errMsg, post } from "@/lib/api";
import { ist, titleCase } from "@/lib/format";
import { asList, str, type AuditEntry, type Rec } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { Button, Card, EmptyState, ErrorBox, Input, PageHead, Pill, Skeleton, Table } from "@/components/ui";

export default function AuditPage() {
  const audit = useLoad(async () => asList<AuditEntry>(await api("/audit"), "entries", "audit"));
  const [q, setQ] = useState("");
  const [verify, setVerify] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState<"verify" | "export" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = (audit.data ?? []).filter((a) =>
    !q || `${a.action} ${a.actor ?? ""} ${a.resource ?? ""} ${a.detail ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  async function verifyChain() {
    setBusy("verify"); setError(null); setVerify(null);
    try {
      let res: Rec;
      try { res = await post<Rec>("/audit/verify", {}); }
      catch { res = await api<Rec>("/audit/verify"); }
      const ok = res.valid === true || res.ok === true || res.verified === true;
      const checked = typeof res.checked === "number" ? ` ${res.checked} entries checked.` : "";
      setVerify({ ok, message: ok
        ? `Hash chain intact.${checked} No entry has been altered since it was written.`
        : `Chain verification failed.${checked} ${str(res.detail ?? res.message, "An entry does not match its recorded hash — investigate before trusting this log.")}` });
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  }
  async function exportBundle() {
    setBusy("export"); setError(null);
    try { await download("/exports/bundle", "citevault-export-bundle.json"); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  }

  return (
    <div>
      <PageHead title="Audit log" sub="Append-only record of workspace actions, hash-chained so tampering is detectable."
        action={<div className="flex gap-2">
          <Button variant="ghost" disabled={busy !== null} onClick={exportBundle}>{busy === "export" ? "Preparing…" : "Export bundle"}</Button>
          <Button disabled={busy !== null} onClick={verifyChain}>{busy === "verify" ? "Verifying…" : "Verify hash chain"}</Button>
        </div>} />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}
      {verify && (
        <p role="status" className={`mb-4 border px-4 py-3 text-sm ${verify.ok
          ? "border-verdigris/30 bg-verdigris/5 text-verdigris" : "border-crimson/30 bg-crimson/5 text-crimson"}`}>
          {verify.ok ? "✓ " : "✕ "}{verify.message}
        </p>
      )}
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by action, actor or resource…"
        aria-label="Filter audit log" className="mb-4 max-w-sm" />
      {audit.error && <ErrorBox message={audit.error} onRetry={audit.reload} />}
      {audit.loading && !audit.data && <Skeleton rows={5} />}
      {audit.data?.length === 0 && <EmptyState title="No audit entries yet" body="Sign-ins, uploads, ACL changes and billing events will be recorded here with their hashes." />}
      {(audit.data?.length ?? 0) > 0 && (rows.length === 0
        ? <p className="text-sm text-muted">No entries match “{q}”.</p>
        : <Table head={["Action", "Actor", "Resource", "Hash", "When (IST)"]}>
            {rows.map((a) => (
              <tr key={a.id} className="hover:bg-canvas">
                <td className="px-4 py-3"><span className="font-medium">{titleCase(a.action)}</span>
                  {a.detail && <span className="block max-w-[320px] truncate text-xs text-muted">{a.detail}</span>}</td>
                <td className="px-4 py-3 text-muted">{str(a.actor)}</td>
                <td className="mono max-w-[200px] truncate px-4 py-3 text-xs">{str(a.resource)}</td>
                <td className="mono max-w-[160px] truncate px-4 py-3 text-xs text-muted" title={a.hash}>{a.hash ? `${a.hash.slice(0, 16)}…` : "—"}</td>
                <td className="px-4 py-3 text-muted">{ist(a.created_at)}</td>
              </tr>
            ))}
          </Table>)}
      <Card className="mt-6 p-5 text-sm text-muted">
        <p className="flex items-center gap-2"><Pill tone="ink">How verification works</Pill></p>
        <p className="mt-2 leading-relaxed">
          Each entry stores a hash of its contents plus the previous entry&apos;s hash. “Verify hash chain” asks the API to
          recompute the chain; any edited or deleted entry breaks every hash after it. The export bundle contains the
          workspace data the API packages for portability — treat it as sensitive.
        </p>
      </Card>
    </div>
  );
}
