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
export function matchesQuery(text: string, query: string): boolean {
  if (!query.trim()) return true;
  const hay = tokens(text);
  return expandQuery(query).some((q) => {
    const words = tokens(q);
    return words.length > 0 && words.every((w) => /^[0-9]+$/.test(w)
      ? hay.some((t) => /^[0-9]+$/.test(t) && Number(t) === Number(w))
      : hay.some((t) => t.startsWith(w) || (w.length >= 4 && t.includes(w))));
  });
}

export function uid(prefix = ""): string {
  const r =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix + r.replace(/-/g, "").slice(0, 16);
}
