import Link from "next/link";
export default function NotFound() {
  return <div className="paper flex min-h-screen items-center justify-center px-4">
    <div className="w-full max-w-md border border-line bg-surface p-8 text-center">
      <p className="mono text-sm text-signal">404</p>
      <h1 className="mt-2 text-xl">No passage found for this page</h1>
      <p className="mt-2 text-sm text-muted">Like a good citation engine, we would rather abstain than invent a page.</p>
      <Link href="/" className="mt-5 inline-block bg-signal px-4 py-2 text-sm font-medium text-surface">Back to home</Link>
    </div></div>;
}
