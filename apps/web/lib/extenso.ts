/** Valor em reais por extenso (para o recibo): 250,50 → "duzentos e cinquenta reais e cinquenta centavos". */
const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ate999(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100;
  const parts: string[] = [];
  if (c) parts.push(CEM[c]);
  if (r < 20) { if (r) parts.push(UN[r]); }
  else { parts.push(DEZ[Math.floor(r / 10)] + (r % 10 ? ` e ${UN[r % 10]}` : "")); }
  return parts.join(" e ");
}

function inteiro(n: number): string {
  if (n === 0) return "zero";
  const grupos: [number, string, string][] = [[1e9, "bilhão", "bilhões"], [1e6, "milhão", "milhões"], [1e3, "mil", "mil"]];
  const partes: { txt: string; v: number }[] = [];
  let resto = n;
  for (const [base, sing, plur] of grupos) {
    const q = Math.floor(resto / base);
    if (q) { partes.push({ txt: base === 1e3 && q === 1 ? "mil" : `${ate999(q)} ${q === 1 ? sing : plur}`, v: q * base }); resto %= base; }
  }
  if (resto) partes.push({ txt: ate999(resto), v: resto });
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: mil e duzentos, mil e cinquenta)
  return partes.map((p, i) => {
    if (i === 0) return p.txt;
    const last = i === partes.length - 1;
    return (last && (p.v < 100 || p.v % 100 === 0) ? " e " : ", ").concat(p.txt);
  }).join("").replace(/, /g, " ");
}

export function reaisPorExtenso(cents: number): string {
  const c = Math.round(Math.abs(cents));
  const r = Math.floor(c / 100), ct = c % 100;
  const parts: string[] = [];
  if (r) {
    const t = inteiro(r);
    const de = r >= 1e6 && r % 1e6 === 0 ? " de" : "";
    parts.push(`${t}${de} ${r === 1 ? "real" : "reais"}`);
  }
  if (ct) parts.push(`${ate999(ct)} ${ct === 1 ? "centavo" : "centavos"}`);
  return parts.length ? parts.join(" e ") : "zero real";
}
