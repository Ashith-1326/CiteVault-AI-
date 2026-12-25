"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { DETENT, Magnetic, Reveal, useMotionMode, VernierLayer } from "../motion";
import { Stamp } from "../ui";

const TetherCanvas = dynamic(() => import("./TetherCanvas"), {
  ssr: false,
  loading: () => <div className="scan h-full w-full" aria-hidden />,
});

const WORDS = ["Every", "answer,", "traced", "to", "the", "exact", "passage."];
const LEDGER = [
  { label: "Citation coverage target", value: "100% of claims", tone: "text-ultra" },
  { label: "Abstains when evidence is missing", value: "By design", tone: "text-stamp" },
  { label: "Cost shown per answer", value: "In ₹, per trace", tone: "text-ink" },
  { label: "Billing", value: "Razorpay · GST invoices", tone: "text-ink" },
];
const ENTRIES = [
  { title: "Citations you can fly to", body: "Each numbered stamp flies the drafting table to the pinned source sheet — exact quote highlighted, document, page and section included.", tone: "text-ultra" },
  { title: "Honest abstention", body: "When the vault lacks evidence, CiteVault stamps the sheet ABSTAINED and lists what is missing instead of guessing.", tone: "text-stamp" },
  { title: "Collection access control", body: "Per-collection ACLs decide who can ask against which documents. Answers never leak across permissions.", tone: "text-ink" },
  { title: "Evaluations before rollout", body: "Golden question sets with faithfulness and citation metrics, compared run over run.", tone: "text-brass" },
  { title: "Full trace inspector", body: "Stages, scores, latency and ₹ cost for every query — cached answers labelled as cached.", tone: "text-brass" },
];
const PLANS = [
  { name: "Starter", price: "₹999", note: "per month, excl. GST", features: ["3 collections", "500 documents", "2,000 cited answers / month", "Email support (IST hours)"] },
  { name: "Growth", price: "₹4,999", note: "per month, excl. GST", features: ["25 collections with ACLs", "10,000 documents", "25,000 cited answers / month", "Evaluations + trace inspector", "API keys (cv_live_)"] },
  { name: "Enterprise", price: "₹19,999", note: "per month, excl. GST", features: ["Unlimited collections", "MFA (TOTP) + audit chain export", "Priority support", "Custom retention"] },
];

