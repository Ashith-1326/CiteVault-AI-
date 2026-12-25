"use client";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import { api, errMsg, post, streamQuery } from "@/lib/api";
import { inrCost, ms, pct } from "@/lib/format";
import { asList, type Citation, type Collection, type QueryResult } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { DETENT, useMotionMode } from "@/components/motion";
import SpatialCanvas, { type CanvasApi } from "@/components/SpatialCanvas";
import { Button, ErrorBox, PlateHead, Stamp, Textarea } from "@/components/ui";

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

/** Answer text with [n] markers as stamp chips; clicking flies the
 *  drafting table to that source sheet. */
function AnswerText({ text, citations, onCite }: { text: string; citations: Citation[]; onCite: (c: Citation, i: number) => void }) {
  const parts: ReactNode[] = [];
  const re = /\[(\d+)\]/g; let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const n = Number(m[1]);
    const idx = citations.findIndex((c) => c.n === n);
    const cite = idx >= 0 ? citations[idx] : undefined;
    parts.push(cite
      ? <button key={k++} onClick={() => onCite(cite, idx)} aria-label={`Citation ${n}: ${cite.document_title}. Zoom to source sheet`}
          className="mx-0.5 inline-flex h-5 min-w-5 -rotate-2 items-center justify-center border-[1.5px] border-ink bg-lime px-1 align-text-top text-xs font-bold text-ink hover:bg-ultra hover:text-sheet">{n}</button>
      : <span key={k++} className="text-faint">[{n}]</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{parts}</p>;
}

const citePos = (i: number) => ({ x: 740 + (i % 2) * 450, y: 64 + Math.floor(i / 2) * 312, w: 410, h: 288 });

export default function ChatPage() {
  const { mode } = useMotionMode();
  const collections = useLoad(async () => asList<Collection>(await api("/collections"), "collections"));
  const [selected, setSelected] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const canvasApi = useRef<CanvasApi | null>(null);
  const latest = turns[turns.length - 1] ?? null;
  const citations = latest?.result && !latest.result.abstained ? latest.result.citations : [];
  const worldH = Math.max(760, 64 + Math.ceil(Math.max(1, citations.length) / 2) * 312 + 40);

  const patchTurn = (id: number, patch: Partial<Turn>) =>
    setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const flyToCite = (c: Citation, i: number) => {
    const p = citePos(i);
    setFocused(`${c.n}-${c.chunk_id}`);
    canvasApi.current?.focus(p.x + p.w / 2, p.y + p.h / 2, 1.12);
  };

  async function ask(e: FormEvent) {
    e.preventDefault();
    const q = question.trim(); if (!q || busy) return;
    setQuestion(""); setBusy(true); setFocused(null);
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
      else {
        const res = await post<unknown>("/query", body);
        patchTurn(id, { result: normalise(res), stage: "done" });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") patchTurn(id, { stage: null, error: "Stopped. No answer was recorded for this question." });
      else {
        try {
          const res = await post<unknown>("/query", body);
          patchTurn(id, { result: normalise(res), stage: "done" });
        } catch { patchTurn(id, { stage: null, error: errMsg(err) }); }
      }
    } finally { setBusy(false); abortRef.current = null; }
  }

  return (
    <div>
      <PlateHead title="Ask with citations"
        sub="The answer sheet is tethered to its source sheets on the drafting table. Click a numbered stamp and the table flies to the exact passage." />

      {/* Perforated index tabs: collection scope */}
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Search within collections">
        <span className="micro text-faint">Search within</span>
        {collections.loading && <span className="scan h-8 w-40" aria-busy="true" />}
        {(collections.data ?? []).map((c) => {
          const on = selected.includes(c.id);
          return (
            <label key={c.id} className={`flex cursor-pointer items-center gap-2 border-[1.5px] border-ink px-3 py-1.5 text-sm ${on ? "bg-lime" : "bg-sheet/85 hover:bg-paper"}`}>
              <input type="checkbox" className="h-4 w-4 accent-[#5B21B6]" checked={on}
                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} />
              <span className="max-w-[180px] truncate">{c.name}</span>
              {typeof c.document_count === "number" && <span className="tnum text-xs text-faint">{c.document_count} docs</span>}
            </label>
          );
        })}
        {collections.data?.length === 0 && <span className="text-sm text-faint">No collections yet — add documents under Knowledge first.</span>}
        <span className="text-xs text-faint">None ticked = every collection you can access. Missing evidence → abstention stamp, never a guess.</span>
      </div>
      {collections.error && <div className="mb-4"><ErrorBox message={collections.error} onRetry={collections.reload} /></div>}

      <SpatialCanvas worldW={1680} worldH={worldH} label="Living evidence canvas"
        className="h-[64vh] min-h-[480px]" onReady={(a) => { canvasApi.current = a; }}>
        {/* Bezier tethers: answer claim → source coordinates */}
        <svg aria-hidden className="absolute inset-0" width="1680" height={worldH}>
          {citations.map((c, i) => {
            const p = citePos(i);
            const d = `M 648 210 C 700 210, ${p.x - 90} ${p.y + 72}, ${p.x} ${p.y + 72}`;
            const hot = focused === `${c.n}-${c.chunk_id}`;
            return (
              <g key={`${c.n}-${c.chunk_id}`}>
                <motion.path d={d} fill="none" stroke={hot ? "#E11D48" : "#5B21B6"}
                  strokeWidth={hot ? 3 : 1.8} strokeDasharray="7 5"
                  initial={{ pathLength: mode === "reduced" ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ type: "spring", ...DETENT, delay: mode === "reduced" ? 0 : i * 0.09 }} />
                <circle cx="648" cy="210" r="5" fill="#B8FF2C" stroke="#0B1E3B" strokeWidth="1.5" />
                <rect x={p.x - 6} y={p.y + 66} width="12" height="12" fill="#B8FF2C" stroke="#0B1E3B" strokeWidth="1.5" />
                <text x={p.x - 26} y={p.y + 58} fontSize="15" fontFamily="monospace" fill="#5B21B6">[{c.n}]</text>
              </g>
            );
          })}
        </svg>

        {/* Answer sheet */}
        <article className="sheet sheet-pin absolute p-6" style={{ left: 48, top: 64, width: 600, minHeight: 420 }} data-nopan>
          <p className="micro flex justify-between text-ultra"><span>Answer sheet</span><span className="text-faint">A-01</span></p>
          {!latest && (
            <div className="mt-10 text-center">
              <p className="display text-2xl uppercase">Pin your first question</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-faint">
                For example: “What does the refund policy say about orders above ₹10,000?” — source sheets will be pinned beside the answer, tethered claim by claim.
              </p>
            </div>
          )}
          {latest && (
            <>
              <p className="mt-3 border-l-[3px] border-ultra bg-paper px-3 py-2 text-sm font-medium">{latest.question}</p>
              {latest.stage && latest.stage !== "done" && (
                <div className="mt-4 flex flex-wrap items-center gap-2" aria-live="polite">
                  {STAGES.map((s, i) => {
                    const activeIdx = STAGES.indexOf(latest.stage as (typeof STAGES)[number]);
                    const state = i < activeIdx ? "done" : i === activeIdx ? "active" : "todo";
                    return (
                      <span key={s} className={`micro border-[1.5px] px-2 py-1 ${
                        state === "active" ? "border-ultra bg-ultra/10 text-ultra"
                        : state === "done" ? "border-ink bg-lime text-ink"
                        : "border-rule bg-paper text-faint"}`}>
                        {state === "done" ? "✓ " : state === "active" ? "◌ " : "○ "}
                        {s === "searching" ? "Searching" : s === "reranking" ? "Reranking" : "Verifying"}
                      </span>
                    );
                  })}
                  {latest.stageDetail && <span className="text-xs text-faint">{latest.stageDetail}</span>}
                </div>
              )}
              <div className="mt-4">
                {latest.error && <ErrorBox message={latest.error} />}
                {!latest.result && !latest.error && (
                  latest.streamed
                    ? <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{latest.streamed}<span className="ml-0.5 animate-pulse text-ultra">▍</span></p>
                    : <div className="space-y-2" aria-busy="true"><div className="scan h-4 w-3/4" /><div className="scan h-4 w-1/2" /></div>
                )}
                {latest.result && (latest.result.abstained ? (
                  <div role="status">
                    <Stamp tone="stamp">Abstained — insufficient evidence</Stamp>
                    {latest.result.answer && <p className="mt-3 text-[15px] leading-relaxed">{latest.result.answer}</p>}
                    {latest.result.missing && (
                      <div className="mt-3 border-[1.5px] border-stamp/50 bg-stamp/5 p-3">
                        <p className="text-sm font-semibold text-stamp">Missing evidence</p>
                        {Array.isArray(latest.result.missing)
                          ? <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{latest.result.missing.map((m, i) => <li key={i}>{m}</li>)}</ul>
                          : <p className="mt-1 text-sm">{latest.result.missing}</p>}
                      </div>
                    )}
                    <p className="mt-3 text-xs text-faint">No answer was generated from outside your vault. Add a document covering the gap, then ask again.</p>
                  </div>
                ) : (
                  <AnswerText text={latest.result.answer || latest.streamed} citations={citations} onCite={flyToCite} />
                ))}
              </div>
              {latest.result && (
                <div className="mt-5 flex flex-wrap gap-2 border-t-[1.5px] border-ink pt-3">
                  {latest.result.confidence != null && <Stamp tone={latest.result.confidence >= 0.7 ? "verified" : latest.result.confidence >= 0.45 ? "brass" : "stamp"}>Confidence {pct(latest.result.confidence)}</Stamp>}
                  {latest.result.latency_ms != null && <Stamp>{ms(latest.result.latency_ms)}</Stamp>}
                  {latest.result.cost_inr != null && <Stamp tone="ink">{inrCost(latest.result.cost_inr)}</Stamp>}
                  {latest.result.cached && <Stamp tone="brass">Cached answer</Stamp>}
                  {latest.result.trace_id && <span className="mono self-center text-xs text-faint">trace {latest.result.trace_id}</span>}
                </div>
              )}
            </>
          )}
        </article>

        {/* Pinned source sheets */}
        {citations.map((c, i) => {
          const p = citePos(i);
          const hot = focused === `${c.n}-${c.chunk_id}`;
          return (
            <motion.article key={`${c.n}-${c.chunk_id}`} data-nopan
              initial={{ opacity: 0, scale: mode === "reduced" ? 1 : 1.08, rotate: mode === "reduced" ? 0 : -1.6 }}
              animate={{ opacity: 1, scale: 1, rotate: hot ? 0 : (i % 2 ? 0.5 : -0.5) }}
              transition={{ type: "spring", ...DETENT, delay: mode === "reduced" ? 0 : i * 0.09 }}
              className={`sheet absolute overflow-hidden p-5 ${hot ? "outline outline-[3px] outline-stamp" : ""}`}
              style={{ left: p.x, top: p.y, width: p.w, height: p.h }}>
              <p className="micro flex justify-between text-ultra">
                <span>Source [{c.n}]</span>
                <span className="text-faint">{c.page != null ? `p. ${c.page}` : "page —"}{c.section ? ` · ${c.section}` : ""}</span>
              </p>
              <h2 className="mt-2 truncate text-lg leading-snug" title={c.document_title}>{c.document_title}</h2>
              <p className="mt-3 line-clamp-6 whitespace-pre-wrap bg-paper p-3 text-sm leading-relaxed"><mark>{c.quote}</mark></p>
              <dl className="mono mt-3 space-y-1 text-[11px] text-faint">
                <div className="flex justify-between gap-3"><dt>Chunk</dt><dd className="truncate text-ink">{c.chunk_id}</dd></div>
                {c.score != null && <div className="flex justify-between gap-3"><dt>Retrieval score</dt><dd className="text-ink">{c.score.toFixed(3)}</dd></div>}
              </dl>
            </motion.article>
          );
        })}
        {latest?.result && !latest.result.abstained && citations.length === 0 && (
          <p className="micro absolute text-faint" style={{ left: 760, top: 120 }}>No source sheets returned for this answer</p>
        )}
      </SpatialCanvas>

      <form onSubmit={ask} className="sheet sticky bottom-40 z-20 mt-4 p-3">
        <div className="flex items-end gap-2">
          <Textarea rows={2} value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question your documents can answer…"
            aria-label="Your question"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement)?.requestSubmit(); } }} />
          {busy
            ? <Button type="button" variant="danger" onClick={() => abortRef.current?.abort()}>Stop</Button>
            : <Button type="submit" disabled={!question.trim()}>Ask</Button>}
        </div>
        <p className="mt-2 px-1 text-xs text-faint">Enter to ask · Shift+Enter for a new line · answers cite retrieved passages only</p>
      </form>

      {/* Accessible ledger fallback: full text + quotes without the canvas */}
      {turns.length > 0 && (
        <section aria-label="Answer ledger (text version)" className="mt-8">
          <div className="flex items-center gap-3">
            <h2 className="display text-xl uppercase">Answer ledger</h2>
            <span aria-hidden className="dimline flex-1" />
            <span className="micro text-faint">Text version</span>
          </div>
          <ol className="mt-3 space-y-3">
            {turns.map((t) => (
              <li key={t.id} className="sheet p-5">
                <p className="font-medium">{t.question}</p>
                {t.error && <p className="mt-2 text-sm text-stamp">{t.error}</p>}
                {t.result?.abstained && <p className="mt-2"><Stamp tone="stamp">Abstained</Stamp></p>}
                {t.result && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{t.result.answer}</p>}
                {(t.result?.citations ?? []).map((c, i) => (
                  <details key={`${c.n}-${c.chunk_id}`} className="mt-2 border-t border-rule pt-2">
                    <summary className="cursor-pointer text-sm">
                      <span className="mr-2 inline-flex h-5 min-w-5 -rotate-2 items-center justify-center border-[1.5px] border-ink bg-lime px-1 text-xs font-bold">{c.n}</span>
                      {c.document_title}{c.page != null ? ` · p. ${c.page}` : ""}{c.section ? ` · ${c.section}` : ""}
                      <button type="button" className="ml-3 font-medium text-ultra underline underline-offset-2"
                        onClick={(e) => { e.preventDefault(); flyToCite(c, i); window.scrollTo({ top: 0, behavior: mode === "reduced" ? "auto" : "smooth" }); }}>
                        Zoom on table
                      </button>
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap bg-paper p-3 text-sm leading-relaxed"><mark>{c.quote}</mark></p>
                    <p className="mono mt-1 text-[11px] text-faint">chunk {c.chunk_id} · document {c.document_id}{c.score != null ? ` · score ${c.score.toFixed(3)}` : ""}</p>
                  </details>
                ))}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
