"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type WheelEvent } from "react";
import { animate } from "framer-motion";
import { useMotionMode } from "./motion";

export interface View { x: number; y: number; k: number }
export interface CanvasApi { focus: (cx: number, cy: number, k?: number) => void; snapBack: () => void; view: View }

/** Infinite pan/zoom drafting table. World coordinates are fixed by the
 *  caller; the viewport transform is GPU-only (translate+scale).
 *  Drag empty paper to pan, Ctrl/⌘+wheel or pinch to zoom, buttons and
 *  keyboard (arrows/+/-/0) always available. Interactive children
 *  (buttons, links, inputs, labels) never start a pan. */
export default function SpatialCanvas({ worldW, worldH, label, onReady, children, className = "" }: {
  worldW: number; worldH: number; label: string;
  onReady?: (api: CanvasApi) => void; children: ReactNode; className?: string;
}) {
  const { mode } = useMotionMode();
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 0.62 });
  const viewRef = useRef(view); viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);
  const anim = useRef<{ stop: () => void } | null>(null);

  const fit = useCallback((): View => {
    const host = hostRef.current;
    if (!host) return { x: 0, y: 0, k: 0.62 };
    const r = host.getBoundingClientRect();
    const k = Math.min(r.width / worldW, r.height / worldH) * 0.98;
    return { k, x: (r.width - worldW * k) / 2, y: (r.height - worldH * k) / 2 };
  }, [worldW, worldH]);

  const moveTo = useCallback((target: View) => {
    anim.current?.stop();
    if (mode === "reduced") { setView(target); return; }
    const from = { ...viewRef.current };
    const controls = animate(0, 1, {
      type: "spring", stiffness: 120, damping: 26,
      onUpdate: (t) => setView({
        x: from.x + (target.x - from.x) * t,
        y: from.y + (target.y - from.y) * t,
        k: from.k + (target.k - from.k) * t,
      }),
    });
    anim.current = controls;
  }, [mode]);

  const snapBack = useCallback(() => moveTo(fit()), [fit, moveTo]);
  const focus = useCallback((cx: number, cy: number, k = 1.05) => {
    const host = hostRef.current; if (!host) return;
    const r = host.getBoundingClientRect();
    moveTo({ k, x: r.width / 2 - cx * k, y: r.height / 2 - cy * k });
  }, [moveTo]);

  useEffect(() => { setView(fit()); }, [fit]);
  useEffect(() => { onReady?.({ focus, snapBack, view }); }, [focus, snapBack, view, onReady]);

  const zoomAt = (clientX: number, clientY: number, factor: number) => {
    const host = hostRef.current; if (!host) return;
    const r = host.getBoundingClientRect();
    const v = viewRef.current;
    const k = Math.min(2.4, Math.max(0.18, v.k * factor));
    const wx = (clientX - r.left - v.x) / v.k, wy = (clientY - r.top - v.y) / v.k;
    setView({ k, x: clientX - r.left - wx * k, y: clientY - r.top - wy * k });
  };

  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button,a,input,textarea,select,label,[data-nopan]")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: viewRef.current.k };
    }
    anim.current?.stop();
  };
  const onPointerMove = (e: PointerEvent) => {
    const prev = pointers.current.get(e.pointerId); if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.current.k * (d / pinch.current.d)) / viewRef.current.k);
      return;
    }
    setView((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
  };
  const endPointer = (e: PointerEvent) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; };
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 120 : 40;
    if (e.key === "ArrowLeft") setView((v) => ({ ...v, x: v.x + step }));
    else if (e.key === "ArrowRight") setView((v) => ({ ...v, x: v.x - step }));
    else if (e.key === "ArrowUp") setView((v) => ({ ...v, y: v.y + step }));
    else if (e.key === "ArrowDown") setView((v) => ({ ...v, y: v.y - step }));
    else if (e.key === "+" || e.key === "=") setView((v) => ({ ...v, k: Math.min(2.4, v.k * 1.18) }));
    else if (e.key === "-") setView((v) => ({ ...v, k: Math.max(0.18, v.k / 1.18) }));
    else if (e.key === "0") snapBack();
    else return;
    e.preventDefault();
  };

  return (
    <div className={`sheet relative overflow-hidden ${className}`}>
      <div ref={hostRef} role="application" aria-label={`${label}. Drag to pan, control plus scroll to zoom, arrow keys pan, 0 resets.`}
        tabIndex={0} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={endPointer} onPointerCancel={endPointer} onWheel={onWheel} onKeyDown={onKey}
        className="draft absolute inset-0 cursor-grab touch-none active:cursor-grabbing">
        <div className="absolute left-0 top-0 origin-top-left will-change-transform"
          style={{ width: worldW, height: worldH, transform: `translate3d(${view.x}px,${view.y}px,0) scale(${view.k})` }}>
          {children}
        </div>
      </div>
      <div className="absolute bottom-3 right-3 z-10 flex items-stretch gap-px border-[1.5px] border-ink bg-ink" data-nopan>
        <button aria-label="Zoom out" onClick={() => setView((v) => ({ ...v, k: Math.max(0.18, v.k / 1.22) }))}
          className="bg-sheet px-3 py-1.5 font-medium hover:bg-lime">−</button>
        <span className="mono flex items-center bg-sheet px-2 text-xs" aria-live="off">{Math.round(view.k * 100)}%</span>
        <button aria-label="Zoom in" onClick={() => setView((v) => ({ ...v, k: Math.min(2.4, v.k * 1.22) }))}
          className="bg-sheet px-3 py-1.5 font-medium hover:bg-lime">+</button>
        <button onClick={snapBack} className="micro bg-lime px-3 py-1.5 font-semibold text-ink hover:bg-ultra hover:text-sheet">
          Snap back to overview
        </button>
      </div>
      <p className="micro pointer-events-none absolute left-3 top-3 z-10 bg-paper/85 px-2 py-1 text-faint">
        {label} · drag paper · ⌃scroll zoom
      </p>
    </div>
  );
}
