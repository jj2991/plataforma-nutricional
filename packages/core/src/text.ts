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

/** Retorna true se todas as palavras da busca (ou de um sinônimo) aparecem no texto. */
export function matchesQuery(text: string, query: string): boolean {
  const hay = normalize(text);
  if (!query.trim()) return true;
  return expandQuery(query).some((q) => q.split(" ").every((w) => hay.includes(w)));
}

export function uid(prefix = ""): string {
  const r =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix + r.replace(/-/g, "").slice(0, 16);
}
