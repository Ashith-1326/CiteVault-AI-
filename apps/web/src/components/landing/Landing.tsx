"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { Magnetic, Reveal, useMotionMode } from "../motion";
import { Card, Pill } from "../ui";

const GraphCanvas = dynamic(() => import("./GraphCanvas"), { ssr: false });

const WORDS = ["Every", "answer,", "traced", "to", "the", "exact", "passage."];
const KPIS = [
  { label: "Citation coverage target", value: "100% of claims", tone: "text-cobalt" },
  { label: "Abstains when evidence is missing", value: "By design", tone: "text-rose" },
  { label: "Cost shown per answer", value: "In ₹, per trace", tone: "text-emerald" },
  { label: "Billing", value: "Razorpay · GST invoices", tone: "text-violet" },
];
const BENTO = [
  { title: "Citations you can click", body: "Each numbered citation opens the source passage with the exact quote highlighted — document, page and section included.", tone: "text-cobalt", span: "sm:col-span-2" },
  { title: "Honest abstention", body: "When the vault lacks evidence, CiteVault says so and lists what is missing instead of guessing.", tone: "text-rose", span: "" },
  { title: "Collection access control", body: "Per-collection ACLs decide who can ask against which documents. Answers never leak across permissions.", tone: "text-violet", span: "" },
  { title: "Evaluations before rollout", body: "Golden question sets with faithfulness and citation metrics, compared run over run.", tone: "text-emerald", span: "" },
  { title: "Full trace inspector", body: "Stages, scores, latency and ₹ cost for every query — cached answers labelled as cached.", tone: "text-amber", span: "sm:col-span-2" },
];
const PLANS = [
  { name: "Starter", price: "₹999", note: "per month, excl. GST", features: ["3 collections", "500 documents", "2,000 cited answers / month", "Email support (IST hours)"] },
  { name: "Growth", price: "₹4,999", note: "per month, excl. GST", features: ["25 collections with ACLs", "10,000 documents", "25,000 cited answers / month", "Evaluations + trace inspector", "API keys (cv_live_)"] },
  { name: "Enterprise", price: "₹19,999", note: "per month, excl. GST", features: ["Unlimited collections", "MFA (TOTP) + audit chain export", "Priority support", "Custom retention"] },
];

