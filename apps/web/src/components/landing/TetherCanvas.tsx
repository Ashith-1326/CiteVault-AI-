"use client";
import { useEffect, useRef } from "react";
import { useMotionMode } from "../motion";

/** Hero drafting table: pinned source sheets on paper, ultraviolet Bezier
 *  tethers carrying chartreuse citation pulses to an answer sheet.
 *  Canvas2D, IO-paused, DPR-capped. Reduced mode draws one static frame. */
export default function TetherCanvas() {
  const { mode } = useMotionMode();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0, h = 0, raf = 0, visible = true;
    const sheets = [
      { x: 0.60, y: 0.10, w: 0.17, h: 0.30, rot: -0.03 },
      { x: 0.80, y: 0.22, w: 0.16, h: 0.30, rot: 0.025 },
      { x: 0.66, y: 0.52, w: 0.18, h: 0.30, rot: 0.015 },
      { x: 0.85, y: 0.58, w: 0.14, h: 0.26, rot: -0.02 },
    ];
    const anchor = { x: 0.52, y: 0.46 };
    const resize = () => {
      const r = canvas.parentElement?.getBoundingClientRect();
      w = r?.width ?? 900; h = r?.height ?? 520;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize(); window.addEventListener("resize", resize);
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; });
    io.observe(canvas);
    const bez = (p0: number[], p1: number[], p2: number[], p3: number[], t: number) => {
      const u = 1 - t;
      return [
        u ** 3 * p0[0]! + 3 * u * u * t * p1[0]! + 3 * u * t * t * p2[0]! + t ** 3 * p3[0]!,
        u ** 3 * p0[1]! + 3 * u * u * t * p1[1]! + 3 * u * t * t * p2[1]! + t ** 3 * p3[1]!,
      ] as const;
    };
    function draw(now: number) {
      ctx!.clearRect(0, 0, w, h);
      const ax = anchor.x * w, ay = anchor.y * h;
      sheets.forEach((s, i) => {
        const sx = s.x * w, sy = s.y * h, sw = s.w * w, sh = s.h * h;
        const tx = sx, ty = sy + sh * 0.4;
        const p0 = [ax, ay], p3 = [tx, ty];
        const p1 = [ax + (tx - ax) * 0.45, ay], p2 = [tx - (tx - ax) * 0.35, ty];
        ctx!.strokeStyle = "rgba(91,33,182,.65)"; ctx!.lineWidth = 1.6;
        ctx!.setLineDash([7, 5]); ctx!.lineDashOffset = mode === "reduced" ? 0 : -(now / 40 + i * 13) % 24;
        ctx!.beginPath(); ctx!.moveTo(p0[0]!, p0[1]!);
        ctx!.bezierCurveTo(p1[0]!, p1[1]!, p2[0]!, p2[1]!, p3[0]!, p3[1]!); ctx!.stroke();
        ctx!.setLineDash([]);
        if (mode !== "reduced") {
          const t = ((now / 2600) + i * 0.27) % 1;
          const [qx, qy] = bez(p0, p1, p2, p3, t);
          ctx!.fillStyle = "#B8FF2C"; ctx!.strokeStyle = "#0B1E3B"; ctx!.lineWidth = 1.2;
          ctx!.fillRect(qx - 4, qy - 4, 8, 8); ctx!.strokeRect(qx - 4, qy - 4, 8, 8);
        }
        // pinned sheet
        ctx!.save(); ctx!.translate(sx + sw / 2, sy + sh / 2); ctx!.rotate(s.rot);
        ctx!.fillStyle = "rgba(244,240,232,.92)"; ctx!.strokeStyle = "#0B1E3B"; ctx!.lineWidth = 1.5;
        ctx!.fillRect(-sw / 2, -sh / 2, sw, sh); ctx!.strokeRect(-sw / 2, -sh / 2, sw, sh);
        ctx!.fillStyle = "#B8FF2C"; ctx!.fillRect(sw / 2 - 16, -sh / 2 + 7, 9, 9);
        ctx!.strokeRect(sw / 2 - 16, -sh / 2 + 7, 9, 9);
        ctx!.fillStyle = "rgba(11,30,59,.5)";
        for (let l = 0; l < 6; l++) ctx!.fillRect(-sw / 2 + 12, -sh / 2 + 26 + l * 14, sw - 24 - (l % 3) * 22, 3);
        ctx!.fillStyle = "rgba(184,255,44,.65)";
        ctx!.fillRect(-sw / 2 + 12, -sh / 2 + 26 + 2 * 14 - 2, sw - 46, 8);
        ctx!.fillStyle = "#5B21B6"; ctx!.font = "11px monospace";
        ctx!.fillText(`[${i + 1}]`, -sw / 2 + 12, -sh / 2 + 17);
        ctx!.restore();
      });
      ctx!.fillStyle = "#B8FF2C"; ctx!.strokeStyle = "#0B1E3B"; ctx!.lineWidth = 1.5;
      ctx!.beginPath(); ctx!.arc(ax, ay, 6, 0, Math.PI * 2); ctx!.fill(); ctx!.stroke();
      ctx!.strokeStyle = "rgba(91,33,182,.8)";
      ctx!.beginPath(); ctx!.arc(ax, ay, 15, 0, Math.PI * 2); ctx!.stroke();
    }
    if (mode === "reduced") { draw(0); }
    else {
      const frame = (now: number) => { raf = requestAnimationFrame(frame); if (visible && !document.hidden) draw(now); };
      raf = requestAnimationFrame(frame);
    }
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener("resize", resize); };
  }, [mode]);
  return <canvas ref={ref} aria-hidden className="h-full w-full" />;
}
