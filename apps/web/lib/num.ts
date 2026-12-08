/**
 * Números digitados no padrão brasileiro: aceita vírgula ou ponto como decimal ("61,5" ou "61.5")
 * e ponto como milhar quando também há vírgula ("1.234,5"). Vazio ou inválido vira null.
 */
export function parseNum(s: string | number | null | undefined): number | null {
  if (s === null || s === undefined) return null;
  if (typeof s === "number") return Number.isFinite(s) ? s : null;
  let t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Número para dentro de um campo: vírgula decimal, sem separador de milhar. */
export function numToInput(n: number | null | undefined, maxDecimals = 3): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return String(Math.round(n * 10 ** maxDecimals) / 10 ** maxDecimals).replace(".", ",");
}
