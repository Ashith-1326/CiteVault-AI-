"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";

export type MotionMode = "full" | "balanced" | "reduced";
/** Mechanical detent: stiff spring, near-critical damping. Used app-wide. */
export const DETENT = { stiffness: 520, damping: 38 } as const;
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

/** Fixed circuit-trace overlay: orthogonal SVG traces with square vias.
 *  Static geometry; only opacity responds to motion mode. No blobs. */
export function CircuitBackdrop() {
  const { mode } = useMotionMode();
  const traces = [
    "M0 120 H320 V260 H640", "M0 480 H220 V360 H560 V520 H980",
    "M1440 90 H1120 V240 H860", "M1440 620 H1180 V470 H900 V640",
    "M180 900 V700 H460 V820 H820", "M1260 900 V740 H1020",
  ];
  const vias: Array<[number, number]> = [[320,120],[640,260],[220,480],[560,360],[1120,90],[860,240],[1180,620],[460,700],[1260,740],[980,520]];
  return (
    <svg aria-hidden className="pointer-events-none fixed inset-0 h-full w-full" viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice" style={{ opacity: mode === "reduced" ? 0.35 : 0.6 }}>
      {traces.map((d, i) => (
        <path key={d} d={d} fill="none" stroke={i % 3 === 0 ? "#FF4D29" : "#141413"}
          strokeOpacity={i % 3 === 0 ? 0.16 : 0.07} strokeWidth="1" />
      ))}
      {vias.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x - 3} y={y - 3} width="6" height="6" fill="none" stroke="#141413" strokeOpacity="0.18" />
      ))}
    </svg>
  );
}

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const { mode } = useMotionMode();
  if (mode === "reduced") return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial={{ opacity: 0, y: mode === "balanced" ? 6 : 14 }}
      whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }}
      transition={{ type: "spring", ...DETENT, delay }}>
      {children}
    </motion.div>
  );
}

/** Detent hover for primary CTAs: small, stiff, mechanical (full motion only). */
export function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const { mode } = useMotionMode();
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), DETENT);
  const y = useSpring(useMotionValue(0), DETENT);
  if (mode !== "full") return <div className={className}>{children}</div>;
  const onMove = (e: MouseEvent) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    x.set((e.clientX - r.left - r.width / 2) * 0.08);
    y.set((e.clientY - r.top - r.height / 2) * 0.12);
  };
  return (
    <motion.div ref={ref} className={className} style={{ x, y }} onMouseMove={onMove}
      onMouseLeave={() => { x.set(0); y.set(0); }}>{children}</motion.div>
  );
}
