"use client";
import { useEffect, useRef } from "react";
import { useMotionMode } from "../motion";

/** Canvas2D circuit-trace citation board: document vias on a grid, orthogonal
 *  traces to answer pads, vermilion citation beams travelling the traces.
 *  Pointer proximity energises nearby traces. No floating blobs. */
export default function GraphCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { mode } = useMotionMode();
  useEffect(() => {
    const canvas = ref.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    let raf = 0, w = 0, h = 0, t = 0;
    const mouse = { x: -9999, y: -9999 };
    const INK = "#141413", SIGNAL = "#FF4D29", VERDIGRIS = "#0F766E", OCHRE = "#B45309";
    const PAD_COLORS = [SIGNAL, VERDIGRIS, OCHRE, INK];
    const labels = ["policy.pdf", "runbook §4", "invoice 118", "spec p.12", "SOP-7", "contract cl.9"];
    interface Pad { x: number; y: number; c: string; label?: string; n: number }
    let pads: Pad[] = [];
    const snap = (v: number) => Math.round(v / 28) * 28;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(16, Math.min(34, Math.floor(w / 34)));
      pads = Array.from({ length: count }, (_, i) => ({
        x: snap((0.05 + 0.9 * ((i * 0.618) % 1)) * w),
        y: snap((0.1 + 0.8 * ((i * 0.3819 + 0.13) % 1)) * h),
        c: PAD_COLORS[i % 4]!,
        label: i % 6 === 0 ? labels[(i / 6) | 0] : undefined,
        n: (i / 6 | 0) + 1,
      }));
    };
    /** Orthogonal route between two pads (horizontal, then vertical). */
    const route = (a: Pad, b: Pad) => {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    };
    const draw = () => {
      t += mode === "balanced" ? 0.0035 : 0.007;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < pads.length; i++) for (let j = i + 1; j < pads.length; j++) {
        const a = pads[i]!, b = pads[j]!;
        const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (d > 340) continue;
        const near = Math.hypot(mouse.x - (a.x + b.x) / 2, mouse.y - (a.y + b.y) / 2) < 180;
        ctx.strokeStyle = near ? "rgba(255,77,41,.55)" : `rgba(20,20,19,${0.14 * (1 - d / 340)})`;
        ctx.lineWidth = near ? 1.5 : 1;
        route(a, b);
        // Citation beam: a vermilion pulse travelling the trace.
        if (mode !== "reduced" && (i * 7 + j) % 11 === 0) {
          const total = Math.abs(b.x - a.x) + Math.abs(b.y - a.y) || 1;
          const p = ((t * 60 + i * 37 + j * 13) % total);
          const horiz = Math.abs(b.x - a.x);
          const bx = p <= horiz ? a.x + Math.sign(b.x - a.x) * p : b.x;
          const by = p <= horiz ? a.y : a.y + Math.sign(b.y - a.y) * (p - horiz);
          ctx.fillStyle = SIGNAL; ctx.fillRect(bx - 2.5, by - 2.5, 5, 5);
        }
      }
      for (const p of pads) {
        const s = p.label ? 9 : 5;
        ctx.fillStyle = p.c; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeStyle = "rgba(20,20,19,.5)"; ctx.lineWidth = 1;
        ctx.strokeRect(p.x - s / 2 - 3.5, p.y - s / 2 - 3.5, s + 7, s + 7);
        if (p.label) {
          ctx.font = "11px ui-monospace, monospace"; ctx.fillStyle = "rgba(20,20,19,.66)";
          ctx.fillText(p.label, p.x + 12, p.y + 4);
          ctx.fillStyle = INK; ctx.fillRect(p.x + 6, p.y - 16, 13, 13);
          ctx.fillStyle = "#FAF8F5"; ctx.font = "600 9px ui-monospace, monospace";
          ctx.fillText(String(p.n), p.x + 10, p.y - 6);
        }
      }
      if (mode !== "reduced") raf = requestAnimationFrame(draw);
    };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      if (mode === "reduced") draw();
    };
    const onLeave = () => { mouse.x = -9999; mouse.y = -9999; };
    resize(); draw();
    window.addEventListener("resize", resize);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", onLeave); };
  }, [mode]);
  return <canvas ref={ref} aria-hidden className="h-full w-full" />;
}
