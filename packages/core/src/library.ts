/** Biblioteca de refeições: modelos, versões imutáveis, comparação de versões parecidas. */
import { computeItems } from "./engine";
import { normalize, queryRank, uid } from "./text";
import type { MealItem } from "./items";
import type { MealCategory } from "./plan";
import type { Totals } from "./nutrients";

export interface MealTemplateVersion {
  id: string;
  templateId: string;
  versionNumber: number;
  items: MealItem[];
  createdAt: string;
}

export interface MealTemplateSummary {
  id: string;
  name: string;
  category: MealCategory;
  tags: string[];
  favorite: boolean;
  archived: boolean;
  groupName?: string | null; // agrupamento opcional de versões ("Almoço arroz/feijão/frango")
  notes?: string | null;
  preparation?: string | null;
  currentVersion: MealTemplateVersion;
}

export interface LibraryFilter {
  query?: string;
  category?: MealCategory | "";
  favoritesOnly?: boolean;
  tags?: string[];
  includeArchived?: boolean;
}

/**
 * Busca só pelo NOME da refeição (Jorge, 17/12), sem acentos e com sinônimos: todas as palavras precisam aparecer.
 * Com busca, ordena pelas que têm as palavras em sequência na ordem digitada e mais cedo no nome.
 */
export function filterLibrary<T extends MealTemplateSummary>(list: T[], f: LibraryFilter): T[] {
  const ranked: { t: T; r: number; i: number }[] = [];
  list.forEach((t, i) => {
    if (!f.includeArchived && t.archived) return;
    if (f.category && t.category !== f.category) return;
    if (f.favoritesOnly && !t.favorite) return;
    if (f.tags?.length && !f.tags.every((tag) => t.tags.map(normalize).includes(normalize(tag)))) return;
    const r = f.query?.trim() ? queryRank(t.name, f.query) : 0;
    if (r === null) return;
    ranked.push({ t, r, i });
  });
  return ranked.sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.t);
}

export function templateTotals(t: { currentVersion: { items: MealItem[] } }): Totals {
  return computeItems(t.currentVersion.items);
}

/** Itens principais (maior massa primeiro) para o cartão da biblioteca. */
export function mainItems(items: MealItem[], n = 4): MealItem[] {
  return [...items].sort((a, b) => b.quantity - a.quantity).slice(0, n);
}

export interface QuantityDiff {
  foodName: string;
  a: string | null; // quantidade em A
  b: string | null; // quantidade em B
  same: boolean;
}

function qty(i: MealItem) {
  return `${i.quantity}${i.unit === "g" || i.unit === "ml" ? " " + i.unit : " " + (i.measure?.label ?? i.unit)}`;
}

/** Diferenças de quantidade entre duas refeições (mostra o que mudou e o que ficou igual). */
export function diffItems(a: MealItem[], b: MealItem[]): QuantityDiff[] {
  const key = (i: MealItem) => i.food.foodId;
  const map = new Map<string, QuantityDiff>();
  for (const i of a) map.set(key(i), { foodName: i.food.name, a: qty(i), b: null, same: false });
  for (const i of b) {
    const d = map.get(key(i));
    if (d) {
      d.b = qty(i);
      d.same = d.a === d.b;
    } else map.set(key(i), { foodName: i.food.name, a: null, b: qty(i), same: false });
  }
  return [...map.values()];
}

/** Nomes "parecidos": mesmo grupo, ou mesmo nome após remover o sufixo de opção (A, B, 1, 2, P/M/G). */
export function similarityKey(t: Pick<MealTemplateSummary, "name" | "groupName">): string {
  if (t.groupName) return "g:" + normalize(t.groupName);
  // remove marcadores de opção/versão (A, B, 1, 2, P/M/G, "opção", "versão") e conectivos de uma letra
  const tokens = normalize(t.name)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && w.length > 1 && !/^\d+$/.test(w) && !["opcao", "opc", "versao", "gg", "pp"].includes(w) && !/^v\d+$/.test(w));
  return "n:" + tokens.join(" ");
}

export function siblings<T extends MealTemplateSummary>(t: T, all: T[]): T[] {
  const k = similarityKey(t);
  return all.filter((o) => o.id !== t.id && !o.archived && similarityKey(o) === k);
}

/** Duplicar: copia itens com novos ids; quantidades ficam independentes. Multiplicador é opcional. */
export function duplicateItems(items: MealItem[], multiplier = 1): MealItem[] {
  return items.map((i) => ({
    ...structuredClone(i),
    id: uid("it_"),
    quantity: roundQty(i.quantity * multiplier),
  }));
}

function roundQty(q: number) {
  return Math.round(q * 100) / 100;
}
