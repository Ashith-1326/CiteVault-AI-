"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { LayoutGroup, MotionConfig, motion, useMotionValue, useSpring } from "framer-motion";

export type MotionMode = "full" | "kinetic" | "reduced";
/** Elastic detent: stiff spring, near-critical damping. Used app-wide. */
export const DETENT = { stiffness: 520, damping: 38 } as const;
const Ctx = createContext<{ mode: MotionMode; setMode: (m: MotionMode) => void }>({ mode: "full", setMode: () => {} });
export const useMotionMode = () => useContext(Ctx);

export function MotionEngineProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<MotionMode>("full");
  useEffect(() => {
    const saved = localStorage.getItem("citevault-motion-v2") ?? localStorage.getItem("citevault-motion");
    if (saved === "full" || saved === "kinetic" || saved === "reduced") setModeState(saved);
    else if (saved === "balanced") setModeState("kinetic");
    else if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setModeState("reduced");
  }, []);
  useEffect(() => { document.documentElement.dataset.motion = mode; }, [mode]);
  const setMode = useCallback((m: MotionMode) => {
    setModeState(m);
    try { localStorage.setItem("citevault-motion-v2", m); } catch { /* private mode */ }
  }, []);
  return (
    <Ctx.Provider value={{ mode, setMode }}>
      <MotionConfig reducedMotion="user">
        <LayoutGroup>{children}</LayoutGroup>
      </MotionConfig>
    </Ctx.Provider>
  );
}

/** Vernier particle & refraction layer: fixed Canvas2D. Pointer velocity
 *  stretches chartreuse/ultraviolet streaks; near a registration node,
 *  magnetic guide-lines pull toward it. Pauses off-screen / hidden tab.
 *  Reduced mode renders nothing (static paper grid remains). */
export function VernierLayer() {
  const { mode } = useMotionMode();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (mode === "reduced") return;
    const canvas = ref.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0, h = 0, raf = 0, running = true, visible = true;
    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize(); window.addEventListener("resize", resize);
    const N = mode === "kinetic" ? 42 : 80;
    const pts = Array.from({ length: N }, (_, i) => ({
      x: (i * 173) % 1600, y: (i * 271) % 1000, vx: 0, vy: 0, s: 1 + (i % 3),
    }));
    let px = -999, py = -999, pvx = 0, pvy = 0, last = performance.now();
    const onMove = (e: PointerEvent) => {
      pvx = e.clientX - px; pvy = e.clientY - py; px = e.clientX; py = e.clientY;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; });
    io.observe(canvas);
    const onVis = () => { running = !document.hidden; if (running) raf = requestAnimationFrame(frame); };
    document.addEventListener("visibilitychange", onVis);
    function frame(now: number) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      const dt = Math.min(32, now - last); last = now;
      ctx!.clearRect(0, 0, w, h);
      const speed = Math.hypot(pvx, pvy);
      // magnetic guide-lines to nearest registration nodes (112px grid)
      if (px > 0 && speed > 1) {
        const gx = Math.round((px - 14) / 112) * 112 + 14;
        const gy = Math.round((py - 14) / 112) * 112 + 14;
        ctx!.strokeStyle = "rgba(91,33,182,.35)"; ctx!.lineWidth = 1;
        ctx!.beginPath(); ctx!.moveTo(px, py); ctx!.lineTo(gx, py); ctx!.moveTo(px, py); ctx!.lineTo(px, gy); ctx!.stroke();
        ctx!.strokeStyle = "rgba(11,30,59,.6)";
        ctx!.strokeRect(gx - 5, gy - 5, 10, 10);
      }
      for (const p of pts) {
        const dx = px - p.x, dy = py - p.y, d2 = dx * dx + dy * dy;
        if (d2 < 32400) { p.vx += (pvx * 0.012 + dx * 0.0006) * (dt / 16); p.vy += (pvy * 0.012 + dy * 0.0006) * (dt / 16); }
        p.vx *= 0.94; p.vy *= 0.94; p.x += p.vx; p.y += p.vy;
        if (p.x < -20) p.x = w + 20; if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20; if (p.y > h + 20) p.y = -20;
        const stretch = Math.min(26, Math.hypot(p.vx, p.vy) * 3.2);
        const ang = Math.atan2(p.vy, p.vx);
        ctx!.strokeStyle = p.s === 3 ? "rgba(91,33,182,.5)" : "rgba(11,30,59,.34)";
        ctx!.lineWidth = 1.2;
        ctx!.beginPath();
        ctx!.moveTo(p.x, p.y);
        ctx!.lineTo(p.x - Math.cos(ang) * stretch, p.y - Math.sin(ang) * stretch);
        ctx!.stroke();
        ctx!.fillStyle = p.s === 2 ? "#b8ff2c" : "rgba(11,30,59,.55)";
        ctx!.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      }
      pvx *= 0.82; pvy *= 0.82;
    }
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [mode]);
  if (mode === "reduced") return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[1]" />;
}

/** Staggered stamp-in reveal (scale/rotate settle, GPU transform only). */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const { mode } = useMotionMode();
  if (mode === "reduced") return <div className={className}>{children}</div>;
  return (
    <motion.div className={className}
      initial={{ opacity: 0, scale: mode === "kinetic" ? 0.99 : 1.04, rotate: mode === "kinetic" ? 0 : -0.6, y: mode === "kinetic" ? 4 : 10 }}
      whileInView={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ type: "spring", ...DETENT, delay }}>
      {children}
    </motion.div>
  );
}

/** Magnetic detent hover for primary CTAs (full motion only). */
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
