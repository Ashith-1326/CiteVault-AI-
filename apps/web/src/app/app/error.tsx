"use client";
import { useEffect } from "react";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <div className="paper flex min-h-screen items-center justify-center px-4">
    <div className="w-full max-w-md border border-line bg-surface p-8 text-center">
      <h1 className="text-xl">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">The page hit an unexpected error. Your vault data is unaffected.</p>
      <button onClick={reset} className="mt-5 bg-signal px-4 py-2 text-sm font-medium text-surface">Try again</button>
    </div></div>;
}
