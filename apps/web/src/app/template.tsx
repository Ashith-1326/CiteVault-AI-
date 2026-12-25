"use client";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { useMotionMode } from "@/components/motion";
export default function Template({ children }: { children: ReactNode }) {
  const { mode } = useMotionMode();
  if (mode === "reduced") return <>{children}</>;
  return <motion.div initial={{ opacity: 0, y: mode === "balanced" ? 4 : 10 }} animate={{ opacity: 1, y: 0 }}
    transition={{ duration: mode === "balanced" ? 0.18 : 0.32, ease: [0.22, 1, 0.36, 1] }}>{children}</motion.div>;
}
