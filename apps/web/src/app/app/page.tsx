"use client";
import Link from "next/link";
import { api } from "@/lib/api";
import { inrCost, ist, ms, numIN, pct } from "@/lib/format";
import { asList, num, str, type Job, type Rec, type Trace } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { Card, EmptyState, ErrorBox, Kpi, PageHead, Pill, Skeleton, StatusPill } from "@/components/ui";

interface Overview { kpis: Rec; traces: Trace[]; jobs: Job[]; raw: Rec }
async function loadOverview(): Promise<Overview> {
  const raw = await api<Rec>("/overview");
  const kpis = (raw.kpis && typeof raw.kpis === "object" ? raw.kpis : raw) as Rec;
  return { kpis, traces: asList<Trace>(raw.recent_traces ?? raw.traces, "recent_traces"), jobs: asList<Job>(raw.recent_jobs ?? raw.jobs, "recent_jobs"), raw };
}
const pick = (o: Rec, ...keys: string[]) => { for (const k of keys) { const v = num(o[k]); if (v != null) return v; } return null; };

export default function OverviewPage() {
  const { data, error, loading, reload } = useLoad(loadOverview);
  return (
    <div>
      <PageHead title="Overview" sub="Your vault at a glance — every figure below comes from the API, nothing is estimated in the browser."
        action={<Link href="/app/chat" className="hard-sm border border-ink bg-signal px-4 py-2 text-sm font-medium text-surface hover:bg-ink">Ask a question</Link>} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Skeleton rows={5} />}
      {data && (
        <>
          <div className="grid gap-px border border-ink bg-ink sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Collections" value={numIN(pick(data.kpis, "collections", "collection_count"))} hint="Permission-scoped document sets" tone="signal" />
            <Kpi label="Documents indexed" value={numIN(pick(data.kpis, "documents", "document_count", "indexed_documents"))}
              hint={`${numIN(pick(data.kpis, "chunks", "chunk_count"))} passages`} tone="ink" />
            <Kpi label="Answers served" value={numIN(pick(data.kpis, "queries", "query_count", "answers", "traces", "trace_count"))}
              hint={`Abstention rate ${pct(pick(data.kpis, "abstention_rate"))}`} tone="verdigris" />
            <Kpi label="Spend this period" value={inrCost(pick(data.kpis, "cost_inr", "spend_inr", "total_cost_inr"))}
              hint={`Median latency ${ms(pick(data.kpis, "median_latency_ms", "avg_latency_ms"))}`} tone="ochre" />
          </div>
          {typeof data.raw.embedder_mode === "string" && (
            <p className="mt-4"><Pill tone="ink">Embedder: {String(data.raw.embedder_mode)}</Pill>
              {data.raw.embedder_mode === "local" && <span className="ml-2 text-xs text-muted">Local embedder mode — retrieval runs on-device; citations still point at retrieved passages.</span>}</p>
          )}
          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between"><h2 className="text-base">Recent questions</h2>
                <Link href="/app/traces" className="text-sm font-medium text-signal">All traces</Link></div>
              {data.traces.length === 0
                ? <p className="text-sm text-muted">No questions yet. Ask your first cited question to create a trace.</p>
                : <ul className="divide-y divide-line">{data.traces.slice(0, 6).map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{str(t.question, "Untitled question")}</span>
                    {t.abstained ? <Pill tone="crimson">Abstained</Pill> : <Pill tone="verdigris">Answered</Pill>}
                    <span className="tnum text-xs text-muted">{ms(num(t.latency_ms))}</span>
                  </li>))}</ul>}
            </Card>
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between"><h2 className="text-base">Ingestion jobs</h2>
                <Link href="/app/knowledge" className="text-sm font-medium text-signal">Knowledge</Link></div>
              {data.jobs.length === 0
                ? <p className="text-sm text-muted">No ingestion jobs yet. Upload a document to start indexing.</p>
                : <ul className="divide-y divide-line">{data.jobs.slice(0, 6).map((j) => (
                  <li key={j.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{str(j.document_title ?? j.kind ?? j.type, "Ingestion job")}</span>
                    <StatusPill status={j.status} />
                    <span className="text-xs text-muted">{ist(j.updated_at ?? j.created_at)}</span>
                  </li>))}</ul>}
            </Card>
          </div>
          {pick(data.kpis, "documents", "document_count") === 0 && (
            <div className="mt-6"><EmptyState title="Your vault is empty"
              body="Create a collection and upload your first document, then ask a question and watch the citation land on the exact passage."
              action={<Link href="/app/knowledge" className="hard-sm border border-ink bg-signal px-4 py-2 text-sm font-medium text-surface">Add documents</Link>} /></div>
          )}
        </>
      )}
    </div>
  );
}
