"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { errMsg, post } from "@/lib/api";
import { Button, Card, ErrorBox, Field, Input, Pill } from "./ui";

interface AuthResponse { mfa_required?: boolean; mfa_challenge_id?: string; challenge_id?: string; mfa_token?: string; [k: string]: unknown }

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/app";
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<AuthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      if (challenge) {
        await post("/auth/mfa/verify", {
          code: code.trim(),
          challenge_id: challenge.challenge_id ?? challenge.mfa_challenge_id,
          mfa_token: challenge.mfa_token,
        });
      } else if (mode === "register") {
        const res = await post<AuthResponse>("/auth/register", {
          name: name.trim(), email: email.trim(), password,
          ...(org.trim() ? { organization_name: org.trim() } : {}),
        });
        if (res?.mfa_required) { setChallenge(res); setBusy(false); return; }
      } else {
        const res = await post<AuthResponse>("/auth/login", { email: email.trim(), password });
        if (res?.mfa_required) { setChallenge(res); setBusy(false); return; }
      }
      router.replace(next.startsWith("/") ? next : "/app");
      router.refresh();
    } catch (err) { setError(errMsg(err)); setBusy(false); }
  }

  return (
    <div className="paper flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center bg-ink font-semibold text-surface">C</span>
          <span className="display uppercase">CiteVault AI</span><Pill tone="ochre">Sandbox</Pill>
        </Link>
        <Card className="hard p-6 sm:p-8">
          <h1 className="display text-2xl uppercase">{challenge ? "Two-factor check" : mode === "login" ? "Sign in to your vault" : "Create your vault"}</h1>
          <p className="mt-1 text-sm text-muted">
            {challenge ? "Enter the 6-digit code from your authenticator app."
              : mode === "login" ? "Demo: demo@citevault.dev / citevault-demo (sandbox data)."
              : "Your first collection takes under a minute to set up."}
          </p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && <ErrorBox message={error} />}
            {challenge ? (
              <Field label="Authenticator code">
                <Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
                  value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="mono tracking-[0.3em]" />
              </Field>
            ) : (
              <>
                {mode === "register" && <>
                  <Field label="Your name"><Input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Sharma" /></Field>
                  <Field label="Organisation (optional)"><Input autoComplete="organization" value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Sharma Legal LLP" /></Field>
                </>}
                <Field label="Work email"><Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.in" /></Field>
                <Field label="Password">
                  <Input type="password" required minLength={mode === "register" ? 8 : 1}
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
                </Field>
              </>
            )}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Please wait…" : challenge ? "Verify and sign in" : mode === "login" ? "Sign in" : "Create account"}
            </Button>
          </form>
          <p className="mt-5 text-center text-sm text-muted">
            {mode === "login"
              ? <>New to CiteVault? <Link href="/register" className="font-medium text-signal">Create an account</Link></>
              : <>Already have a vault? <Link href="/login" className="font-medium text-signal">Sign in</Link></>}
          </p>
        </Card>
        <p className="mt-4 text-center text-xs text-muted">Session cookies are HttpOnly and first-party. No token is stored in your browser.</p>
      </div>
    </div>
  );
}
