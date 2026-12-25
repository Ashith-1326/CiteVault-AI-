"use client";
import { useState, type FormEvent } from "react";
import { api, errMsg, post, put } from "@/lib/api";
import { inr, ist, numIN, titleCase } from "@/lib/format";
import { asList, num, str, type Invoice, type Plan, type Rec } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { Button, Sheet, ErrorBox, Field, Input, PlateHead, Stamp, Select, Skeleton, StatusStamp, Ledger } from "@/components/ui";

declare global { interface Window { Razorpay?: new (opts: Rec) => { open: () => void; on: (ev: string, cb: (r: Rec) => void) => void } } }

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true); s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}
const planPrice = (p: Plan) => num(p.price_inr ?? p.price_monthly_inr ?? p.amount_inr);

export default function BillingPage() {
  const plans = useLoad(async () => asList<Plan>(await api("/billing/plans"), "plans"));
  const overview = useLoad(async () => await api<Rec>("/billing/overview"));
  const invoices = useLoad(async () => asList<Invoice>(await api("/billing/invoices"), "invoices"));
  const profile = useLoad(async () => await api<Rec>("/billing/profile"));
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const ov = overview.data ?? {};
  const currentPlanId = str(ov.plan_id ?? ov.current_plan_id ?? (ov.plan as Rec | undefined)?.id, "");

  async function checkout(plan: Plan) {
    setPaying(plan.id); setError(null); setNotice(null);
    try {
      const order = await post<Rec>("/billing/razorpay/order", { plan_id: plan.id });
      const keyId = str(order.key_id ?? order.razorpay_key_id, "");
      const orderId = str(order.order_id ?? order.razorpay_order_id ?? order.id, "");
      if (!keyId || !orderId) throw new Error("The API did not return a Razorpay order. Check that Razorpay keys are configured on the server.");
      if (!(await loadCheckout()) || !window.Razorpay) throw new Error("Razorpay checkout could not load. Check your connection and retry — no charge was made.");
      const rzp = new window.Razorpay({
        key: keyId, order_id: orderId,
        amount: num(order.amount_paise ?? order.amount) ?? undefined,
        currency: str(order.currency, "INR"),
        name: "CiteVault AI", description: `${plan.name} plan (incl. GST as invoiced)`,
        prefill: { email: str(order.email, "") || undefined, name: str(order.name, "") || undefined },
        theme: { color: "#5B21B6" },
        handler: async (resp: Rec) => {
          try {
            await post("/billing/razorpay/verify", {
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
              plan_id: plan.id,
            });
            setNotice(`Payment verified. You are now on the ${plan.name} plan. Your GST invoice is listed below.`);
            await Promise.all([overview.reload(), invoices.reload()]);
          } catch (e) { setError(`Payment succeeded at Razorpay but verification failed: ${errMsg(e)} Keep the payment id and contact support.`); }
          finally { setPaying(null); }
        },
        modal: { ondismiss: () => { setPaying(null); setNotice("Checkout closed — no charge was made."); } },
      });
      rzp.on("payment.failed", (r: Rec) => {
        setPaying(null);
        setError(`Payment failed: ${str((r.error as Rec | undefined)?.description, "Razorpay reported a failure.")} No plan change was made.`);
      });
      rzp.open();
    } catch (e) { setError(errMsg(e)); setPaying(null); }
  }

  return (
    <div>
      <PlateHead title="Billing" sub="Prices in ₹, exclusive of 18% GST. Pay by UPI, card or netbanking via Razorpay; invoices show CGST/SGST or IGST as applicable." />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}
      {notice && <p role="status" className="mb-4 border border-ink/30 bg-lime/5 px-4 py-3 text-sm text-ink">{notice}</p>}

      <Sheet className="mb-6 p-5">
        <h2 className="text-base">Current plan</h2>
        {overview.error && <div className="mt-3"><ErrorBox message={overview.error} onRetry={overview.reload} /></div>}
        {overview.loading && !overview.data && <div className="scan mt-3 h-16" aria-busy="true" />}
        {overview.data && (
          <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
            <span><span className="block text-xs text-faint">Plan</span>
              <span className="font-semibold">{str(ov.plan_name ?? (ov.plan as Rec | undefined)?.name ?? ov.plan_id, "Free / sandbox")}</span></span>
            <span><span className="block text-xs text-faint">Status</span><StatusStamp status={str(ov.status, "active")} /></span>
            <span><span className="block text-xs text-faint">Renews</span>{ist(str(ov.current_period_end ?? ov.renews_at, "") || null)}</span>
            <span><span className="block text-xs text-faint">Answers used</span>
              <span className="tnum">{numIN(num(ov.queries_used ?? ov.answers_used))}{num(ov.queries_limit ?? ov.answers_limit) != null ? ` / ${numIN(num(ov.queries_limit ?? ov.answers_limit))}` : ""}</span></span>
            <span><span className="block text-xs text-faint">Documents</span>
              <span className="tnum">{numIN(num(ov.documents_used))}{num(ov.documents_limit) != null ? ` / ${numIN(num(ov.documents_limit))}` : ""}</span></span>
          </div>
        )}
      </Sheet>

      <h2 className="mb-3 text-base font-semibold">Plans</h2>
      {plans.error && <ErrorBox message={plans.error} onRetry={plans.reload} />}
      {plans.loading && !plans.data && <Skeleton rows={2} />}
      {plans.data?.length === 0 && <p className="text-sm text-faint">No plans returned by the API yet.</p>}
      <div className="grid gap-4 md:grid-cols-3">
        {(plans.data ?? []).map((p) => {
          const price = planPrice(p);
          const gst = price != null ? Math.round(price * 0.18) : null;
          const isCurrent = currentPlanId !== "" && currentPlanId === p.id;
          return (
            <Sheet key={p.id} className={`p-6 ${isCurrent ? "border-ink bg-draft" : ""}`}>
              {isCurrent && <Stamp tone="verified">Current plan</Stamp>}
              <h3 className="mt-1 text-lg">{p.name}</h3>
              <p className="tnum mt-2 text-3xl font-semibold tracking-tight">{inr(price)}
                <span className="ml-2 text-sm font-normal text-faint">/ month excl. GST</span></p>
              {price != null && <p className="tnum mt-1 text-xs text-faint">{inr(price)} + {inr(gst)} GST (18%) = {inr(price + (gst ?? 0))} payable</p>}
              {Array.isArray(p.features) && (
                <ul className="mt-4 space-y-2 text-sm text-faint">
                  {p.features.map((f) => <li key={String(f)} className="flex gap-2"><span className="text-ink">✓</span>{String(f)}</li>)}
                </ul>
              )}
              {p.limits && typeof p.limits === "object" && (
                <ul className="mt-4 space-y-1.5 text-sm text-faint">
                  {Object.entries(p.limits).map(([k, v]) => <li key={k} className="flex justify-between"><span>{titleCase(k)}</span><span className="tnum font-medium text-ink">{numIN(num(v))}</span></li>)}
                </ul>
              )}
              <Button className="mt-6 w-full" variant={isCurrent ? "ghost" : "primary"} disabled={isCurrent || paying !== null}
                onClick={() => checkout(p)}>
                {isCurrent ? "Active" : paying === p.id ? "Opening Razorpay…" : `Pay with Razorpay`}
              </Button>
            </Sheet>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-faint">Sandbox note: if the API is configured with Razorpay test keys, use Razorpay test UPI/card details — no real money moves.</p>

      <div className="mt-8 grid gap-4 xl:grid-cols-[1fr_380px]">
        <section>
          <h2 className="mb-3 text-base font-semibold">GST invoices</h2>
          {invoices.error && <ErrorBox message={invoices.error} onRetry={invoices.reload} />}
          {invoices.loading && !invoices.data && <Skeleton rows={3} />}
          {invoices.data?.length === 0 && <p className="text-sm text-faint">No invoices yet. Your first paid plan will generate one here.</p>}
          {(invoices.data?.length ?? 0) > 0 && (
            <Ledger head={["Invoice", "Period", "Amount", "GST", "Status", "Issued"]}>
              {(invoices.data ?? []).map((inv) => (
                <tr key={inv.id} className="hover:bg-draft">
                  <td className="mono px-4 py-3 text-xs">{str(inv.number, inv.id)}</td>
                  <td className="px-4 py-3 text-faint">{str(inv.period)}</td>
                  <td className="tnum px-4 py-3 font-medium">{inr(num(inv.total_inr ?? inv.amount_inr))}</td>
                  <td className="tnum px-4 py-3 text-faint">{inr(num(inv.gst_inr))}</td>
                  <td className="px-4 py-3"><StatusStamp status={inv.status} /></td>
                  <td className="px-4 py-3 text-faint">{ist(inv.created_at)}</td>
                </tr>
              ))}
            </Ledger>
          )}
        </section>
        <BillingProfile data={profile.data} error={profile.error} reload={profile.reload}
          onSaved={() => setNotice("Billing profile saved. It will appear on your next GST invoice.")} onError={setError} />
      </div>
    </div>
  );
}

function BillingProfile({ data, error, reload, onSaved, onError }:
  { data: Rec | null; error: string | null; reload: () => void; onSaved: () => void; onError: (m: string) => void }) {
  const [form, setForm] = useState<Rec | null>(null);
  const [busy, setBusy] = useState(false);
  const v = form ?? data ?? {};
  const set = (k: string, val: string) => setForm({ ...v, [k]: val });
  return (
    <Sheet className="h-fit p-5">
      <h2 className="text-base">Billing profile</h2>
      <p className="mt-1 text-xs text-faint">Used on GST invoices. GSTIN is optional for individuals.</p>
      {error && <div className="mt-3"><ErrorBox message={error} onRetry={reload} /></div>}
      <form className="mt-4 space-y-3" onSubmit={async (e: FormEvent) => {
        e.preventDefault(); setBusy(true);
        try {
          await put("/billing/profile", {
            legal_name: str(v.legal_name ?? v.name, ""), gstin: str(v.gstin, "") || undefined,
            state: str(v.state, "") || undefined, address: str(v.address, "") || undefined,
            billing_email: str(v.billing_email ?? v.email, "") || undefined,
          });
          onSaved();
        } catch (err) { onError(errMsg(err)); } finally { setBusy(false); }
      }}>
        <Field label="Legal name"><Input required value={str(v.legal_name ?? v.name, "")} onChange={(e) => set("legal_name", e.target.value)} placeholder="Sharma Legal LLP" /></Field>
        <Field label="GSTIN (optional)"><Input value={str(v.gstin, "")} onChange={(e) => set("gstin", e.target.value.toUpperCase())} placeholder="27ABCDE1234F1Z5" className="mono" maxLength={15} /></Field>
        <Field label="State (place of supply)">
          <Select value={str(v.state, "")} onChange={(e) => set("state", e.target.value)}>
            <option value="">Select state</option>
            {["Andhra Pradesh","Delhi","Gujarat","Haryana","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Punjab","Rajasthan","Tamil Nadu","Telangana","Uttar Pradesh","West Bengal","Other"].map((s) =>
              <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Billing email"><Input type="email" value={str(v.billing_email ?? v.email, "")} onChange={(e) => set("billing_email", e.target.value)} placeholder="accounts@company.in" /></Field>
        <Field label="Address"><Input value={str(v.address, "")} onChange={(e) => set("address", e.target.value)} placeholder="City, PIN code" /></Field>
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Saving…" : "Save billing profile"}</Button>
      </form>
    </Sheet>
  );
}