export default function Landing() {
  const { mode } = useMotionMode();
  return (
    <div className="draft relative min-h-screen">
      <VernierLayer />
      <div aria-hidden className="vernier-x top-0" /><div aria-hidden className="vernier-x bottom-0 rotate-180" />
      <div aria-hidden className="vernier-y left-0" /><div aria-hidden className="vernier-y right-0 rotate-180" />

      {/* Corner plates, not a topbar */}
      <div className="relative z-20 flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-8">
        <span className="sheet sheet-pin flex items-center gap-3 px-4 py-2.5">
          <span className="flex h-9 w-9 items-center justify-center bg-ink font-semibold text-lime">C</span>
          <span className="display text-lg uppercase">CiteVault AI</span>
          <Stamp tone="brass">Sandbox</Stamp>
        </span>
        <nav className="flex items-center gap-2" aria-label="Site">
          <a href="#pricing" className="micro border-[1.5px] border-ink bg-sheet/90 px-3 py-2 hover:bg-lime">Pricing</a>
          <Link href="/login" className="micro border-[1.5px] border-ink bg-sheet/90 px-3 py-2 font-medium text-ultra hover:bg-lime hover:text-ink">Sign in</Link>
          <Magnetic><Link href="/register" className="inline-block border-[1.5px] border-ink bg-ultra px-4 py-2 font-medium text-sheet">Start free</Link></Magnetic>
        </nav>
      </div>

      <section className="relative z-10 mx-auto max-w-6xl px-5 pt-8 sm:px-8">
        <div className="sheet relative overflow-hidden">
          <div className="absolute inset-0 opacity-90"><TetherCanvas /></div>
          <div className="relative px-6 py-14 sm:px-12 sm:py-20">
            <p className="micro text-ultra">Living evidence canvas · Sandbox preview · Sheet CV-01</p>
            <h1 className="display mt-4 max-w-3xl text-5xl uppercase leading-[0.98] sm:text-7xl">
              {WORDS.map((w, i) => (
                <motion.span key={i} className="inline-block"
                  initial={mode === "reduced" ? false : { opacity: 0, scale: 1.25, rotate: -3, y: 18 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
                  transition={{ type: "spring", ...DETENT, delay: mode === "kinetic" ? i * 0.03 : i * 0.06 }}>
                  {w}{i < WORDS.length - 1 ? " " : ""}
                </motion.span>
              ))}
            </h1>
            <p className="mt-6 max-w-xl border-l-[3px] border-ultra bg-paper/70 px-4 py-2 text-base text-faint sm:text-lg">
              Ask questions over your own documents. CiteVault answers only from retrieved passages,
              tethers every claim to its source sheet, and abstains — visibly — when the evidence is not there.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Magnetic><Link href="/register" className="inline-block border-[1.5px] border-ink bg-ultra px-6 py-3 font-medium text-sheet">Create your vault</Link></Magnetic>
              <Magnetic><Link href="/login" className="inline-block border-[1.5px] border-ink bg-sheet/90 px-6 py-3 font-medium hover:bg-lime">Open the demo</Link></Magnetic>
            </div>
            <p className="mono mt-5 bg-paper/70 px-2 py-1 text-sm text-faint sm:inline-block">
              Demo login: <span className="text-ink">demo@citevault.dev</span> / <span className="text-ink">citevault-demo</span>
              <span className="ml-2">(sandbox data)</span>
            </p>
          </div>
          <dl className="relative grid border-t-[1.5px] border-ink bg-sheet/90 sm:grid-cols-2 lg:grid-cols-4">
            {LEDGER.map((k, i) => (
              <div key={k.label} className={`px-5 py-4 ${i > 0 ? "border-t border-rule sm:border-l sm:border-t-0" : ""}`}>
                <dt className="micro text-faint">{String(i + 1).padStart(2, "0")} · {k.label}</dt>
                <dd className={`display tnum mt-1 text-xl ${k.tone}`}>{k.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="micro mt-3 text-faint">Representative sandbox figures — your workspace shows only your own API data.</p>
      </section>

      <section className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8">
        <Reveal>
          <p className="micro text-ultra">Section 02 / Capabilities</p>
          <h2 className="display mt-1 text-3xl uppercase sm:text-4xl">Built for answers that must hold up</h2>
          <p className="mt-2 max-w-2xl text-faint">Compliance, support and engineering teams in India use cited retrieval where a confident wrong answer costs more than no answer.</p>
        </Reveal>
        <div className="sheet mt-8">
          {ENTRIES.map((b, i) => (
            <Reveal key={b.title} delay={i * 0.04}>
              <article className={`reg grid gap-2 px-5 py-5 sm:grid-cols-[64px_1fr_1.4fr] sm:gap-6 ${i > 0 ? "border-t border-rule" : ""}`}>
                <span className={`mono text-sm ${b.tone}`}>{String(i + 1).padStart(2, "0")}</span>
                <h3 className="display text-lg uppercase">{b.title}</h3>
                <p className="text-sm leading-relaxed text-faint">{b.body}</p>
              </article>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-4">
          <div className="sheet p-5 sm:p-6">
            <p className="micro text-ultra">Query flow</p>
            <ol className="mt-4 grid gap-px border-[1.5px] border-ink bg-ink text-sm sm:grid-cols-4">
              {[["Searching", "Hybrid retrieval over permitted collections only."],
                ["Reranking", "Passages re-scored for relevance to your question."],
                ["Verifying", "Each claim checked against its cited quote."],
                ["Answer or abstain", "Cited answer — or a clear list of missing evidence."]].map(([t, d], i) => (
                <li key={t} className="bg-sheet p-4">
                  <span className="mono text-ultra">0{i + 1}</span>
                  <p className="display mt-1 uppercase">{t}</p><p className="mt-1 text-faint">{d}</p>
                </li>
              ))}
            </ol>
            <p className="mono mt-4 text-xs text-faint">Note: in local embedder mode, retrieval uses on-device embeddings; answers still cite retrieved passages and traces record the mode.</p>
          </div>
        </Reveal>
      </section>

      <section id="pricing" className="relative z-10 mx-auto max-w-6xl px-5 pb-20 sm:px-8">
        <Reveal>
          <p className="micro text-ultra">Section 03 / Pricing</p>
          <h2 className="display mt-1 text-3xl uppercase sm:text-4xl">Pricing in ₹, GST invoice included</h2>
          <p className="mt-2 text-faint">Pay by UPI, card or netbanking via Razorpay. Prices exclude 18% GST; CGST/SGST or IGST applied on the invoice.</p>
        </Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.05}>
              <article className={`sheet reg flex h-full flex-col p-6 ${i === 1 ? "bg-lime/20" : ""}`}
                style={{ transform: `rotate(${i === 1 ? 0 : i === 0 ? -0.5 : 0.5}deg)` }}>
                <div className="flex items-center justify-between">
                  <h3 className="display text-lg uppercase">{p.name}</h3>
                  {i === 1 && <Stamp tone="verified">Most chosen</Stamp>}
                </div>
                <p className="tnum display mt-3 text-4xl">{p.price}</p>
                <p className="micro mt-1 text-faint">{p.note}</p>
                <ul className="mt-5 flex-1 text-sm text-faint">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2 border-t border-rule py-2">
                      <span className="font-bold text-ink">✓</span>{f}
                    </li>
                  ))}
                </ul>
                <Link href="/register"
                  className={`mt-6 block border-[1.5px] border-ink px-4 py-2.5 text-center text-sm font-medium ${i === 1 ? "bg-ultra text-sheet" : "bg-sheet hover:bg-lime"}`}>
                  Start with {p.name}</Link>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <footer className="relative z-10 border-t-[1.5px] border-ink bg-ink text-sheet">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-5 py-6 text-sm sm:px-8">
          <span className="display uppercase">CiteVault AI</span>
          <span className="text-sheet/70">Sandbox build — demo data is labelled wherever it appears.</span>
          <span className="micro ml-auto">Made for teams in India · IST · ₹</span>
        </div>
      </footer>
    </div>
  );
}
