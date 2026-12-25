"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { inrCost, ist, ms, pct, titleCase } from "@/lib/format";
import { asList, num, str, type Rec, type Trace } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { Card, EmptyState, ErrorBox, Input, PageHead, Pill, Skeleton, Table } from "@/components/ui";

export default function TracesPage() {
  const traces = useLoad(async () => asList<Trace>(await api("/traces"), "traces"));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "answered" | "abstained">("all");
  const [q, setQ] = useState("");
  const detail = useLoad(async () => (selectedId ? await api<Trace>(`/traces/${encodeURIComponent(selectedId)}`) : null), [selectedId]);
  const rows = (traces.data ?? []).filter((t) =>
    (filter === "all" || (filter === "abstained") === !!t.abstained) &&
    (!q || str(t.question, "").toLowerCase().includes(q.toLowerCase())));
  const d = detail.data;
  const scores: [string, number][] = d?.scores && typeof d.scores === "object"
    ? Object.entries(d.scores as Rec).flatMap(([k, v]) => { const n = num(v); return n == null ? [] : [[k, n] as [string, number]]; })
    : [];

  return (
    <div>
      <PageHead title="Traces" sub="Every query leaves a trace: stages, verification scores, latency and ₹ cost. Cached answers are labelled." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line bg-card p-0.5" role="group" aria-label="Filter traces">
          {(["all", "answered", "abstained"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
              className={`rounded-md px-3 py-1.5 text-sm capitalize ${filter === f ? "bg-cobalt/10 font-medium text-cobalt" : "text-muted"}`}>{f}</button>
          ))}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions…" aria-label="Search traces" className="max-w-xs" />
      </div>
      {traces.error && <ErrorBox message={traces.error} onRetry={traces.reload} />}
      {traces.loading && !traces.data && <Skeleton rows={5} />}
      {traces.data?.length === 0 && <EmptyState title="No traces yet" body="Ask a question in the chat and its full trace — retrieval, reranking, verification, cost — will appear here." />}
      {(traces.data?.length ?? 0) > 0 && (
        <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
          <div className="min-w-0">
            {rows.length === 0
              ? <p className="text-sm text-muted">No traces match this filter.</p>
              : <Table head={["Question", "Outcome", "Confidence", "Latency", "Cost", "When"]}>
                  {rows.map((t) => (
                    <tr key={t.id} onClick={() => setSelectedId(t.id)}
                      className={`cursor-pointer hover:bg-canvas ${selectedId === t.id ? "bg-cobalt/5" : ""}`}>
                      <td className="max-w-[300px] px-4 py-3"><span className="block truncate font-medium">{str(t.question, "Untitled question")}</span>
                        <span className="mono block truncate text-xs text-muted">{t.id}</span></td>
                      <td className="px-4 py-3">{t.abstained ? <Pill tone="rose">Abstained</Pill> : <Pill tone="emerald">Answered</Pill>}
                        {t.cached && <span className="ml-1"><Pill tone="amber">Cached</Pill></span>}</td>
                      <td className="tnum px-4 py-3">{pct(num(t.confidence))}</td>
                      <td className="tnum px-4 py-3">{ms(num(t.latency_ms))}</td>
                      <td className="tnum px-4 py-3">{inrCost(num(t.cost_inr))}</td>
                      <td className="px-4 py-3 text-muted">{ist(t.created_at)}</td>
                    </tr>
                  ))}
                </Table>}
          </div>
          <Card className="h-fit p-5">
            {!selectedId && <p className="text-sm text-muted">Select a trace to inspect its scores, citations and stage timings.</p>}
            {selectedId && detail.loading && <div className="space-y-2" aria-busy="true"><div className="cv-skeleton h-5 w-2/3 rounded" /><div className="cv-skeleton h-24 rounded-xl" /></div>}
            {selectedId && detail.error && <ErrorBox message={detail.error} onRetry={detail.reload} />}
            {d && (
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {d.abstained ? <Pill tone="rose">Abstained</Pill> : <Pill tone="emerald">Answered</Pill>}
                  {d.cached && <Pill tone="amber">Cached</Pill>}
                  <span className="mono text-xs text-muted">{d.id}</span>
                </div>
                <h2 className="mt-3 text-base leading-snug">{str(d.question, "Untitled question")}</h2>
                {d.answer && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">{d.answer}</p>}
                <dl className="tnum mt-4 grid grid-cols-3 gap-3 text-center">
                  {[["Confidence", pct(num(d.confidence))], ["Latency", ms(num(d.latency_ms))], ["Cost", inrCost(num(d.cost_inr))]].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-canvas px-2 py-3">
                      <dt className="text-xs text-muted">{k}</dt><dd className="mt-0.5 font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                {scores.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold">Verification scores</h3>
                    <div className="mt-2 space-y-2.5">
                      {scores.map(([k, v]) => (
                        <div key={k} className="text-xs">
                          <div className="flex justify-between"><span className="text-muted">{titleCase(k)}</span>
                            <span className="tnum font-medium">{v <= 1 ? pct(v) : v.toFixed(3)}</span></div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                            <div className={`h-full rounded-full ${v >= 0.7 ? "bg-emerald" : v >= 0.45 ? "bg-amber" : "bg-rose"}`}
                              style={{ width: `${Math.min(100, v <= 1 ? v * 100 : v)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {Array.isArray(d.stages) && d.stages.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold">Stages</h3>
                    <ol className="mt-2 space-y-1.5 text-sm">
                      {(d.stages as Rec[]).map((s, i) => (
                        <li key={i} className="flex items-center justify-between gap-3 rounded-lg bg-canvas px-3 py-2">
                          <span className="capitalize">{str(s.name ?? s.stage, `Stage ${i + 1}`)}</span>
                          <span className="tnum text-xs text-muted">{ms(num(s.latency_ms ?? s.duration_ms))}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {(d.citations?.length ?? 0) > 0 && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold">Citations</h3>
                    <ul className="mt-2 space-y-2">
                      {d.citations!.map((c) => (
                        <li key={`${c.n}-${c.chunk_id}`} className="rounded-xl border border-line p-3 text-sm">
                          <p className="font-medium">[{c.n}] {c.document_title}
                            <span className="ml-2 text-xs font-normal text-muted">{c.page != null ? `p. ${c.page}` : ""}{c.section ? ` · ${c.section}` : ""}</span></p>
                          <p className="mt-1 line-clamp-3 text-muted">“{c.quote}”</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-4 text-xs text-muted">{ist(d.created_at)}</p>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
