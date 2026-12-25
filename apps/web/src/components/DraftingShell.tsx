"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, logout } from "@/lib/api";
import type { Me } from "@/lib/types";
import { DETENT, useMotionMode, type MotionMode } from "./motion";
import { Stamp } from "./ui";

const VernierLayer = dynamic(() => import("./motion").then((m) => m.VernierLayer), {
  ssr: false, loading: () => null,
});

export const MODES = [
  { href: "/app", label: "Overview", glyph: "◎", accent: "#0B1E3B" },
  { href: "/app/chat", label: "Ask with citations", glyph: "⌖", accent: "#5B21B6" },
  { href: "/app/knowledge", label: "Knowledge", glyph: "▦", accent: "#5B21B6" },
  { href: "/app/evals", label: "Evaluations", glyph: "◐", accent: "#D97706" },
  { href: "/app/traces", label: "Traces", glyph: "∿", accent: "#D97706" },
  { href: "/app/billing", label: "Billing", glyph: "₹", accent: "#0B1E3B" },
  { href: "/app/audit", label: "Audit log", glyph: "⛨", accent: "#E11D48" },
  { href: "/app/settings", label: "Settings", glyph: "⚙", accent: "#0B1E3B" },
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

/** Floating orbital dock: mode nodes on a spring-detent arc. */
function OrbitalDock({ pathname }: { pathname: string }) {
  const { mode } = useMotionMode();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));
  const activeIdx = Math.max(0, MODES.findIndex((m) => isActive(m.href)));
  const active = MODES[activeIdx]!;
  const R = 118;
  return (
    <nav aria-label="Workspace modes" className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2">
      <p className="micro mb-1 text-center text-faint" aria-live="polite">
        <span className="bg-paper/85 px-2 py-0.5">{String(activeIdx + 1).padStart(2, "0")} · {active.label}</span>
      </p>
      <div className="relative h-[86px] w-[330px] max-w-[94vw]">
        {/* orbit arc */}
        <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 330 86">
          <path d={`M ${165 - R} 84 A ${R} ${R} 0 0 1 ${165 + R} 84`} fill="none" stroke="#0B1E3B" strokeWidth="1.5" strokeDasharray="3 5" opacity="0.55" />
          <motion.g animate={{ rotate: mode === "reduced" ? 0 : (activeIdx - 3.5) * 4 }}
            transition={{ type: "spring", ...DETENT }} style={{ originX: "165px", originY: "84px" }}>
            <line x1="165" y1="84" x2="165" y2="30" stroke="#5B21B6" strokeWidth="1.5" />
            <circle cx="165" cy="26" r="4" fill="#B8FF2C" stroke="#0B1E3B" strokeWidth="1.5" />
          </motion.g>
        </svg>
        {MODES.map((m, i) => {
          const ang = Math.PI * (1 - i / (MODES.length - 1)); // 180°..0°
          const x = 165 + R * Math.cos(ang), y = 84 - R * Math.sin(ang) * 0.52;
          const on = isActive(m.href);
          return (
            <motion.div key={m.href} className="absolute"
              style={{ left: x, top: y }}
              initial={false}
              animate={{ x: "-50%", y: "-50%", scale: open || on ? 1 : 0.92, opacity: 1 }}
              transition={{ type: "spring", ...DETENT, delay: mode === "reduced" ? 0 : i * 0.02 }}>
              <Link href={m.href} aria-label={m.label} aria-current={on ? "page" : undefined} title={m.label}
                onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
                onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
                className={`relative flex h-11 w-11 items-center justify-center border-[1.5px] border-ink text-lg ${
                  on ? "bg-lime text-ink" : "bg-sheet/90 text-ink hover:bg-ultra hover:text-sheet"}`}>
                {on && <motion.span layoutId="orbit-ring" aria-hidden
                  className="absolute -inset-[7px] border-[1.5px] border-ultra"
                  transition={mode === "reduced" ? { duration: 0 } : { type: "spring", ...DETENT }} />}
                <span aria-hidden>{m.glyph}</span>
                <span className="micro absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-faint">
                  {open || on ? m.label.split(" ")[0] : String(i + 1).padStart(2, "0")}
                </span>
              </Link>
            </motion.div>
          );
        })}
        <span aria-hidden className="absolute bottom-0 left-1/2 flex h-7 w-7 -translate-x-1/2 translate-y-1/2 items-center justify-center border-[1.5px] border-ink bg-ink text-xs font-semibold text-lime">C</span>
      </div>
    </nav>
  );
}

