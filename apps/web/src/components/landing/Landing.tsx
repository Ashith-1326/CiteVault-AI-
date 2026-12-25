"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { DETENT, Magnetic, Reveal, useMotionMode } from "../motion";
import { Pill } from "../ui";

const GraphCanvas = dynamic(() => import("./GraphCanvas"), { ssr: false });

const WORDS = ["Every", "answer,", "traced", "to", "the", "exact", "passage."];
const LEDGER = [
  { label: "Citation coverage target", value: "100% of claims", tone: "text-signal" },
  { label: "Abstains when evidence is missing", value: "By design", tone: "text-crimson" },
  { label: "Cost shown per answer", value: "In ₹, per trace", tone: "text-verdigris" },
  { label: "Billing", value: "Razorpay · GST invoices", tone: "text-ink" },
];
const ENTRIES = [
  { title: "Citations you can click", body: "Each numbered citation opens the source passage with the exact quote highlighted — document, page and section included.", tone: "text-signal" },
  { title: "Honest abstention", body: "When the vault lacks evidence, CiteVault says so and lists what is missing instead of guessing.", tone: "text-crimson" },
  { title: "Collection access control", body: "Per-collection ACLs decide who can ask against which documents. Answers never leak across permissions.", tone: "text-ink" },
  { title: "Evaluations before rollout", body: "Golden question sets with faithfulness and citation metrics, compared run over run.", tone: "text-verdigris" },
  { title: "Full trace inspector", body: "Stages, scores, latency and ₹ cost for every query — cached answers labelled as cached.", tone: "text-ochre" },
];
const PLANS = [
  { name: "Starter", price: "₹999", note: "per month, excl. GST", features: ["3 collections", "500 documents", "2,000 cited answers / month", "Email support (IST hours)"] },
  { name: "Growth", price: "₹4,999", note: "per month, excl. GST", features: ["25 collections with ACLs", "10,000 documents", "25,000 cited answers / month", "Evaluations + trace inspector", "API keys (cv_live_)"] },
  { name: "Enterprise", price: "₹19,999", note: "per month, excl. GST", features: ["Unlimited collections", "MFA (TOTP) + audit chain export", "Priority support", "Custom retention"] },
];
const TICKER = ["CITED ANSWERS", "HONEST ABSTENTION", "ACL PRE-FILTER", "₹ PER TRACE", "GST INVOICES", "IST SUPPORT", "SANDBOX PREVIEW"];

