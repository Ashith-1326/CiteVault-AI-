"use client";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { DETENT, useMotionMode } from "@/components/motion";
/** Route change = new sheet pinned to the table: stamp-in settle. */
export default function Template({ children }: { children: ReactNode }) {
  const { mode } = useMotionMode();
  if (mode === "reduced") return <>{children}</>;
  return <motion.div
    initial={{ opacity: 0, scale: mode === "kinetic" ? 0.995 : 1.015, rotate: mode === "kinetic" ? 0 : -0.35, y: mode === "kinetic" ? 4 : 12 }}
    animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
    transition={{ type: "spring", ...DETENT }}>{children}</motion.div>;
}
