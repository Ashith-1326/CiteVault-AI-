"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";

export type MotionMode = "full" | "balanced" | "reduced";
const Ctx = createContext<{ mode: MotionMode; setMode: (m: MotionMode) => void }>({ mode: "full", setMode: () => {} });
export const useMotionMode = () => useContext(Ctx);

export function MotionEngineProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<MotionMode>("full");
  useEffect(() => {
    const saved = localStorage.getItem("citevault-motion");
    if (saved === "full" || saved === "balanced" || saved === "reduced") setModeState(saved);
    else if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setModeState("reduced");
  }, []);
  useEffect(() => { document.documentElement.dataset.motion = mode; }, [mode]);
  const setMode = useCallback((m: MotionMode) => { setModeState(m); try { localStorage.setItem("citevault-motion", m); } catch { /* private mode */ } }, []);
  return <Ctx.Provider value={{ mode, setMode }}>{children}</Ctx.Provider>;
}

export function Aurora() {
  const { mode } = useMotionMode();
  if (mode === "reduced") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      <div className="cv-aurora absolute -top-40 left-[8%] h-96 w-96 rounded-full bg-cobalt/10 blur-3xl" />
      <div className="cv-aurora absolute top-1/3 -right-32 h-80 w-80 rounded-full bg-violet/10 blur-3xl" style={{ animationDelay: "-6s" }} />
      <div className="cv-aurora absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-emerald/10 blur-3xl" style={{ animationDelay: "-12s" }} />
    </div>
  );
}

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const { mode } = useMotionMode();
  if (mode === "reduced") return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial={{ opacity: 0, y: mode === "balanced" ? 8 : 18 }}
      whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: mode === "balanced" ? 0.3 : 0.55, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** Magnetic hover for primary CTAs (full motion only). */
export function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const { mode } = useMotionMode();
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 180, damping: 16 });
  const y = useSpring(useMotionValue(0), { stiffness: 180, damping: 16 });
  if (mode !== "full") return <div className={className}>{children}</div>;
  const onMove = (e: MouseEvent) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    x.set((e.clientX - r.left - r.width / 2) * 0.18);
    y.set((e.clientY - r.top - r.height / 2) * 0.28);
  };
  return (
    <motion.div ref={ref} className={className} style={{ x, y }} onMouseMove={onMove}
      onMouseLeave={() => { x.set(0); y.set(0); }}>{children}</motion.div>
  );
}

/** Cursor spotlight border tracking via CSS vars, rAF-throttled. */
export function spotlightProps() {
  let raf = 0;
  return {
    onMouseMove: (e: MouseEvent<HTMLElement>) => {
      const el = e.currentTarget, { clientX, clientY } = e;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${clientX - r.left}px`);
        el.style.setProperty("--my", `${clientY - r.top}px`);
      });
    },
  };
}
