export const fmt0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
export const fmt1 = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

export function kwToPs(kw) {
  const num = Number(kw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 1.3596);
}
