export const inr = (v: number | null | undefined, digits = 0) =>
  v == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
export const inrCost = (v: number | null | undefined) => (v == null ? "—" : inr(v, v < 1 ? 4 : 2));
export const numIN = (v: number | null | undefined) => (v == null ? "—" : new Intl.NumberFormat("en-IN").format(v));
export const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round((v <= 1 ? v * 100 : v) * 10) / 10}%`);
export const ms = (v: number | null | undefined) => (v == null ? "—" : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
export const ist = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(d) + " IST";
};
export const bytes = (v?: number | null) => {
  if (v == null) return "—";
  if (v < 1024) return `${v} B`;
  if (v < 1024 ** 2) return `${(v / 1024).toFixed(1)} KB`;
  return `${(v / 1024 ** 2).toFixed(1)} MB`;
};
export const titleCase = (s?: string | null) => (s ? s.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "—");
