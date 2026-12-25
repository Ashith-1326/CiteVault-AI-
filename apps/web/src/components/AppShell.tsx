"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, logout } from "@/lib/api";
import type { Me } from "@/lib/types";
import { CircuitBackdrop, DETENT, useMotionMode, type MotionMode } from "./motion";
import { Pill } from "./ui";

export const NAV = [
  { href: "/app", label: "Overview", accent: "#FF4D29" },
  { href: "/app/chat", label: "Ask with citations", accent: "#FF4D29" },
  { href: "/app/knowledge", label: "Knowledge", accent: "#0F766E" },
  { href: "/app/evals", label: "Evaluations", accent: "#0F766E" },
  { href: "/app/traces", label: "Traces", accent: "#B45309" },
  { href: "/app/billing", label: "Billing", accent: "#141413" },
  { href: "/app/audit", label: "Audit log", accent: "#BE123C" },
  { href: "/app/settings", label: "Settings", accent: "#141413" },
];

function useIstClock() {
  const [now, setNow] = useState("");
  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour12: false,
      hour: "2-digit", minute: "2-digit", second: "2-digit", day: "2-digit", month: "short" });
    const tick = () => setNow(fmt.format(new Date()));
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, []);
  return now;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { mode, setMode } = useMotionMode();
  const clock = useIstClock();
  const [me, setMe] = useState<Me | null>(null);
  const [authState, setAuthState] = useState<"checking" | "in" | "out">("checking");
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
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
  const active = NAV.find((n) => isActive(n.href)) ?? NAV[0]!;
  const ticker = [
    `IST ${clock || "--:--:--"}`, `SECTION ${active.label.toUpperCase()}`, "SANDBOX WORKSPACE",
    `MOTION ${mode.toUpperCase()}`, "CURRENCY ₹ INR", "CITATIONS VERIFIED SERVER-SIDE",
    "ABSTAIN WHEN EVIDENCE MISSING", me?.email ? `OPERATOR ${me.email}` : "OPERATOR —",
  ];

  if (authState !== "in") return (
    <div className="paper flex min-h-screen items-center justify-center px-4">
      <p className="micro text-muted">{authState === "checking" ? "Checking session…" : "Redirecting to sign in…"}</p>
    </div>
  );

  return (
    <div className="paper relative min-h-screen">
      <CircuitBackdrop />
      {/* Telemetry ticker rail */}
      <div className="relative z-20 overflow-hidden border-b border-ink bg-ink text-surface" aria-hidden>
        <div className="cv-ticker flex w-max whitespace-nowrap py-1">
          {[0, 1].map((half) => (
            <span key={half} className="flex">
              {ticker.map((t) => (
                <span key={`${half}-${t}`} className="micro px-5">
                  <span className="mr-5 inline-block h-1.5 w-1.5 bg-signal align-middle" />{t}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* Full-bleed command strip */}
      <header className="rail sticky top-0 z-30 border-b border-ink">
        <div className="flex items-stretch">
          <Link href="/" className="flex items-center gap-3 border-r border-ink px-4 py-2.5">
            <span className="flex h-8 w-8 items-center justify-center bg-ink font-semibold text-surface">C</span>
            <span className="leading-none">
              <span className="display block text-base uppercase">CiteVault AI</span>
              <span className="micro text-muted">Answers you can verify</span>
            </span>
          </Link>
          <div className="hidden items-center gap-2 border-r border-line px-4 md:flex">
            <span aria-hidden className="h-2 w-2" style={{ background: active.accent }} />
            <span className="micro">{active.label}</span>
            <Pill tone="ochre">Sandbox</Pill>
          </div>
          <button onClick={() => setPalette(true)}
            className="mono ml-auto flex items-center gap-3 border-l border-ink px-4 text-sm text-muted hover:bg-canvas hover:text-ink">
            <span className="hidden sm:inline">Jump to…</span><kbd className="border border-ink bg-canvas px-1.5 text-xs text-ink">⌘K</kbd>
          </button>
          <div className="hidden items-center border-l border-line px-3 lg:flex" role="group" aria-label="Motion mode">
            {(["full", "balanced", "reduced"] as MotionMode[]).map((m) => (
              <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m}
                className={`micro relative px-2 py-1.5 ${mode === m ? "text-surface" : "text-muted hover:text-ink"}`}>
                {mode === m && <motion.span layoutId="motion-detent" className="absolute inset-0 bg-ink"
                  transition={mode === "reduced" ? { duration: 0 } : { type: "spring", ...DETENT }} />}
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
          <button onClick={async () => { await logout(); router.replace("/login"); }}
            className="micro border-l border-ink px-4 hover:bg-crimson hover:text-surface">Sign out</button>
        </div>
        {/* Mobile ledger nav */}
        <nav className="flex overflow-x-auto border-t border-line lg:hidden" aria-label="Workspace">
          {NAV.map((n, i) => (
            <Link key={n.href} href={n.href}
              className={`micro whitespace-nowrap border-r border-line px-3 py-2 ${isActive(n.href) ? "bg-ink text-surface" : "text-muted"}`}>
              {String(i + 1).padStart(2, "0")} {n.label}
            </Link>
          ))}
        </nav>
      </header>

      {/* Split-canvas workspace: collapsible index rail + ledger main */}
      <div className="relative z-10 mx-auto flex max-w-[1500px]">
        <aside className={`sticky top-[57px] hidden h-[calc(100vh-57px)] shrink-0 flex-col border-r border-ink bg-surface lg:flex ${collapsed ? "w-14" : "w-60"}`}
          aria-label="Workspace index">
          <button onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed}
            className="micro flex items-center justify-between border-b border-line px-3 py-2 text-muted hover:text-ink">
            {!collapsed && <span>Index</span>}<span aria-hidden>{collapsed ? "»" : "«"}</span>
          </button>
          <nav className="flex-1 overflow-y-auto" aria-label="Workspace">
            {NAV.map((n, i) => (
              <Link key={n.href} href={n.href} title={collapsed ? n.label : undefined}
                className={`relative flex items-center gap-3 border-b border-line px-3 py-2.5 text-sm ${isActive(n.href) ? "font-semibold text-ink" : "text-muted hover:bg-canvas hover:text-ink"}`}>
                {isActive(n.href) && <motion.span layoutId="nav-detent" className="absolute inset-y-0 left-0 w-1"
                  style={{ background: n.accent }}
                  transition={mode === "reduced" ? { duration: 0 } : { type: "spring", ...DETENT }} />}
                <span className="mono text-xs" style={{ color: isActive(n.href) ? n.accent : undefined }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                {!collapsed && <span className="truncate">{n.label}</span>}
              </Link>
            ))}
          </nav>
          {!collapsed && (
            <div className="border-t border-ink px-3 py-3 text-sm">
              <p className="micro text-muted">Operator</p>
              <p className="mt-1 truncate font-medium">{me?.name || me?.email}</p>
              <p className="mono truncate text-xs text-muted">{me?.email}{me?.role ? ` · ${me.role}` : ""}</p>
              <p className="mono mt-2 text-xs text-muted">IST {clock}</p>
            </div>
          )}
        </aside>

        <div className="min-w-0 flex-1">
          <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
          <footer className="micro border-t border-line px-4 py-4 text-muted sm:px-6 lg:px-8">
            Sandbox workspace — figures from your API data only · IST (Asia/Kolkata) · ₹
          </footer>
        </div>
      </div>

      <AnimatePresence>
        {palette && (
          <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/50 px-4 pt-[14vh]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPalette(false)}>
            <motion.div role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: mode === "reduced" ? 0 : -8 }}
              animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ type: "spring", ...DETENT }}
              className="hard w-full max-w-lg border border-ink bg-surface">
              <p className="micro border-b border-line px-4 py-2 text-signal">Command / Go to section</p>
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Go to a section…"
                className="w-full border-b border-ink bg-surface px-4 py-3.5 text-sm" aria-label="Search sections"
                onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { setPalette(false); router.push(results[0].href); } }} />
              <ul className="max-h-72 overflow-y-auto">
                {results.map((n) => (
                  <li key={n.href}><button onClick={() => { setPalette(false); router.push(n.href); }}
                    className="flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left text-sm hover:bg-canvas">
                    <span aria-hidden className="h-2 w-2 shrink-0" style={{ background: n.accent }} />{n.label}
                    <span className="mono ml-auto text-xs text-muted">{n.href}</span></button></li>
                ))}
                {results.length === 0 && <li className="px-4 py-4 text-sm text-muted">No section matches “{q}”.</li>}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
