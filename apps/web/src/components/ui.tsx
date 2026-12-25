"use client";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { spotlightProps } from "./motion";
import { titleCase } from "@/lib/format";

export const btn = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-cobalt text-white hover:bg-[#1d4ed8] shadow-sm`;
export const btnGhost = `${btn} border border-line bg-card text-ink hover:border-cobalt/50 hover:text-cobalt`;
export const btnDanger = `${btn} border border-rose/40 bg-card text-rose hover:bg-rose/5`;
export const inputCls = "w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink placeholder:text-muted/70";
export const labelCls = "mb-1 block text-xs font-medium text-muted";

export function Card({ children, className = "", spot = false }: { children: ReactNode; className?: string; spot?: boolean }) {
  return <div {...(spot ? spotlightProps() : {})} className={`rounded-2xl border border-line bg-card shadow-[0_1px_2px_rgba(15,23,42,.04)] ${spot ? "cv-spotlight" : ""} ${className}`}>{children}</div>;
}
export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl tracking-tight">{title}</h1>{sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}</div>
      {action}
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
  emerald: "bg-emerald/10 text-emerald border-emerald/25", cobalt: "bg-cobalt/10 text-cobalt border-cobalt/25",
  violet: "bg-violet/10 text-violet border-violet/25", amber: "bg-amber/10 text-amber border-amber/30",
  rose: "bg-rose/10 text-rose border-rose/25", slate: "bg-slate-100 text-muted border-line",
};
export function Pill({ tone = "slate", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
export function statusTone(s?: string | null): keyof typeof TONES {
  const v = (s ?? "").toLowerCase();
  if (["ready", "completed", "complete", "succeeded", "success", "active", "paid", "indexed", "verified", "done"].includes(v)) return "emerald";
  if (["running", "processing", "indexing", "pending", "queued", "trialing", "invited"].includes(v)) return "amber";
  if (["failed", "error", "abstained", "cancelled", "canceled", "overdue", "rejected"].includes(v)) return "rose";
  return "slate";
}
export const StatusPill = ({ status }: { status?: string | null }) => <Pill tone={statusTone(status)}>{titleCase(status)}</Pill>;

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose/30 bg-rose/5 px-4 py-3 text-sm text-rose">
      <span>{message}</span>
      {onRetry && <button onClick={onRetry} className="font-medium underline underline-offset-2">Retry</button>}
    </div>
  );
}
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-12 text-center">
      <p className="font-semibold">{title}</p><p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Loading" className="space-y-3">{Array.from({ length: rows }).map((_, i) =>
    <div key={i} className="cv-skeleton h-14 rounded-xl" />)}</div>;
}
export function Kpi({ label, value, hint, tone = "cobalt" }: { label: string; value: string; hint?: string; tone?: string }) {
  const bar: Record<string, string> = { cobalt: "bg-cobalt", violet: "bg-violet", emerald: "bg-emerald", amber: "bg-amber", rose: "bg-rose" };
  return (
    <Card spot className="p-5">
      <div className={`mb-3 h-1 w-8 rounded-full ${bar[tone] ?? bar.cobalt}`} />
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="tnum mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-line bg-canvas">{head.map((h) =>
          <th key={h} className="px-4 py-3 text-xs font-medium text-muted">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-card p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg px-2 py-1 text-muted hover:text-ink">✕</button></div>
        {children}
      </div>
    </div>
  );
}
