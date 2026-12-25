"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, logout } from "@/lib/api";
import type { Me } from "@/lib/types";
import { Aurora, useMotionMode, type MotionMode } from "./motion";
import { Pill } from "./ui";

export const NAV = [
  { href: "/app", label: "Overview", icon: "◈" },
  { href: "/app/chat", label: "Ask with citations", icon: "❝" },
  { href: "/app/knowledge", label: "Knowledge", icon: "▦" },
  { href: "/app/evals", label: "Evaluations", icon: "✓" },
  { href: "/app/traces", label: "Traces", icon: "⌁" },
  { href: "/app/billing", label: "Billing", icon: "₹" },
  { href: "/app/audit", label: "Audit log", icon: "⛓" },
  { href: "/app/settings", label: "Settings", icon: "⚙" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { mode, setMode } = useMotionMode();
  const [me, setMe] = useState<Me | null>(null);
  const [authState, setAuthState] = useState<"checking" | "in" | "out">("checking");
  const [palette, setPalette] = useState(false);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Me>("/auth/me").then((m) => { setMe(m); setAuthState("in"); })
      .catch(() => setAuthState("out"));
  }, []);
  useEffect(() => { if (authState === "out") router.replace(`/login?next=${encodeURIComponent(pathname)}`); }, [authState, pathname, router]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); }
      if (e.key === "Escape") setPalette(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (palette) { setQ(""); setTimeout(() => inputRef.current?.focus(), 30); } }, [palette]);

  const results = useMemo(() => NAV.filter((n) => n.label.toLowerCase().includes(q.toLowerCase())), [q]);
  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));

  if (authState !== "in") return (
    <div className="mesh flex min-h-screen items-center justify-center px-4">
      <p className="text-sm text-muted">{authState === "checking" ? "Checking your session…" : "Redirecting to sign in…"}</p>
    </div>
  );

  return (
    <div className="mesh relative min-h-screen">
      <Aurora />
      <div className="relative mx-auto flex max-w-[1440px]">
        <aside className="frost sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line px-4 py-5 lg:flex">
          <Link href="/" className="flex items-center gap-2 px-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cobalt font-semibold text-white">C</span>
            <span><span className="block font-semibold leading-tight">CiteVault AI</span>
            <span className="block text-xs text-muted">Answers you can verify</span></span>
          </Link>
          <button onClick={() => setPalette(true)} className="mt-6 flex items-center justify-between rounded-lg border border-line bg-card px-3 py-2 text-sm text-muted hover:border-cobalt/50">
            <span>Jump to…</span><kbd className="mono rounded border border-line bg-canvas px-1.5 text-xs">⌘K</kbd>
          </button>
          <nav className="mt-5 space-y-1" aria-label="Workspace">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive(n.href) ? "font-medium text-cobalt" : "text-muted hover:text-ink"}`}>
                {isActive(n.href) && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-cobalt/10"
                  transition={mode === "reduced" ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }} />}
                <span aria-hidden className="relative w-4 text-center">{n.icon}</span><span className="relative">{n.label}</span>
              </Link>
            ))}
          </nav>
          <div className="mt-auto space-y-3 border-t border-line pt-4">
            <div>
              <p className="mb-1 px-2 text-xs font-medium text-muted">Motion</p>
              <div className="flex rounded-lg border border-line bg-card p-0.5" role="group" aria-label="Motion mode">
                {(["full", "balanced", "reduced"] as MotionMode[]).map((m) => (
                  <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m}
                    className={`relative flex-1 rounded-md px-1 py-1 text-xs capitalize ${mode === m ? "font-medium text-cobalt" : "text-muted"}`}>
                    {mode === m && <motion.span layoutId="motion-pill" className="absolute inset-0 rounded-md bg-cobalt/10" transition={{ duration: mode === "reduced" ? 0 : 0.2 }} />}
                    <span className="relative">{m}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="px-2 text-sm">
              <p className="truncate font-medium">{me?.name || me?.email}</p>
              <p className="truncate text-xs text-muted">{me?.email}{me?.role ? ` · ${me.role}` : ""}</p>
            </div>
            <button onClick={async () => { await logout(); router.replace("/login"); }}
              className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm hover:border-rose/40 hover:text-rose">Sign out</button>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="frost sticky top-0 z-30 flex items-center gap-3 border-b border-line px-4 py-3 lg:hidden">
            <Link href="/app" className="font-semibold">CiteVault AI</Link>
            <Pill tone="amber">Sandbox</Pill>
            <button onClick={() => setPalette(true)} className="ml-auto rounded-lg border border-line bg-card px-3 py-1.5 text-sm text-muted">⌘K</button>
          </header>
          <nav className="flex gap-1 overflow-x-auto px-4 pt-3 lg:hidden" aria-label="Workspace">
            {NAV.map((n) => <Link key={n.href} href={n.href}
              className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${isActive(n.href) ? "border-cobalt/40 bg-cobalt/10 font-medium text-cobalt" : "border-line bg-card text-muted"}`}>{n.label}</Link>)}
          </nav>
          <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
          <footer className="px-4 pb-8 text-xs text-muted sm:px-6 lg:px-8">
            Sandbox workspace — figures come from your API data only. Times in IST (Asia/Kolkata); amounts in ₹.
          </footer>
        </div>
      </div>

      <AnimatePresence>
        {palette && (
          <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 px-4 pt-[14vh]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPalette(false)}>
            <motion.div role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: mode === "reduced" ? 0 : -10, scale: mode === "reduced" ? 1 : 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}
              className="w-full max-w-lg overflow-hidden rounded-2xl bg-card shadow-2xl">
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Go to a section…"
                className="w-full border-b border-line px-4 py-3.5 text-sm" aria-label="Search sections"
                onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { setPalette(false); router.push(results[0].href); } }} />
              <ul className="max-h-72 overflow-y-auto p-2">
                {results.map((n) => (
                  <li key={n.href}><button onClick={() => { setPalette(false); router.push(n.href); }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-canvas">
                    <span aria-hidden className="w-4 text-center text-cobalt">{n.icon}</span>{n.label}
                    <span className="mono ml-auto text-xs text-muted">{n.href}</span></button></li>
                ))}
                {results.length === 0 && <li className="px-3 py-4 text-sm text-muted">No section matches “{q}”.</li>}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