export default function Landing() {
  const { mode } = useMotionMode();
  return (
    <div className="mesh min-h-screen">
      <header className="frost sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cobalt font-semibold text-white">C</span>
          <span className="font-semibold">CiteVault AI</span>
          <Pill tone="amber">Sandbox</Pill>
          <nav className="ml-auto flex items-center gap-2 text-sm">
            <a href="#pricing" className="hidden px-3 py-2 text-muted hover:text-ink sm:block">Pricing</a>
            <Link href="/login" className="px-3 py-2 font-medium text-cobalt">Sign in</Link>
            <Magnetic><Link href="/register" className="inline-block rounded-lg bg-cobalt px-4 py-2 font-medium text-white shadow-sm hover:bg-[#1d4ed8]">Start free</Link></Magnetic>
          </nav>
        </div>
      </header>

      <section className="relative mx-auto max-w-6xl px-4 pt-14 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-line bg-card">
          <div className="absolute inset-0"><GraphCanvas /></div>
          <div className="relative px-6 py-16 sm:px-12 sm:py-20">
            <Pill tone="cobalt">Retrieval-augmented answers · sandbox preview</Pill>
            <h1 className="mt-5 max-w-2xl text-4xl leading-[1.08] tracking-tight sm:text-5xl">
              {WORDS.map((w, i) => (
                <motion.span key={i} className="inline-block"
                  initial={mode === "reduced" ? false : { opacity: 0, y: 22, rotateX: 40 }}
                  animate={{ opacity: 1, y: 0, rotateX: 0 }}
                  transition={{ delay: mode === "balanced" ? i * 0.03 : i * 0.07, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
                  {w}{i < WORDS.length - 1 ? "\u00A0" : ""}
                </motion.span>
              ))}
            </h1>
            <p className="mt-5 max-w-xl text-base text-muted sm:text-lg">
              Ask questions over your own documents. CiteVault answers only from retrieved passages,
              cites every claim, and abstains — visibly — when the evidence is not there.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Magnetic><Link href="/register" className="inline-block rounded-xl bg-cobalt px-6 py-3 font-medium text-white shadow hover:bg-[#1d4ed8]">Create your vault</Link></Magnetic>
              <Magnetic><Link href="/login" className="frost inline-block rounded-xl border border-line px-6 py-3 font-medium hover:border-cobalt/50 hover:text-cobalt">Open the demo</Link></Magnetic>
            </div>
            <p className="mono mt-5 text-sm text-muted">
              Demo login: <span className="text-ink">demo@citevault.dev</span> / <span className="text-ink">citevault-demo</span>
              <span className="ml-2">(sandbox data)</span>
            </p>
            <div className="mt-10 flex flex-wrap gap-2">
              {KPIS.map((k) => (
                <span key={k.label} className="frost rounded-full border border-line px-3.5 py-1.5 text-sm shadow-sm">
                  <span className={`font-semibold ${k.tone}`}>{k.value}</span>
                  <span className="ml-2 text-muted">{k.label}</span>
                </span>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">Representative sandbox figures — your workspace shows only your own API data.</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <Reveal><h2 className="text-2xl tracking-tight sm:text-3xl">Built for answers that must hold up</h2>
        <p className="mt-2 max-w-2xl text-muted">Compliance, support and engineering teams in India use cited retrieval where a confident wrong answer costs more than no answer.</p></Reveal>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {BENTO.map((b, i) => (
            <Reveal key={b.title} delay={i * 0.05} className={b.span}>
              <Card spot className="h-full p-6">
                <h3 className={`text-lg ${b.tone}`}>{b.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{b.body}</p>
              </Card>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-4">
          <Card className="p-6">
            <h3 className="text-lg">How a query flows</h3>
            <ol className="mt-4 grid gap-4 text-sm sm:grid-cols-4">
              {[["Searching", "Hybrid retrieval over permitted collections only."],
                ["Reranking", "Passages re-scored for relevance to your question."],
                ["Verifying", "Each claim checked against its cited quote."],
                ["Answer or abstain", "Cited answer — or a clear list of missing evidence."]].map(([t, d], i) => (
                <li key={t}><span className="mono text-cobalt">0{i + 1}</span>
                  <p className="mt-1 font-semibold">{t}</p><p className="mt-1 text-muted">{d}</p></li>
              ))}
            </ol>
            <p className="mt-4 text-xs text-muted">Note: in local embedder mode, retrieval uses on-device embeddings; answers still cite retrieved passages and traces record the mode.</p>
          </Card>
        </Reveal>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <Reveal><h2 className="text-2xl tracking-tight sm:text-3xl">Pricing in ₹, GST invoice included</h2>
        <p className="mt-2 text-muted">Pay by UPI, card or netbanking via Razorpay. Prices exclude 18% GST; CGST/SGST or IGST applied on the invoice.</p></Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.06}>
              <Card spot className={`h-full p-6 ${i === 1 ? "border-cobalt/50 ring-1 ring-cobalt/30" : ""}`}>
                {i === 1 && <Pill tone="cobalt">Most chosen</Pill>}
                <h3 className="mt-2 text-lg">{p.name}</h3>
                <p className="tnum mt-2 text-3xl font-semibold tracking-tight">{p.price}<span className="ml-2 text-sm font-normal text-muted">{p.note}</span></p>
                <ul className="mt-4 space-y-2 text-sm text-muted">
                  {p.features.map((f) => <li key={f} className="flex gap-2"><span className="text-emerald">✓</span>{f}</li>)}
                </ul>
                <Link href="/register" className={`mt-6 block rounded-lg px-4 py-2.5 text-center text-sm font-medium ${i === 1 ? "bg-cobalt text-white hover:bg-[#1d4ed8]" : "border border-line hover:border-cobalt/50 hover:text-cobalt"}`}>
                  Start with {p.name}</Link>
              </Card>
            </Reveal>
          ))}
        </div>
      </section>

      <footer className="border-t border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-3 px-4 py-8 text-sm text-muted sm:px-6">
          <span className="font-semibold text-ink">CiteVault AI</span>
          <span>Sandbox build — demo data is labelled wherever it appears.</span>
          <span className="ml-auto">Made for teams in India · IST · ₹</span>
        </div>
      </footer>
    </div>
  );
}
