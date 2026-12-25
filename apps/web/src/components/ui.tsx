"use client";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { motion } from "framer-motion";
import { titleCase } from "@/lib/format";
import { DETENT, useMotionMode } from "./motion";

/* Drafting-table primitives: frosted sheets, stamped seals, dimension lines.
   Square corners, 1.5px Prussian borders, no SaaS templates. */
export const btn = "inline-flex items-center justify-center gap-2 border-[1.5px] border-ink px-4 py-2 text-sm font-medium transition-transform disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-ultra text-sheet hover:-translate-y-px active:translate-y-0`;
export const btnGhost = `${btn} bg-sheet/85 text-ink hover:bg-lime`;
export const btnDanger = `${btn} border-stamp bg-sheet/85 text-stamp hover:bg-stamp/5`;
export const inputCls = "w-full border-[1.5px] border-ink/60 bg-sheet/90 px-3 py-2 text-sm text-ink placeholder:text-faint/70";
export const labelCls = "micro mb-1 block text-faint";

export function Sheet({ children, className = "", pin = false }: { children: ReactNode; className?: string; pin?: boolean }) {
  return <div className={`sheet reg ${pin ? "sheet-pin" : ""} ${className}`}>{children}</div>;
}
export function PlateHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6">
      <div className="flex items-center gap-3">
        <p className="micro text-ultra">CiteVault / Drafting table</p>
        <span aria-hidden className="dimline flex-1" />
        <span aria-hidden className="micro text-faint">Sheet 01</span>
      </div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="display text-4xl uppercase sm:text-5xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-faint">{sub}</p>}</div>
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
  verified: "bg-lime text-ink border-ink",
  ultra: "bg-ultra/10 text-ultra border-ultra/60",
  ink: "bg-ink text-sheet border-ink",
  brass: "bg-brass/10 text-brass border-brass/60",
  stamp: "bg-stamp/10 text-stamp border-stamp/60",
  stone: "bg-paper text-faint border-ink/40",
};
export function Stamp({ tone = "stone", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`micro stampin inline-flex -rotate-2 items-center gap-1 border-[1.5px] px-2 py-0.5 ${TONES[tone]}`}>{children}</span>;
}
export function statusTone(s?: string | null): keyof typeof TONES {
  const v = (s ?? "").toLowerCase();
  if (["ready", "completed", "complete", "succeeded", "success", "active", "paid", "indexed", "verified", "done"].includes(v)) return "verified";
  if (["running", "processing", "indexing", "pending", "queued", "trialing", "invited"].includes(v)) return "brass";
  if (["failed", "error", "abstained", "cancelled", "canceled", "overdue", "rejected"].includes(v)) return "stamp";
  return "stone";
}
export const StatusStamp = ({ status }: { status?: string | null }) => <Stamp tone={statusTone(status)}>{titleCase(status)}</Stamp>;

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-[1.5px] border-stamp bg-stamp/5 px-4 py-3 text-sm text-stamp">
      <span><span className="micro mr-2">Breach</span>{message}</span>
      {onRetry && <button onClick={onRetry} className="font-medium underline underline-offset-2">Retry</button>}
    </div>
  );
}
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="sheet px-6 py-12 text-center">
      <p className="micro text-ultra">Blank sheet</p>
      <p className="display mt-2 text-2xl uppercase">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-faint">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Loading" className="space-y-px border-[1.5px] border-ink/40">{Array.from({ length: rows }).map((_, i) =>
    <div key={i} className="scan h-14 border-b border-ink/20 last:border-b-0" />)}</div>;
}
export function Gauge({ label, value, hint, tone = "ultra" }: { label: string; value: string; hint?: string; tone?: string }) {
  const bar: Record<string, string> = { ultra: "bg-ultra", ink: "bg-ink", verified: "bg-lime", brass: "bg-brass", stamp: "bg-stamp" };
  return (
    <div className="reg bg-sheet/85 p-5">
      <div className="flex items-center justify-between">
        <p className="micro text-faint">{label}</p>
        <span aria-hidden className={`h-2.5 w-2.5 border border-ink ${bar[tone] ?? bar.ultra}`} />
      </div>
      <p className="tnum display mt-2 text-4xl">{value}</p>
      <span aria-hidden className="dimline mt-3 block" />
      {hint && <p className="mono mt-2 text-xs text-faint">{hint}</p>}
    </div>
  );
}
export function Ledger({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="sheet overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b-[1.5px] border-ink bg-paper">{head.map((h) =>
          <th key={h} className="micro px-4 py-2.5 text-faint">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-rule [&_td]:tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}
/** Reticle focus sheet (centred reticle dialog). */
export function FocusSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { mode } = useMotionMode();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <motion.div onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: mode === "reduced" ? 1 : 1.05, rotate: mode === "reduced" ? 0 : -0.8 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ type: "spring", ...DETENT }}
        className="sheet sheet-pin max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
        <div className="mb-4 flex items-center justify-between border-b-[1.5px] border-ink pb-3">
          <h2 className="display text-xl uppercase">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="border-[1.5px] border-ink px-2 py-0.5 text-faint hover:bg-stamp hover:text-sheet">✕</button></div>
        {children}
      </motion.div>
    </div>
  );
}