/** Motion Intensity Dial: Full / Kinetic / Reduced with elastic needle. */
function MotionDial() {
  const { mode, setMode } = useMotionMode();
  const modes: MotionMode[] = ["full", "kinetic", "reduced"];
  const idx = modes.indexOf(mode);
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Motion intensity">
      <svg aria-hidden width="34" height="20" viewBox="0 0 34 20">
        <path d="M2 18 A15 15 0 0 1 32 18" fill="none" stroke="#0B1E3B" strokeWidth="1.5" />
        {[0, 1, 2].map((i) => {
          const a = Math.PI * (1 - i / 2);
          return <line key={i} x1={17 + 12 * Math.cos(a)} y1={18 - 12 * Math.sin(a)}
            x2={17 + 15 * Math.cos(a)} y2={18 - 15 * Math.sin(a)} stroke="#0B1E3B" strokeWidth="1.5" />;
        })}
        <motion.line x1="17" y1="18" x2="17" y2="6" stroke="#5B21B6" strokeWidth="2"
          animate={{ rotate: (idx - 1) * 62 }} transition={{ type: "spring", stiffness: 260, damping: 16 }}
          style={{ originX: "17px", originY: "18px" }} />
        <circle cx="17" cy="18" r="2.4" fill="#B8FF2C" stroke="#0B1E3B" />
      </svg>
      <div className="flex border-[1.5px] border-ink bg-sheet/90">
        {modes.map((m) => (
          <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m}
            className={`micro relative px-2 py-1.5 ${mode === m ? "text-ink" : "text-faint hover:text-ink"}`}>
            {mode === m && <motion.span layoutId="dial-detent" className="absolute inset-0 bg-lime"
              transition={mode === "reduced" ? { duration: 0 } : { type: "spring", ...DETENT }} />}
            <span className="relative">{m}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function DraftingShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { mode } = useMotionMode();
  const clock = useIstClock();
  const [me, setMe] = useState<Me | null>(null);
  const [authState, setAuthState] = useState<"checking" | "in" | "out">("checking");
  const [hud, setHud] = useState(false);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Me>("/auth/me").then((m) => { setMe(m); setAuthState("in"); }).catch(() => setAuthState("out"));
  }, []);
  useEffect(() => { if (authState === "out") router.replace(`/login?next=${encodeURIComponent(pathname)}`); }, [authState, pathname, router]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setHud((v) => !v); }
      if (e.key === "Escape") setHud(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { if (hud) { setQ(""); setTimeout(() => inputRef.current?.focus(), 30); } }, [hud]);

  const results = useMemo(() => MODES.filter((n) => n.label.toLowerCase().includes(q.toLowerCase())), [q]);

  if (authState !== "in") return (
    <div className="draft flex min-h-screen items-center justify-center px-4">
      <p className="micro text-faint">{authState === "checking" ? "Registering sheet…" : "Redirecting to sign in…"}</p>
    </div>
  );

  return (
    <div className="draft relative min-h-screen">
      <VernierLayer />
      <div aria-hidden className="vernier-x top-0" /><div aria-hidden className="vernier-x bottom-0 rotate-180" />
      <div aria-hidden className="vernier-y left-0" /><div aria-hidden className="vernier-y right-0 rotate-180" />

      {/* Corner vernier cluster — brand plate + telemetry, not a topbar */}
      <div className="relative z-20 flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-8">
        <Link href="/" className="sheet sheet-pin flex items-center gap-3 px-4 py-2.5">
          <span className="flex h-9 w-9 items-center justify-center bg-ink font-semibold text-lime">C</span>
          <span className="leading-none">
            <span className="display block text-lg uppercase">CiteVault AI</span>
            <span className="micro text-faint">Evidence drafting table</span>
          </span>
          <Stamp tone="brass">Sandbox</Stamp>
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <p className="mono hidden bg-paper/85 px-2 py-1 text-xs text-faint md:block">
            IST {clock || "--:--:--"} · ₹ INR · {me?.email ?? "operator —"}{me?.role ? ` · ${me.role}` : ""}
          </p>
          <MotionDial />
          <button onClick={() => setHud(true)}
            className="mono flex items-center gap-2 border-[1.5px] border-ink bg-sheet/90 px-3 py-1.5 text-sm text-faint hover:bg-lime hover:text-ink">
            <span aria-hidden>⌖</span><span className="hidden sm:inline">Reticle</span>
            <kbd className="border border-ink bg-paper px-1.5 text-xs text-ink">⌘K</kbd>
          </button>
          <button onClick={async () => { await logout(); router.replace("/login"); }}
            className="micro border-[1.5px] border-ink bg-sheet/90 px-3 py-2 hover:bg-stamp hover:text-sheet">Sign out</button>
        </div>
      </div>

      <main className="relative z-10 mx-auto max-w-[1500px] px-5 pb-44 pt-6 sm:px-8">{children}</main>
      <footer className="micro relative z-10 px-5 pb-40 text-faint sm:px-8">
        Sandbox workspace — figures from your API data only · IST (Asia/Kolkata) · ₹ · citations verified server-side
      </footer>

      <OrbitalDock pathname={pathname} />

      {/* Command HUD: avionics reticle, not a search bar */}
      <AnimatePresence>
        {hud && (
          <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/55 px-4 pt-[12vh]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setHud(false)}>
            <motion.div role="dialog" aria-modal="true" aria-label="Command reticle" onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: mode === "reduced" ? 1 : 1.06 }}
              animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
              transition={{ type: "spring", ...DETENT }}
              className="sheet relative w-full max-w-lg">
              <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="46" fill="none" stroke="#5B21B6" strokeWidth="0.4" strokeDasharray="2 3" opacity="0.6" />
                <line x1="50" y1="0" x2="50" y2="14" stroke="#5B21B6" strokeWidth="0.6" />
                <line x1="50" y1="86" x2="50" y2="100" stroke="#5B21B6" strokeWidth="0.6" />
                <line x1="0" y1="50" x2="14" y2="50" stroke="#5B21B6" strokeWidth="0.6" />
                <line x1="86" y1="50" x2="100" y2="50" stroke="#5B21B6" strokeWidth="0.6" />
              </svg>
              <p className="micro flex justify-between border-b-[1.5px] border-ink px-4 py-2 text-ultra">
                <span>⌖ Command reticle</span><span className="text-faint">ESC to close</span>
              </p>
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Acquire a mode…"
                className="w-full border-b-[1.5px] border-ink bg-sheet/90 px-4 py-3.5 text-sm" aria-label="Search modes"
                onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { setHud(false); router.push(results[0].href); } }} />
              <ul className="relative max-h-72 overflow-y-auto">
                {results.map((n, i) => (
                  <li key={n.href}><button onClick={() => { setHud(false); router.push(n.href); }}
                    className="flex w-full items-center gap-3 border-b border-rule px-4 py-2.5 text-left text-sm hover:bg-lime/40">
                    <span aria-hidden className="flex h-7 w-7 items-center justify-center border-[1.5px] border-ink" style={{ color: n.accent }}>{n.glyph}</span>
                    {n.label}
                    <span className="mono ml-auto text-xs text-faint">{String(i + 1).padStart(2, "0")} · {n.href}</span></button></li>
                ))}
                {results.length === 0 && <li className="px-4 py-4 text-sm text-faint">No mode acquired for “{q}”.</li>}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
