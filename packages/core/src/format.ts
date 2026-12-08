import type { Amount } from "./nutrients";

const nf = (d: number) =>
  new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Arredonda só na exibição. Os cálculos internos usam precisão total. */
export function fmt(n: number | null | undefined, decimals = 0): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return nf(decimals).format(n);
}

export function fmtAmount(a: Amount, decimals = 0, unit = ""): string {
  if (a.value === null) return "desconhecido";
  const s = fmt(a.value, decimals) + (unit ? ` ${unit}` : "");
  if (!a.complete) return `≥ ${s}*`;
  if (a.trace && a.value === 0) return "traço";
  return s;
}

export function fmtSigned(n: number | null, decimals = 0, unit = ""): string {
  if (n === null) return "—";
  const r = Number(n.toFixed(decimals));
  const sign = r > 0 ? "+" : r < 0 ? "−" : "";
  return `${sign}${fmt(Math.abs(n), decimals)}${unit ? ` ${unit}` : ""}`;
}
