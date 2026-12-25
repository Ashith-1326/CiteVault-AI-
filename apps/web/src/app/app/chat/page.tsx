"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, errMsg, post, streamQuery } from "@/lib/api";
import { inrCost, ms, pct } from "@/lib/format";
import { asList, type Citation, type Collection, type QueryResult } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { useMotionMode } from "@/components/motion";
import { Button, Card, ErrorBox, PageHead, Pill, Textarea } from "@/components/ui";

const STAGES = ["searching", "reranking", "verifying"] as const;
type Stage = (typeof STAGES)[number] | "done" | null;
interface Turn { id: number; question: string; streamed: string; stage: Stage; stageDetail?: string; result: QueryResult | null; error: string | null }

function normalise(raw: unknown): QueryResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    answer: typeof r.answer === "string" ? r.answer : "",
    citations: asList<Citation>(r.citations),
    abstained: r.abstained === true,
    missing: (r.missing as QueryResult["missing"]) ?? null,
    confidence: typeof r.confidence === "number" ? r.confidence : null,
    trace_id: typeof r.trace_id === "string" ? r.trace_id : undefined,
    latency_ms: typeof r.latency_ms === "number" ? r.latency_ms : undefined,
    cost_inr: typeof r.cost_inr === "number" ? r.cost_inr : undefined,
    cached: r.cached === true,
  };
}

