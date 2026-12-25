export default function Loading() {
  return <div className="paper min-h-screen px-4 py-16"><div className="mx-auto max-w-4xl space-y-3" aria-busy="true" aria-label="Loading">
    <div className="cv-skeleton h-10 w-64" /><div className="cv-skeleton h-40" /><div className="cv-skeleton h-40" />
  </div></div>;
}
