"use client";
import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { api, del, errMsg, patch, post } from "@/lib/api";
import { ist, titleCase } from "@/lib/format";
import { asList, str, type ApiKey, type Me, type Member, type Rec } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import { Button, Card, ErrorBox, Field, Input, PageHead, Pill, Select, Skeleton, StatusPill, Table } from "@/components/ui";

const TABS = ["Members", "API keys", "Security (MFA)"] as const;

export default function SettingsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Members");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <PageHead title="Settings" sub="Workspace members, programmatic access and two-factor security." />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}
      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald/30 bg-emerald/5 px-4 py-3 text-sm text-emerald">{notice}</p>}
      <div className="mb-6 flex w-fit rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Settings sections">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`relative rounded-lg px-4 py-2 text-sm ${tab === t ? "font-medium text-cobalt" : "text-muted"}`}>
            {tab === t && <motion.span layoutId="settings-tab" className="absolute inset-0 rounded-lg bg-cobalt/10"
              transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative">{t}</span>
          </button>
        ))}
      </div>
      {tab === "Members" && <Members onNotice={setNotice} onError={setError} />}
      {tab === "API keys" && <ApiKeys onNotice={setNotice} onError={setError} />}
      {tab === "Security (MFA)" && <Mfa onNotice={setNotice} onError={setError} />}
    </div>
  );
}

