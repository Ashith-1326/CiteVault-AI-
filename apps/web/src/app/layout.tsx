import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import Providers from "@/components/Providers";
import "./globals.css";
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", weight: ["400", "500", "600"] });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", weight: ["400", "500", "600"] });
export const metadata: Metadata = {
  title: "CiteVault AI — answers traced to the exact passage",
  description: "Ask questions over your documents and get cited answers, or an honest abstention when evidence is missing. ₹ pricing, GST invoices, IST support.",
  icons: { icon: "/icon.svg" },
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><body className={`${inter.variable} ${mono.variable}`}><Providers>{children}</Providers></body></html>;
}