/** Render answer text, turning [n] markers into clickable citation chips. */
function AnswerText({ text, citations, onCite }: { text: string; citations: Citation[]; onCite: (c: Citation) => void }) {
  const parts: ReactNode[] = [];
  const re = /\[(\d+)\]/g; let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const n = Number(m[1]);
    const cite = citations.find((c) => c.n === n);
    parts.push(cite
      ? <button key={k++} onClick={() => onCite(cite)} aria-label={`Citation ${n}: ${cite.document_title}`}
          className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-cobalt/10 px-1 align-text-top text-xs font-semibold text-cobalt hover:bg-cobalt hover:text-white">{n}</button>
      : <span key={k++} className="text-muted">[{n}]</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{parts}</p>;
}

function HighlightedQuote({ quote }: { quote: string }) {
  // The drawer passage is the exact retrieved chunk text; the quoted span is
  // highlighted verbatim inside it when the API returns a wider passage.
  return <p className="whitespace-pre-wrap rounded-xl bg-canvas p-4 text-sm leading-relaxed"><mark>{quote}</mark></p>;
}

export default function ChatPage() {
  const { mode } = useMotionMode();
  const collections = useLoad(async () => asList<Collection>(await api("/collections"), "collections"));
  const [selected, setSelected] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<Citation | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: mode === "reduced" ? "auto" : "smooth", block: "end" }); }, [turns, mode]);

  const patchTurn = (id: number, patch: Partial<Turn>) =>
    setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  async function ask(e: FormEvent) {
    e.preventDefault();
    const q = question.trim(); if (!q || busy) return;
    setQuestion(""); setBusy(true);
    const id = Date.now();
    setTurns((ts) => [...ts, { id, question: q, streamed: "", stage: "searching", result: null, error: null }]);
    const body = { question: q, ...(selected.length ? { collection_ids: selected } : {}) };
    const ctrl = new AbortController(); abortRef.current = ctrl;
    try {
      const final = await streamQuery(body, {
        onStage: (stage, detail) => {
          const s = stage.toLowerCase();
          const known = STAGES.find((x) => s.includes(x));
          if (known) patchTurn(id, { stage: known, stageDetail: detail });
        },
        onToken: (token) => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, streamed: t.streamed + token } : t))),
      }, ctrl.signal);
      if (final) patchTurn(id, { result: normalise(final), stage: "done" });
      else { // stream ended without a final frame: fall back to the sync endpoint
        const res = await post<unknown>("/query", body);
        patchTurn(id, { result: normalise(res), stage: "done" });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") patchTurn(id, { stage: null, error: "Stopped. No answer was recorded for this question." });
      else {
        try { // streaming unavailable (older API): one sync attempt, honestly labelled
          const res = await post<unknown>("/query", body);
          patchTurn(id, { result: normalise(res), stage: "done" });
        } catch { patchTurn(id, { stage: null, error: errMsg(err) }); }
      }
    } finally { setBusy(false); abortRef.current = null; }
  }

  return (
    <div>
      <PageHead title="Ask with citations"
        sub="Answers come only from passages in the collections you can access. Click a numbered citation to see the exact quote." />
      <div className="grid gap-4 xl:grid-cols-[280px_1fr]">
        <Card className="h-fit p-5">
          <h2 className="text-sm font-semibold">Search within</h2>
          <p className="mt-1 text-xs text-muted">Leave all unchecked to search every collection you can access.</p>
          {collections.error && <div className="mt-3"><ErrorBox message={collections.error} onRetry={collections.reload} /></div>}
          {collections.loading && <div className="cv-skeleton mt-3 h-20 rounded-xl" aria-busy="true" />}
          <ul className="mt-3 space-y-1">
            {(collections.data ?? []).map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-canvas">
                  <input type="checkbox" className="h-4 w-4 accent-[#2563EB]" checked={selected.includes(c.id)}
                    onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {typeof c.document_count === "number" && <span className="tnum text-xs text-muted">{c.document_count} docs</span>}
                </label>
              </li>
            ))}
          </ul>
          {collections.data?.length === 0 && <p className="mt-3 text-sm text-muted">No collections yet — add documents under Knowledge first.</p>}
          <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
            If evidence is missing, CiteVault abstains and lists what it could not find, rather than guessing.
          </p>
        </Card>

        <div className="min-w-0">
          <div className="space-y-4">
            {turns.length === 0 && (
              <Card className="p-8 text-center">
                <p className="font-semibold">Ask your first cited question</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                  For example: “What does the refund policy say about orders above ₹10,000?” — the answer will cite the exact clause.
                </p>
              </Card>
            )}
            {turns.map((t) => (
              <div key={t.id} className="space-y-3">
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-cobalt px-4 py-2.5 text-sm text-white">{t.question}</p>
                </div>
                <Card className="p-5">
                  {t.stage && t.stage !== "done" && (
                    <div className="mb-3 flex flex-wrap items-center gap-2" aria-live="polite">
                      {STAGES.map((s, i) => {
                        const activeIdx = STAGES.indexOf(t.stage as (typeof STAGES)[number]);
                        const state = i < activeIdx ? "done" : i === activeIdx ? "active" : "todo";
                        return (
                          <motion.span key={s} layout
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${
                              state === "active" ? "border-cobalt/40 bg-cobalt/10 text-cobalt"
                              : state === "done" ? "border-emerald/30 bg-emerald/10 text-emerald"
                              : "border-line bg-canvas text-muted"}`}>
                            {state === "done" ? "✓" : state === "active"
                              ? <motion.span aria-hidden animate={mode === "reduced" ? undefined : { rotate: 360 }} transition={{ repeat: Infinity, duration: 0.9, ease: "linear" }} className="inline-block">◌</motion.span>
                              : "○"}
                            {s === "searching" ? "Searching" : s === "reranking" ? "Reranking" : "Verifying"}
                          </motion.span>
                        );
                      })}
                      {t.stageDetail && <span className="text-xs text-muted">{t.stageDetail}</span>}
                    </div>
                  )}
                  {t.error && <ErrorBox message={t.error} />}
                  {!t.result && !t.error && (
                    t.streamed
                      ? <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{t.streamed}<span className="ml-0.5 animate-pulse text-cobalt">▍</span></p>
                      : <div className="space-y-2" aria-busy="true"><div className="cv-skeleton h-4 w-3/4 rounded" /><div className="cv-skeleton h-4 w-1/2 rounded" /></div>
                  )}
                  {t.result && (t.result.abstained ? (
                    <div className="rounded-xl border border-rose/30 bg-rose/5 p-4" role="status">
                      <div className="flex items-center gap-2"><Pill tone="rose">Abstained — insufficient evidence</Pill></div>
                      {t.result.answer && <p className="mt-3 text-[15px] leading-relaxed">{t.result.answer}</p>}
                      {t.result.missing && (
                        <div className="mt-3">
                          <p className="text-sm font-semibold text-rose">Missing evidence</p>
                          {Array.isArray(t.result.missing)
                            ? <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{t.result.missing.map((m, i) => <li key={i}>{m}</li>)}</ul>
                            : <p className="mt-1 text-sm">{t.result.missing}</p>}
                        </div>
                      )}
                      <p className="mt-3 text-xs text-muted">No answer was generated from outside your vault. Add a document covering the gap, then ask again.</p>
                    </div>
                  ) : (
                    <>
                      <AnswerText text={t.result.answer || t.streamed} citations={t.result.citations} onCite={setDrawer} />
                      {t.result.citations.length > 0 && (
                        <ul className="mt-4 space-y-1.5 border-t border-line pt-3">
                          {t.result.citations.map((c) => (
                            <li key={`${c.n}-${c.chunk_id}`}>
                              <button onClick={() => setDrawer(c)} className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-canvas">
                                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-cobalt/10 px-1 text-xs font-semibold text-cobalt">{c.n}</span>
                                <span className="min-w-0 flex-1 truncate font-medium">{c.document_title}</span>
                                <span className="shrink-0 text-xs text-muted">
                                  {c.page != null ? `p. ${c.page}` : ""}{c.page != null && c.section ? " · " : ""}{c.section ?? ""}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  ))}
                  {t.result && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3 text-xs text-muted">
                      {t.result.confidence != null && <Pill tone={t.result.confidence >= 0.7 ? "emerald" : t.result.confidence >= 0.45 ? "amber" : "rose"}>Confidence {pct(t.result.confidence)}</Pill>}
                      {t.result.latency_ms != null && <Pill>{ms(t.result.latency_ms)}</Pill>}
                      {t.result.cost_inr != null && <Pill tone="violet">{inrCost(t.result.cost_inr)}</Pill>}
                      {t.result.cached && <Pill tone="amber">Cached answer</Pill>}
                      {t.result.trace_id && <span className="mono self-center">trace {t.result.trace_id}</span>}
                    </div>
                  )}
                </Card>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={ask} className="frost sticky bottom-4 mt-4 rounded-2xl border border-line p-3 shadow-sm">
            <div className="flex items-end gap-2">
              <Textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question your documents can answer…"
                aria-label="Your question"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement)?.requestSubmit(); } }} />
              {busy
                ? <Button type="button" variant="danger" onClick={() => abortRef.current?.abort()}>Stop</Button>
                : <Button type="submit" disabled={!question.trim()}>Ask</Button>}
            </div>
            <p className="mt-2 px-1 text-xs text-muted">Enter to ask · Shift+Enter for a new line · answers cite retrieved passages only</p>
          </form>
        </div>
      </div>

      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-50 bg-ink/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setDrawer(null)}>
            <motion.aside role="dialog" aria-modal="true" aria-label={`Citation ${drawer.n} source passage`}
              onClick={(e) => e.stopPropagation()}
              initial={{ x: mode === "reduced" ? 0 : 420 }} animate={{ x: 0 }} exit={{ x: mode === "reduced" ? 0 : 420 }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col overflow-y-auto bg-card p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Pill tone="cobalt">Citation [{drawer.n}]</Pill>
                  <h2 className="mt-2 text-lg leading-snug">{drawer.document_title}</h2>
                  <p className="mt-1 text-sm text-muted">
                    {drawer.page != null ? `Page ${drawer.page}` : "Page not recorded"}
                    {drawer.section ? ` · ${drawer.section}` : ""}
                  </p>
                </div>
                <button onClick={() => setDrawer(null)} aria-label="Close citation" className="rounded-lg px-2 py-1 text-muted hover:text-ink">✕</button>
              </div>
              <h3 className="mt-6 text-xs font-semibold uppercase tracking-wide text-muted">Exact quoted passage</h3>
              <div className="mt-2"><HighlightedQuote quote={drawer.quote} /></div>
              <dl className="mono mt-6 space-y-2 text-xs text-muted">
                <div className="flex justify-between gap-4"><dt>Chunk</dt><dd className="truncate text-ink">{drawer.chunk_id}</dd></div>
                <div className="flex justify-between gap-4"><dt>Document</dt><dd className="truncate text-ink">{drawer.document_id}</dd></div>
                {drawer.score != null && <div className="flex justify-between gap-4"><dt>Retrieval score</dt><dd className="text-ink">{drawer.score.toFixed(3)}</dd></div>}
              </dl>
              <p className="mt-6 text-xs leading-relaxed text-muted">
                The highlighted text is the verbatim quote returned by the API for this citation.
                If it does not support the claim, treat the answer as unverified and check the trace.
              </p>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
