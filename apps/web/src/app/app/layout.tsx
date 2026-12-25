import type { ReactNode } from "react";
import DraftingShell from "@/components/DraftingShell";
export default function AppLayout({ children }: { children: ReactNode }) { return <DraftingShell>{children}</DraftingShell>; }
