"use client";
import { useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { api, del, errMsg, post } from "@/lib/api";
import { ist, pct, titleCase } from "@/lib/format";
import { asList, num, str, type EvalDataset, type EvalRun, type Rec } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHead, Pill, Skeleton, StatusPill, Table, Textarea } from "@/components/ui";

interface EvalItem { id: string; question: string; expected_answer?: string; expected_citations?: unknown; [k: string]: unknown }
const metricEntries = (r: EvalRun): [string, number][] =>
  Object.entries((r.metrics ?? {}) as Rec).flatMap(([k, v]) => { const n = num(v); return n == null ? [] : [[k, n] as [string, number]]; });

export default function EvalsPage() {
  const datasets = useLoad(async () => asList<EvalDataset>(await api("/evals/datasets"), "datasets"));
  const runs = useLoad(async () => asList<EvalRun>(await api("/evals/runs"), "runs"));
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = (datasets.data ?? []).find((d) => d.id === activeId) ?? datasets.data?.[0] ?? null;
  const items = useLoad(async () => active
    ? asList<EvalItem>(await api(`/evals/datasets/${active.id}/items`), "items") : [], [active?.id]);
  const [showNew, setShowNew] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);

  const metricKeys = useMemo(() => [...new Set((runs.data ?? []).flatMap((r) => metricEntries(r).map(([k]) => k)))], [runs.data]);
  const compared = (runs.data ?? []).filter((r) => compare.includes(r.id));

  async function runEval() {
    if (!active) return;
    setRunning(true); setError(null); setNotice(null);
    try {
      await post(`/evals/datasets/${active.id}/run`, {});
      setNotice(`Evaluation started for “${active.name}”. Results appear in runs below when the API finishes.`);
      await runs.reload();
    } catch (e) {
      try { await post("/evals/run", { dataset_id: active.id }); setNotice("Evaluation started."); await runs.reload(); }
      catch { setError(errMsg(e)); }
    } finally { setRunning(false); }
  }

  return (
    <div>
      <PageHead title="Evaluations" sub="Golden question sets measure whether answers stay faithful and cited. Compare runs before changing prompts or retrieval."
        action={<Button onClick={() => setShowNew(true)}>New dataset</Button>} />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}
      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald/30 bg-emerald/5 px-4 py-3 text-sm text-emerald">{notice}</p>}
      {datasets.error && <ErrorBox message={datasets.error} onRetry={datasets.reload} />}
      {datasets.loading && !datasets.data && <Skeleton rows={4} />}
      {datasets.data?.length === 0 && (
        <EmptyState title="No evaluation datasets yet"
          body="Create a dataset of questions with expected answers. Each run scores faithfulness, citation quality and abstention behaviour."
          action={<Button onClick={() => setShowNew(true)}>Create a dataset</Button>} />
      )}
      {(datasets.data?.length ?? 0) > 0 && (
        <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
          <div className="space-y-2">
            {(datasets.data ?? []).map((d) => (
              <Card key={d.id} spot className={`p-4 ${active?.id === d.id ? "border-cobalt/50 ring-1 ring-cobalt/25" : ""}`}>
                <button onClick={() => setActiveId(d.id)} className="w-full text-left">
                  <span className="font-semibold">{d.name}</span>
                  {d.description && <span className="mt-0.5 block truncate text-sm text-muted">{d.description}</span>}
                  <span className="tnum mt-2 block text-xs text-muted">
                    {typeof d.item_count === "number" ? `${d.item_count} questions` : "Questions"} · {ist(d.created_at)}</span>
                </button>
                <button className="mt-3 text-sm font-medium text-rose" onClick={() => {
                  if (confirm(`Delete dataset “${d.name}”? Past runs are kept by the API.`))
                    void (async () => { try { await del(`/evals/datasets/${d.id}`); await datasets.reload(); } catch (e) { setError(errMsg(e)); } })();
                }}>Delete</button>
              </Card>
            ))}
          </div>
          <div className="min-w-0 space-y-6">
            <section>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold">Questions — {active?.name}</h2>
                <Button className="ml-auto" disabled={running || !active} onClick={runEval}>{running ? "Starting…" : "Run evaluation"}</Button>
              </div>
              {items.error && <ErrorBox message={items.error} onRetry={items.reload} />}
              {items.loading && !items.data && <Skeleton rows={3} />}
              {items.data?.length === 0 && <p className="text-sm text-muted">No questions in this dataset yet. Add one below.</p>}
              {(items.data?.length ?? 0) > 0 && (
                <Table head={["Question", "Expected answer", ""]}>
                  {(items.data ?? []).map((it) => (
                    <tr key={it.id} className="hover:bg-canvas">
                      <td className="max-w-[320px] px-4 py-3 font-medium">{it.question}</td>
                      <td className="max-w-[320px] px-4 py-3 text-muted"><span className="line-clamp-2">{str(it.expected_answer, "—")}</span></td>
                      <td className="px-4 py-3 text-right">
                        <button className="text-sm font-medium text-rose" onClick={() => void (async () => {
                          try { await del(`/evals/datasets/${active!.id}/items/${it.id}`); await items.reload(); }
                          catch (e) { setError(errMsg(e)); }
                        })()}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              <AddItem datasetId={active?.id} onAdded={async () => { await items.reload(); await datasets.reload(); }} onError={setError} />
            </section>

            <section>
              <h2 className="mb-1 text-base font-semibold">Runs</h2>
              <p className="mb-3 text-sm text-muted">Tick two or more runs to compare their metrics side by side.</p>
              {runs.error && <ErrorBox message={runs.error} onRetry={runs.reload} />}
              {runs.loading && !runs.data && <Skeleton rows={3} />}
              {runs.data?.length === 0 && <p className="text-sm text-muted">No runs yet. Run an evaluation to produce the first metrics.</p>}
              {(runs.data?.length ?? 0) > 0 && (
                <Table head={["Compare", "Run", "Dataset", "Status", ...metricKeys.slice(0, 4).map(titleCase), "When"]}>
                  {(runs.data ?? []).map((r) => {
                    const m = new Map(metricEntries(r));
                    return (
                      <tr key={r.id} className="hover:bg-canvas">
                        <td className="px-4 py-3"><input type="checkbox" aria-label={`Compare run ${r.id}`} className="h-4 w-4 accent-[#2563EB]"
                          checked={compare.includes(r.id)}
                          onChange={(e) => setCompare((c) => (e.target.checked ? [...c, r.id] : c.filter((x) => x !== r.id)))} /></td>
                        <td className="mono max-w-[140px] truncate px-4 py-3 text-xs">{r.id}</td>
                        <td className="px-4 py-3">{str(r.dataset_name ?? (datasets.data ?? []).find((d) => d.id === r.dataset_id)?.name, "—")}</td>
                        <td className="px-4 py-3"><StatusPill status={r.status} /></td>
                        {metricKeys.slice(0, 4).map((k) => <td key={k} className="tnum px-4 py-3">{pct(m.get(k) ?? null)}</td>)}
                        <td className="px-4 py-3 text-muted">{ist(r.created_at)}</td>
                      </tr>
                    );
                  })}
                </Table>
              )}
              {compared.length >= 2 && (
                <Card className="mt-4 p-5">
                  <h3 className="text-base">Metric comparison</h3>
                  <div className="mt-4 space-y-4">
                    {metricKeys.map((k) => (
                      <div key={k}>
                        <p className="text-sm font-medium">{titleCase(k)}</p>
                        <div className="mt-1.5 space-y-1.5">
                          {compared.map((r, i) => {
                            const v = new Map(metricEntries(r)).get(k);
                            const width = v == null ? 0 : Math.min(100, v <= 1 ? v * 100 : v);
                            const colors = ["bg-cobalt", "bg-violet", "bg-emerald", "bg-amber", "bg-rose"];
                            return (
                              <div key={r.id} className="flex items-center gap-3 text-xs">
                                <span className="mono w-28 shrink-0 truncate text-muted">{r.id.slice(0, 12)}</span>
                                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-line">
                                  <motion.span className={`block h-full rounded-full ${colors[i % colors.length]}`}
                                    initial={{ width: 0 }} animate={{ width: `${width}%` }} transition={{ duration: 0.5 }} />
                                </span>
                                <span className="tnum w-14 shrink-0 text-right font-medium">{pct(v ?? null)}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-xs text-muted">Metrics are reported by the API exactly as computed; the browser only draws the bars.</p>
                </Card>
              )}
            </section>
          </div>
        </div>
      )}
      {showNew && <NewDataset onClose={() => setShowNew(false)} onSaved={async () => { setShowNew(false); await datasets.reload(); }} />}
    </div>
  );
}

function AddItem({ datasetId, onAdded, onError }: { datasetId?: string; onAdded: () => void; onError: (m: string) => void }) {
  const [question, setQuestion] = useState("");
  const [expected, setExpected] = useState("");
  const [busy, setBusy] = useState(false);
  if (!datasetId) return null;
  return (
    <Card className="mt-4 p-5">
      <h3 className="text-sm font-semibold">Add a golden question</h3>
      <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={async (e: FormEvent) => {
        e.preventDefault(); setBusy(true);
        try {
          await post(`/evals/datasets/${datasetId}/items`, { question: question.trim(), expected_answer: expected.trim() || undefined });
          setQuestion(""); setExpected(""); onAdded();
        } catch (err) { onError(errMsg(err)); } finally { setBusy(false); }
      }}>
        <Field label="Question"><Textarea required rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What is the notice period for resignation?" /></Field>
        <Field label="Expected answer"><Textarea rows={2} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="30 days, per HR policy §6.2" /></Field>
        <div className="sm:col-span-2"><Button type="submit" variant="ghost" disabled={busy}>{busy ? "Adding…" : "Add question"}</Button></div>
      </form>
    </Card>
  );
}

function NewDataset({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="New evaluation dataset" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e: FormEvent) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await post("/evals/datasets", { name: name.trim(), description: description.trim() || undefined }); onSaved(); }
        catch (err) { setError(errMsg(err)); setBusy(false); }
      }}>
        {error && <ErrorBox message={error} />}
        <Field label="Name"><Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Policy questions — regression set" /></Field>
        <Field label="Description"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this set guards against" /></Field>
        <p className="flex gap-2 text-xs text-muted"><Pill tone="violet">Tip</Pill>Include questions your vault cannot answer — a good run abstains on those instead of inventing.</p>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create dataset"}</Button></div>
      </form>
    </Modal>
  );
}
