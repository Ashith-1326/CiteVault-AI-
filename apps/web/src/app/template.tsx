"use client";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { DETENT, useMotionMode } from "@/components/motion";
export default function Template({ children }: { children: ReactNode }) {
  const { mode } = useMotionMode();
  if (mode === "reduced") return <>{children}</>;
  return <motion.div initial={{ opacity: 0, x: mode === "balanced" ? 4 : 12 }} animate={{ opacity: 1, x: 0 }}
    transition={{ type: "spring", ...DETENT }}>{children}</motion.div>;
}