export default function Landing() {
  const { mode } = useMotionMode();
  return (
    <div className="paper min-h-screen">
      <div className="overflow-hidden border-b border-ink bg-ink text-surface" aria-hidden>
        <div className="cv-ticker flex w-max whitespace-nowrap py-1">
          {[0, 1].map((half) => (
            <span key={half} className="flex">
              {TICKER.map((t) => (
                <span key={`${half}-${t}`} className="micro px-5">
                  <span className="mr-5 inline-block h-1.5 w-1.5 bg-signal align-middle" />{t}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
      <header className="rail sticky top-0 z-40 border-b border-ink">
        <div className="mx-auto flex max-w-6xl items-stretch px-4 sm:px-6">
          <span className="flex items-center gap-3 border-r border-ink py-2.5 pr-4">
            <span className="flex h-8 w-8 items-center justify-center bg-ink font-semibold text-surface">C</span>
            <span className="display text-base uppercase">CiteVault AI</span>
            <Pill tone="ochre">Sandbox</Pill>
          </span>
          <nav className="ml-auto flex items-center gap-1 text-sm">
            <a href="#pricing" className="micro hidden px-3 py-2 text-muted hover:text-ink sm:block">Pricing</a>
            <Link href="/login" className="micro px-3 py-2 font-medium text-signal">Sign in</Link>
            <Magnetic><Link href="/register" className="hard-sm inline-block border border-ink bg-signal px-4 py-2 font-medium text-surface">Start free</Link></Magnetic>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <div className="cv-beam relative border border-ink bg-surface">
          <div className="absolute inset-0"><GraphCanvas /></div>
          <div className="relative px-6 py-14 sm:px-12 sm:py-20">
            <p className="micro text-signal">Retrieval-augmented answers · Sandbox preview · Doc. CV-01</p>
            <h1 className="display mt-4 max-w-3xl text-5xl uppercase leading-[0.98] sm:text-7xl">
              {WORDS.map((w, i) => (
                <motion.span key={i} className="inline-block"
                  initial={mode === "reduced" ? false : { opacity: 0, y: 26 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", ...DETENT, delay: mode === "balanced" ? i * 0.03 : i * 0.06 }}>
                  {w}{i < WORDS.length - 1 ? " " : ""}
                </motion.span>
              ))}
            </h1>
            <p className="mt-6 max-w-xl border-l-2 border-signal pl-4 text-base text-muted sm:text-lg">
              Ask questions over your own documents. CiteVault answers only from retrieved passages,
              cites every claim, and abstains — visibly — when the evidence is not there.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Magnetic><Link href="/register" className="hard inline-block border border-ink bg-signal px-6 py-3 font-medium text-surface">Create your vault</Link></Magnetic>
              <Magnetic><Link href="/login" className="inline-block border border-ink bg-surface px-6 py-3 font-medium hover:bg-canvas hover:text-signal">Open the demo</Link></Magnetic>
            </div>
            <p className="mono mt-5 text-sm text-muted">
              Demo login: <span className="text-ink">demo@citevault.dev</span> / <span className="text-ink">citevault-demo</span>
              <span className="ml-2">(sandbox data)</span>
            </p>
          </div>
          <dl className="relative grid border-t border-ink bg-surface sm:grid-cols-2 lg:grid-cols-4">
            {LEDGER.map((k, i) => (
              <div key={k.label} className={`px-5 py-4 ${i > 0 ? "border-t border-line sm:border-l sm:border-t-0" : ""}`}>
                <dt className="micro text-muted">{String(i + 1).padStart(2, "0")} · {k.label}</dt>
                <dd className={`display tnum mt-1 text-xl ${k.tone}`}>{k.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="micro mt-3 text-muted">Representative sandbox figures — your workspace shows only your own API data.</p>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <Reveal>
          <p className="micro text-signal">Section 02 / Capabilities</p>
          <h2 className="display mt-1 text-3xl uppercase sm:text-4xl">Built for answers that must hold up</h2>
          <p className="mt-2 max-w-2xl text-muted">Compliance, support and engineering teams in India use cited retrieval where a confident wrong answer costs more than no answer.</p>
        </Reveal>
        <div className="mt-8 border border-ink bg-surface">
          {ENTRIES.map((b, i) => (
            <Reveal key={b.title} delay={i * 0.04}>
              <article className={`cv-trace grid gap-2 px-5 py-5 sm:grid-cols-[64px_1fr_1.4fr] sm:gap-6 ${i > 0 ? "border-t border-line" : ""}`}>
                <span className={`mono text-sm ${b.tone}`}>{String(i + 1).padStart(2, "0")}</span>
                <h3 className="display text-lg uppercase">{b.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{b.body}</p>
              </article>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-px">
          <div className="border border-ink bg-canvas p-5 sm:p-6">
            <p className="micro text-signal">Query flow</p>
            <ol className="mt-4 grid gap-px border border-ink bg-ink text-sm sm:grid-cols-4">
              {[["Searching", "Hybrid retrieval over permitted collections only."],
                ["Reranking", "Passages re-scored for relevance to your question."],
                ["Verifying", "Each claim checked against its cited quote."],
                ["Answer or abstain", "Cited answer — or a clear list of missing evidence."]].map(([t, d], i) => (
                <li key={t} className="bg-surface p-4">
                  <span className="mono text-signal">0{i + 1}</span>
                  <p className="display mt-1 uppercase">{t}</p><p className="mt-1 text-muted">{d}</p>
                </li>
              ))}
            </ol>
            <p className="mono mt-4 text-xs text-muted">Note: in local embedder mode, retrieval uses on-device embeddings; answers still cite retrieved passages and traces record the mode.</p>
          </div>
        </Reveal>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <Reveal>
          <p className="micro text-signal">Section 03 / Pricing</p>
          <h2 className="display mt-1 text-3xl uppercase sm:text-4xl">Pricing in ₹, GST invoice included</h2>
          <p className="mt-2 text-muted">Pay by UPI, card or netbanking via Razorpay. Prices exclude 18% GST; CGST/SGST or IGST applied on the invoice.</p>
        </Reveal>
        <div className="mt-8 grid border border-ink bg-surface md:grid-cols-3">
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.05} className={i > 0 ? "border-t border-ink md:border-l md:border-t-0" : ""}>
              <article className={`cv-trace flex h-full flex-col p-6 ${i === 1 ? "bg-canvas" : ""}`}>
                <div className="flex items-center justify-between">
                  <h3 className="display text-lg uppercase">{p.name}</h3>
                  {i === 1 && <Pill tone="signal">Most chosen</Pill>}
                </div>
                <p className="tnum display mt-3 text-4xl">{p.price}</p>
                <p className="micro mt-1 text-muted">{p.note}</p>
                <ul className="mt-5 flex-1 space-y-0 text-sm text-muted">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2 border-t border-line py-2">
                      <span className="text-verdigris">✓</span>{f}
                    </li>
                  ))}
                </ul>
                <Link href="/register"
                  className={`mt-6 block border border-ink px-4 py-2.5 text-center text-sm font-medium ${i === 1 ? "hard-sm bg-signal text-surface" : "bg-surface hover:bg-canvas hover:text-signal"}`}>
                  Start with {p.name}</Link>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <footer className="border-t border-ink bg-ink text-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-6 text-sm sm:px-6">
          <span className="display uppercase">CiteVault AI</span>
          <span className="text-surface/70">Sandbox build — demo data is labelled wherever it appears.</span>
          <span className="micro ml-auto">Made for teams in India · IST · ₹</span>
        </div>
      </footer>
    </div>
  );
}