function Members({ onNotice, onError }: { onNotice: (m: string) => void; onError: (m: string) => void }) {
  const members = useLoad(async () => asList<Member>(await api("/members"), "members"));
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("viewer");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className="text-base">Invite a member</h2>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e: FormEvent) => {
          e.preventDefault(); setBusy(true);
          try {
            await post("/members", { email: email.trim(), role });
            onNotice(`Invitation recorded for ${email.trim()} as ${role}. They join with that role once they accept.`);
            setEmail(""); await members.reload();
          } catch (err) { onError(errMsg(err)); } finally { setBusy(false); }
        }}>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.in" aria-label="Invitee email" className="max-w-xs" />
          <Select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" className="w-40">
            <option value="viewer">Viewer — can ask</option>
            <option value="editor">Editor — can add docs</option>
            <option value="admin">Admin</option>
            <option value="owner">Owner</option>
          </Select>
          <Button type="submit" disabled={busy}>{busy ? "Inviting…" : "Invite"}</Button>
        </form>
      </Card>
      {members.error && <ErrorBox message={members.error} onRetry={members.reload} />}
      {members.loading && !members.data && <Skeleton rows={3} />}
      {members.data?.length === 0 && <p className="text-sm text-muted">No members returned by the API.</p>}
      {(members.data?.length ?? 0) > 0 && (
        <Table head={["Member", "Role", "Status", ""]}>
          {(members.data ?? []).map((m) => (
            <tr key={m.id} className="hover:bg-canvas">
              <td className="px-4 py-3"><span className="block font-medium">{m.name || m.email}</span>
                <span className="block text-xs text-muted">{m.email}</span></td>
              <td className="px-4 py-3">
                <Select aria-label={`Role for ${m.email}`} className="w-36" value={m.role}
                  onChange={async (e) => {
                    try { await patch(`/members/${m.id}`, { role: e.target.value }); onNotice(`${m.email} is now ${e.target.value}.`); await members.reload(); }
                    catch (err) { onError(errMsg(err)); }
                  }}>
                  {["viewer", "editor", "admin", "owner"].map((r) => <option key={r} value={r}>{titleCase(r)}</option>)}
                </Select>
              </td>
              <td className="px-4 py-3"><StatusPill status={m.status ?? "active"} /></td>
              <td className="px-4 py-3 text-right">
                <button className="text-sm font-medium text-rose" onClick={() => {
                  if (confirm(`Remove ${m.email} from this workspace? Their collection access ends immediately.`))
                    void (async () => {
                      try { await del(`/members/${m.id}`); onNotice(`${m.email} removed.`); await members.reload(); }
                      catch (err) { onError(errMsg(err)); }
                    })();
                }}>Remove</button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <p className="text-xs text-muted">Collection-level access is separate: set it per collection under Knowledge → Access (ACL).</p>
    </div>
  );
}

function ApiKeys({ onNotice, onError }: { onNotice: (m: string) => void; onError: (m: string) => void }) {
  const keys = useLoad(async () => asList<ApiKey>(await api("/api-keys"), "api_keys", "keys"));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className="text-base">Create an API key</h2>
        <p className="mt-1 text-sm text-muted">Keys start with <span className="mono">cv_live_</span> and are shown once. Store them in a secret manager, never in code.</p>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e: FormEvent) => {
          e.preventDefault(); setBusy(true); setFresh(null);
          try {
            const res = await post<ApiKey>("/api-keys", { name: name.trim() });
            if (res.key) setFresh(res.key);
            else onNotice("Key created. The API did not return the secret value — if it is not shown here, revoke and recreate it.");
            setName(""); await keys.reload();
          } catch (err) { onError(errMsg(err)); } finally { setBusy(false); }
        }}>
          <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name — e.g. support-bot-prod" aria-label="API key name" className="max-w-xs" />
          <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create key"}</Button>
        </form>
        {fresh && (
          <div className="mt-4 rounded-xl border border-amber/40 bg-amber/5 p-4">
            <p className="text-sm font-semibold text-amber">Copy this key now — it will not be shown again.</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="mono break-all rounded-lg bg-card px-3 py-2 text-sm">{fresh}</code>
              <Button variant="ghost" onClick={async () => {
                try { await navigator.clipboard.writeText(fresh); onNotice("API key copied to clipboard."); }
                catch { onError("Clipboard unavailable — copy the key manually."); }
              }}>Copy</Button>
              <Button variant="ghost" onClick={() => setFresh(null)}>I have saved it</Button>
            </div>
          </div>
        )}
      </Card>
      {keys.error && <ErrorBox message={keys.error} onRetry={keys.reload} />}
      {keys.loading && !keys.data && <Skeleton rows={3} />}
      {keys.data?.length === 0 && <p className="text-sm text-muted">No API keys yet.</p>}
      {(keys.data?.length ?? 0) > 0 && (
        <Table head={["Name", "Key", "Created", "Last used", ""]}>
          {(keys.data ?? []).map((k) => (
            <tr key={k.id} className="hover:bg-canvas">
              <td className="px-4 py-3 font-medium">{k.name}</td>
              <td className="mono px-4 py-3 text-xs">{str(k.prefix, "cv_live_")}…{str(k.last4, "")}</td>
              <td className="px-4 py-3 text-muted">{ist(k.created_at)}</td>
              <td className="px-4 py-3 text-muted">{k.last_used_at ? ist(k.last_used_at) : "Never"}</td>
              <td className="px-4 py-3 text-right">
                <button className="text-sm font-medium text-rose" onClick={() => {
                  if (confirm(`Revoke key “${k.name}”? Anything using it stops working immediately.`))
                    void (async () => {
                      try { await del(`/api-keys/${k.id}`); onNotice(`Key “${k.name}” revoked.`); await keys.reload(); }
                      catch (err) { onError(errMsg(err)); }
                    })();
                }}>Revoke</button>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function Mfa({ onNotice, onError }: { onNotice: (m: string) => void; onError: (m: string) => void }) {
  const me = useLoad(async () => await api<Me>("/auth/me"));
  const [setup, setSetup] = useState<Rec | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = me.data?.mfa_enabled === true;
  const secret = setup ? str(setup.secret ?? setup.totp_secret, "") : "";
  const otpauth = setup ? str(setup.otpauth_url ?? setup.provisioning_uri, "") : "";
  return (
    <Card className="max-w-xl p-6">
      <div className="flex items-center gap-3">
        <h2 className="text-base">Two-factor authentication (TOTP)</h2>
        {me.data && (enabled ? <Pill tone="emerald">Enabled</Pill> : <Pill tone="amber">Not enabled</Pill>)}
      </div>
      <p className="mt-2 text-sm text-muted">
        Use any authenticator app (Google Authenticator, Authy, 1Password). Once enabled, sign-in asks for a 6-digit code after your password.
      </p>
      {me.error && <div className="mt-3"><ErrorBox message={me.error} onRetry={me.reload} /></div>}
      {!enabled && !setup && (
        <Button className="mt-4" disabled={busy} onClick={async () => {
          setBusy(true);
          try { setSetup(await post<Rec>("/auth/mfa/setup", {})); }
          catch (e) { onError(errMsg(e)); } finally { setBusy(false); }
        }}>{busy ? "Preparing…" : "Set up authenticator"}</Button>
      )}
      {setup && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl bg-canvas p-4 text-sm">
            <p className="font-medium">Add this secret to your authenticator app:</p>
            {secret && <p className="mono mt-2 break-all rounded-lg bg-card px-3 py-2">{secret}</p>}
            {otpauth && <p className="mono mt-2 break-all text-xs text-muted">{otpauth}</p>}
            {!secret && !otpauth && <p className="mt-2 text-rose">The API did not return a TOTP secret. Check the MFA setup endpoint and retry.</p>}
          </div>
          <form className="flex flex-wrap items-end gap-2" onSubmit={async (e: FormEvent) => {
            e.preventDefault(); setBusy(true);
            try {
              await post("/auth/mfa/enable", { code: code.trim() });
              setSetup(null); setCode("");
              onNotice("Two-factor authentication is on. Your next sign-in will ask for a code.");
              await me.reload();
            } catch (err) { onError(errMsg(err)); } finally { setBusy(false); }
          }}>
            <Field label="6-digit code from the app">
              <Input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="mono w-40 tracking-[0.3em]" />
            </Field>
            <Button type="submit" disabled={busy}>{busy ? "Verifying…" : "Verify and enable"}</Button>
          </form>
        </div>
      )}
      {enabled && (
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          if (!confirm("Turn off two-factor authentication? Your account will rely on the password alone.")) return;
          setBusy(true);
          try {
            await post("/auth/mfa/disable", { code: code.trim() });
            setCode(""); onNotice("Two-factor authentication turned off."); await me.reload();
          } catch (err) { onError(errMsg(err)); } finally { setBusy(false); }
        }}>
          <Field label="Current 6-digit code to disable">
            <Input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="mono w-40 tracking-[0.3em]" />
          </Field>
          <Button type="submit" variant="danger" disabled={busy}>{busy ? "Working…" : "Disable MFA"}</Button>
        </form>
      )}
    </Card>
  );
}
