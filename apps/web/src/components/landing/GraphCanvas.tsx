"use client";
import { useEffect, useRef } from "react";
import { useMotionMode } from "../motion";

/** Canvas2D knowledge-graph citation mesh: document nodes linked to answer
 *  nodes; mouse attracts nearby nodes and brightens their citation edges. */
export default function GraphCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { mode } = useMotionMode();
  useEffect(() => {
    const canvas = ref.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    let raf = 0, w = 0, h = 0, t = 0;
    const mouse = { x: -9999, y: -9999 };
    const COLORS = ["#2563EB", "#7C3AED", "#059669", "#D97706"];
    interface Node { bx: number; by: number; x: number; y: number; r: number; c: string; phase: number; label?: string }
    const labels = ["policy.pdf", "runbook §4", "invoice 118", "spec p.12", "SOP-7", "contract cl.9"];
    let nodes: Node[] = [];
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(22, Math.min(46, Math.floor(w / 26)));
      nodes = Array.from({ length: count }, (_, i) => {
        const bx = (0.06 + 0.88 * ((i * 0.618) % 1)) * w;
        const by = (0.1 + 0.8 * ((i * 0.3819 + 0.13) % 1)) * h;
        return { bx, by, x: bx, y: by, r: i % 7 === 0 ? 5 : 2.6, c: COLORS[i % 4]!, phase: i * 1.7, label: i % 7 === 0 ? labels[(i / 7) | 0] : undefined };
      });
    };
    const draw = () => {
      t += mode === "balanced" ? 0.004 : 0.008;
      ctx.clearRect(0, 0, w, h);
      for (const n of nodes) {
        const drift = mode === "reduced" ? 0 : 7;
        let tx = n.bx + Math.sin(t * 2 + n.phase) * drift;
        let ty = n.by + Math.cos(t * 1.6 + n.phase) * drift;
        const dx = mouse.x - tx, dy = mouse.y - ty, d = Math.hypot(dx, dy);
        if (d < 170 && d > 1) { const pull = (1 - d / 170) * 22; tx += (dx / d) * pull; ty += (dy / d) * pull; }
        n.x += (tx - n.x) * 0.08; n.y += (ty - n.y) * 0.08;
      }
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]!, b = nodes[j]!;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 150) continue;
        const nearMouse = Math.hypot(mouse.x - (a.x + b.x) / 2, mouse.y - (a.y + b.y) / 2) < 170;
        ctx.strokeStyle = nearMouse ? "rgba(37,99,235,.45)" : `rgba(100,116,139,${0.16 * (1 - d / 150)})`;
        ctx.lineWidth = nearMouse ? 1.4 : 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      for (const n of nodes) {
        ctx.fillStyle = n.c; ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
        if (n.label) {
          ctx.font = "11px ui-monospace, monospace"; ctx.fillStyle = "rgba(15,23,42,.62)";
          ctx.fillText(n.label, n.x + 9, n.y + 4);
          ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); ctx.arc(n.x + 5, n.y - 6, 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#2563EB"; ctx.font = "600 8px ui-sans-serif, system-ui";
          ctx.fillText(String((nodes.indexOf(n) / 7 | 0) + 1), n.x + 3.2, n.y - 3.2);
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
