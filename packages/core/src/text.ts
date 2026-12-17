/** Normaliza texto para busca: minúsculas, sem acentos, espaços simples. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%\s,.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sinônimos regionais e comuns. Edite aqui para ampliar a busca. */
export const SYNONYMS: string[][] = [
  ["mandioca", "aipim", "macaxeira"],
  ["frango", "galinha"],
  ["abobora", "jerimum"],
  ["batata", "batata inglesa"],
  ["carne", "bife", "boi", "bovina"],
  ["feijao", "feijão"],
  ["pao", "pão"],
  ["tangerina", "mexerica", "bergamota"],
  ["maracuja"],
  ["requeijao", "requeijão"],
  ["iogurte", "yogurt"],
  ["whey", "proteina do soro do leite", "soro de leite"],
  ["macarrao", "massa", "espaguete"],
  ["cuscuz", "flocao", "farinha de milho"],
  ["batata doce", "batata-doce"],
  ["aveia", "flocos de aveia"],
];

export function expandQuery(q: string): string[] {
  const n = normalize(q);
  const out = new Set([n]);
  for (const group of SYNONYMS) {
    const g = group.map(normalize);
    for (const term of g) if (n.includes(term)) for (const alt of g) out.add(n.replace(term, alt));
  }
  return [...out];
}

/** Palavras do texto, separando números de letras ("030gr" → "030", "gr"; "050,50kcal" → "050", "50", "kcal"). */
function tokens(text: string): string[] {
  return normalize(text).split(/[^a-z0-9%]+/).flatMap((t) => t.match(/[0-9]+|[a-z%]+/g) ?? []).filter(Boolean);
}
/**
 * Retorna true se todas as palavras da busca (ou de um sinônimo) aparecem no texto, em qualquer ordem e posição.
 * Número precisa bater inteiro (50 acha "050" e "50gr", mas não "150"); palavra acha o começo de outra
 * ("prot" acha "proteina") ou o meio, a partir de 4 letras (Jorge, 16/12: a busca só pegava a 1ª palavra).
 */
const tokenHit = (t: string, w: string) => /^[0-9]+$/.test(w)
  ? /^[0-9]+$/.test(t) && Number(t) === Number(w)
  : t.startsWith(w) || (w.length >= 4 && t.includes(w));

export function matchesQuery(text: string, query: string): boolean {
  return queryRank(text, query) !== null;
}

/**
 * Nota da busca (menor = melhor) ou null quando não bate. Todas as palavras precisam aparecer.
 * Jorge (17/12): primeiro as que têm as palavras EM SEQUÊNCIA, na ordem digitada ("pão 2" acha "pão 2 / prot"
 * antes de "pão 1 / ... 2"), e quanto mais cedo no nome, melhor; depois na mesma ordem com algo no meio; depois em qualquer ordem.
 */
export function queryRank(text: string, query: string): number | null {
  if (!query.trim()) return 0;
  const hay = tokens(text);
  let best: number | null = null;
  for (const q of expandQuery(query)) {
    const words = tokens(q);
    if (!words.length || !words.every((w) => hay.some((t) => tokenHit(t, w)))) continue;
    let score = 2000;
    for (let i = 0; i + words.length <= hay.length; i++) {
      if (words.every((w, j) => tokenHit(hay[i + j], w))) { score = i; break; }
    }
    if (score === 2000) {
      let pos = 0, ok = true, first = -1;
      for (const w of words) { while (pos < hay.length && !tokenHit(hay[pos], w)) pos++; if (pos >= hay.length) { ok = false; break; } if (first < 0) first = pos; pos++; }
      if (ok) score = 1000 + first;
    }
    if (best === null || score < best) best = score;
  }
  return best;
}

export function uid(prefix = ""): string {
  const r =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix + r.replace(/-/g, "").slice(0, 16);
}
