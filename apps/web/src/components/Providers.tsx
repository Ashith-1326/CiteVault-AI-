"use client";
import type { ReactNode } from "react";
import { MotionEngineProvider } from "./motion";
export default function Providers({ children }: { children: ReactNode }) {
  return <MotionEngineProvider>{children}</MotionEngineProvider>;
}
