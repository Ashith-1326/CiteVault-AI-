import Link from "next/link";
export default function NotFound() {
  return <div className="mesh flex min-h-screen items-center justify-center px-4">
    <div className="w-full max-w-md rounded-2xl border border-line bg-card p-8 text-center">
      <p className="mono text-sm text-cobalt">404</p>
      <h1 className="mt-2 text-xl">No passage found for this page</h1>
      <p className="mt-2 text-sm text-muted">Like a good citation engine, we would rather abstain than invent a page.</p>
      <Link href="/" className="mt-5 inline-block rounded-lg bg-cobalt px-4 py-2 text-sm font-medium text-white">Back to home</Link>
    </div></div>;
}
