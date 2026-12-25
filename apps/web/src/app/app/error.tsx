"use client";
import { useEffect } from "react";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <div className="mesh flex min-h-screen items-center justify-center px-4">
    <div className="w-full max-w-md rounded-2xl border border-line bg-card p-8 text-center">
      <h1 className="text-xl">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">The page hit an unexpected error. Your vault data is unaffected.</p>
      <button onClick={reset} className="mt-5 rounded-lg bg-cobalt px-4 py-2 text-sm font-medium text-white">Try again</button>
    </div></div>;
}
