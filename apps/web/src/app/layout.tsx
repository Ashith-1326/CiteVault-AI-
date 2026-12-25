import type { Metadata } from "next";
import type { ReactNode } from "react";
import Providers from "@/components/Providers";
import "./globals.css";
export const metadata: Metadata = {
  title: "CiteVault AI — answers traced to the exact passage",
  description: "Ask questions over your documents and get cited answers, or an honest abstention when evidence is missing. ₹ pricing, GST invoices, IST support.",
  icons: { icon: "/icon.svg" },
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><body><Providers>{children}</Providers></body></html>;
}
