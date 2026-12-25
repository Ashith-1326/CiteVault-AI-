"use client";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { titleCase } from "@/lib/format";

/* Editorial primitives: square corners, 1px carbon rules, mono micro-labels,
   hard offset shadows. `spot` = circuit-trace corner ticks on hover. */
export const btn = "inline-flex items-center justify-center gap-2 border border-ink px-4 py-2 text-sm font-medium transition-transform disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} hard-sm bg-signal text-surface hover:-translate-y-px active:translate-y-0`;
export const btnGhost = `${btn} bg-surface text-ink hover:bg-canvas hover:text-signal`;
export const btnDanger = `${btn} border-crimson bg-surface text-crimson hover:bg-crimson/5`;
export const inputCls = "w-full border border-ink/60 bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/70";
export const labelCls = "micro mb-1 block text-muted";

export function Card({ children, className = "", spot = false }: { children: ReactNode; className?: string; spot?: boolean }) {
  return <div className={`border border-ink bg-surface ${spot ? "cv-trace" : ""} ${className}`}>{children}</div>;
}
export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 border-b border-ink pb-4">
      <p className="micro text-signal">CiteVault / Control plane</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="display text-3xl uppercase sm:text-4xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}</div>
        {action}
      </div>
    </div>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className={labelCls}>{label}</span>{children}</label>;
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${inputCls} ${p.className ?? ""}`} />;
export const Button = ({ variant = "primary", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) =>
  <button {...p} className={`${variant === "primary" ? btnPrimary : variant === "danger" ? btnDanger : btnGhost} ${p.className ?? ""}`} />;

const TONES: Record<string, string> = {
  verdigris: "bg-verdigris/10 text-verdigris border-verdigris/50",
  signal: "bg-signal/10 text-signal border-signal/60",
  ink: "bg-ink text-surface border-ink",
  ochre: "bg-ochre/10 text-ochre border-ochre/50",
  crimson: "bg-crimson/10 text-crimson border-crimson/50",
  stone: "bg-canvas text-muted border-ink/40",
};
export function Pill({ tone = "stone", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`micro inline-flex items-center gap-1 border px-2 py-0.5 ${TONES[tone]}`}>{children}</span>;
}
export function statusTone(s?: string | null): keyof typeof TONES {
  const v = (s ?? "").toLowerCase();
  if (["ready", "completed", "complete", "succeeded", "success", "active", "paid", "indexed", "verified", "done"].includes(v)) return "verdigris";
  if (["running", "processing", "indexing", "pending", "queued", "trialing", "invited"].includes(v)) return "ochre";
  if (["failed", "error", "abstained", "cancelled", "canceled", "overdue", "rejected"].includes(v)) return "crimson";
  return "stone";
}
export const StatusPill = ({ status }: { status?: string | null }) => <Pill tone={statusTone(status)}>{titleCase(status)}</Pill>;

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border border-crimson bg-crimson/5 px-4 py-3 text-sm text-crimson">
      <span><span className="micro mr-2">Breach</span>{message}</span>
      {onRetry && <button onClick={onRetry} className="font-medium underline underline-offset-2">Retry</button>}
    </div>
  );
}
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-ink/60 bg-surface px-6 py-12 text-center">
      <p className="micro text-signal">Ledger empty</p>
      <p className="display mt-2 text-xl uppercase">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Loading" className="space-y-px border border-ink/40">{Array.from({ length: rows }).map((_, i) =>
    <div key={i} className="cv-skeleton h-14 border-b border-ink/20 last:border-b-0" />)}</div>;
}
export function Kpi({ label, value, hint, tone = "signal" }: { label: string; value: string; hint?: string; tone?: string }) {
  const bar: Record<string, string> = { signal: "bg-signal", ink: "bg-ink", verdigris: "bg-verdigris", ochre: "bg-ochre", crimson: "bg-crimson" };
  return (
    <Card spot className="border-0 p-5">
      <div className="flex items-center justify-between">
        <p className="micro text-muted">{label}</p>
        <span aria-hidden className={`h-2 w-2 ${bar[tone] ?? bar.signal}`} />
      </div>
      <p className="tnum display mt-2 text-3xl">{value}</p>
      {hint && <p className="mono mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto border border-ink bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-ink bg-canvas">{head.map((h) =>
          <th key={h} className="micro px-4 py-2.5 text-muted">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line [&_td]:tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="hard max-h-[90vh] w-full max-w-lg overflow-y-auto border border-ink bg-surface p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between border-b border-ink pb-3">
          <h2 className="display text-lg uppercase">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="border border-ink px-2 py-0.5 text-muted hover:bg-ink hover:text-surface">✕</button></div>
        {children}
      </div>
    </div>
  );
}
