/**
 * Operações do editor de dieta. Todas são puras: recebem o documento e devolvem
 * um novo documento. Assim o "desfazer" é só voltar ao documento anterior e o
 * motor recalcula tudo a partir dos itens.
 */
import { uid } from "./text";
import type { MealItem } from "./items";
import type { MealTemplateVersion } from "./library";
import {
  MEAL_CATEGORIES,
  sortSlots,
  referenceOption,
  type DayPlan,
  type MealCategory,
  type MealOption,
  type MealSlot,
  type PlanDocument,
} from "./plan";

const clone = <T>(x: T): T => structuredClone(x);

function mapDay(doc: PlanDocument, dayId: string, fn: (d: DayPlan) => DayPlan): PlanDocument {
  if (!doc.days.some((d) => d.id === dayId)) throw new Error("Dia não encontrado");
  return { ...doc, days: doc.days.map((d) => (d.id === dayId ? fn(d) : d)) };
}
function mapSlot(doc: PlanDocument, dayId: string, slotId: string, fn: (s: MealSlot) => MealSlot): PlanDocument {
  return mapDay(doc, dayId, (d) => {
    if (!d.slots.some((s) => s.id === slotId)) throw new Error("Horário não encontrado");
    return { ...d, slots: d.slots.map((s) => (s.id === slotId ? fn(s) : s)) };
  });
}
function mapOption(
  doc: PlanDocument,
  dayId: string,
  slotId: string,
  optionId: string,
  fn: (o: MealOption) => MealOption,
): PlanDocument {
  return mapSlot(doc, dayId, slotId, (s) => {
    if (!s.options.some((o) => o.id === optionId)) throw new Error("Opção não encontrada");
    return { ...s, options: s.options.map((o) => (o.id === optionId ? fn(o) : o)) };
  });
}

/** Cria uma opção a partir de uma versão da biblioteca: COPIA a composição (snapshot). */
export function optionFromTemplate(name: string, v: MealTemplateVersion): MealOption {
  return {
    id: uid("op_"),
    name,
    items: clone(v.items).map((i) => ({ ...i, id: uid("it_") })),
    origin: { templateId: v.templateId, versionId: v.id, versionNumber: v.versionNumber, templateName: name },
    modified: false,
  };
}

export function addDay(doc: PlanDocument, name: string, weekdays: number[] = []): { doc: PlanDocument; dayId: string } {
  const day: DayPlan = { id: uid("d_"), name, weekdays, slots: [] };
  return { doc: { ...doc, days: [...doc.days, day] }, dayId: day.id };
}

export function renameDay(doc: PlanDocument, dayId: string, name: string, weekdays?: number[]): PlanDocument {
  return mapDay(doc, dayId, (d) => ({ ...d, name, weekdays: weekdays ?? d.weekdays }));
}

/** Copia um dia inteiro (novos ids) para adaptar: ex.: "Treino" → "Descanso". */
export function copyDay(doc: PlanDocument, dayId: string, name: string): { doc: PlanDocument; dayId: string } {
  const src = doc.days.find((d) => d.id === dayId);
  if (!src) throw new Error("Dia não encontrado");
  const day = reId({ ...clone(src), name, weekdays: [] });
  return { doc: { ...doc, days: [...doc.days, day] }, dayId: day.id };
}

export function removeDay(doc: PlanDocument, dayId: string): PlanDocument {
  return { ...doc, days: doc.days.filter((d) => d.id !== dayId) };
}

export function addSlot(
  doc: PlanDocument,
  dayId: string,
  category: MealCategory,
  time: string,
  label: string = MEAL_CATEGORIES[category],
): { doc: PlanDocument; slotId: string } {
  const slot: MealSlot = { id: uid("s_"), label, category, time, options: [], referenceOptionId: null, createdAt: Date.now() };
  return {
    doc: mapDay(doc, dayId, (d) => ({ ...d, slots: sortByTime([...d.slots, slot]) })),
    slotId: slot.id,
  };
}

export function updateSlot(
  doc: PlanDocument,
  dayId: string,
  slotId: string,
  patch: Partial<Pick<MealSlot, "label" | "time" | "notes" | "category">>,
): PlanDocument {
  const out = mapSlot(doc, dayId, slotId, (s) => ({ ...s, ...patch }));
  return patch.time !== undefined ? mapDay(out, dayId, (d) => ({ ...d, slots: sortByTime(d.slots) })) : out;
}

/**
 * Adicionar refeição salva ao horário. Se o horário está vazio, ela vira a opção
 * principal. Se já existe principal, SUBSTITUI (use offerAlternative para manter as duas).
 */
export function setMealFromTemplate(
  doc: PlanDocument,
  dayId: string,
  slotId: string,
  name: string,
  v: MealTemplateVersion,
): PlanDocument {
  const opt = optionFromTemplate(name, v);
  return replaceReference(doc, dayId, slotId, opt);
}

/** "Trocar refeição": substitui a opção principal. A contribuição antiga sai inteira. */
export function replaceReference(doc: PlanDocument, dayId: string, slotId: string, opt: MealOption): PlanDocument {
  return mapSlot(doc, dayId, slotId, (s) => {
    const ref = referenceOption(s);
    if (!ref) return { ...s, options: [opt], referenceOptionId: opt.id };
    return { ...s, options: s.options.map((o) => (o.id === ref.id ? opt : o)), referenceOptionId: opt.id };
  });
}

/** "Oferecer alternativa ao paciente": mantém a principal e acrescenta outra opção (não soma). */
export function offerAlternative(doc: PlanDocument, dayId: string, slotId: string, opt: MealOption): PlanDocument {
  return mapSlot(doc, dayId, slotId, (s) => ({
    ...s,
    options: [...s.options, opt],
    referenceOptionId: s.referenceOptionId ?? opt.id,
  }));
}

/** Define qual opção é a referência para o total do dia. */
export function setReferenceOption(doc: PlanDocument, dayId: string, slotId: string, optionId: string): PlanDocument {
  return mapSlot(doc, dayId, slotId, (s) => {
    if (!s.options.some((o) => o.id === optionId)) throw new Error("Opção não encontrada");
    return { ...s, referenceOptionId: optionId };
  });
}

export function removeOption(doc: PlanDocument, dayId: string, slotId: string, optionId: string): PlanDocument {
  return mapSlot(doc, dayId, slotId, (s) => {
    const options = s.options.filter((o) => o.id !== optionId);
    const ref = s.referenceOptionId === optionId ? options[0]?.id ?? null : s.referenceOptionId;
    return { ...s, options, referenceOptionId: ref };
  });
}

export function setItemQuantity(
  doc: PlanDocument,
  dayId: string,
  slotId: string,
  optionId: string,
  itemId: string,
  quantity: number,
  unit?: MealItem["unit"],
  measure?: MealItem["measure"],
): PlanDocument {
  if (!(quantity > 0)) throw new Error("Quantidade deve ser maior que zero");
  return mapOption(doc, dayId, slotId, optionId, (o) => {
    if (!o.items.some((i) => i.id === itemId)) throw new Error("Item não encontrado");
    return {
      ...o,
      modified: true,
      items: o.items.map((i) =>
        i.id === itemId ? { ...i, quantity, unit: unit ?? i.unit, measure: measure === undefined ? i.measure : measure } : i,
      ),
    };
  });
}

export function replaceItem(
  doc: PlanDocument,
  dayId: string,
  slotId: string,
  optionId: string,
  itemId: string,
  item: Omit<MealItem, "id">,
): PlanDocument {
  return mapOption(doc, dayId, slotId, optionId, (o) => ({
    ...o,
    modified: true,
    items: o.items.map((i) => (i.id === itemId ? { ...clone(item), id: uid("it_") } : i)),
  }));
}

export function addItem(doc: PlanDocument, dayId: string, slotId: string, optionId: string, item: Omit<MealItem, "id">): PlanDocument {
  return mapOption(doc, dayId, slotId, optionId, (o) => ({
    ...o,
    modified: true,
    items: [...o.items, { ...clone(item), id: uid("it_") }],
  }));
}

export function removeItem(doc: PlanDocument, dayId: string, slotId: string, optionId: string, itemId: string): PlanDocument {
  return mapOption(doc, dayId, slotId, optionId, (o) => ({
    ...o,
    modified: true,
    items: o.items.filter((i) => i.id !== itemId),
  }));
}

/** Refeição avulsa montada na consulta (sem modelo da biblioteca). */
/** Troca todos os itens de uma opção (popup "Editar refeição" do plano). */
export function setOptionItems(doc: PlanDocument, dayId: string, slotId: string, optionId: string, items: MealItem[], name?: string): PlanDocument {
  return mapOption(doc, dayId, slotId, optionId, (o) => ({ ...o, name: name ?? o.name, modified: o.origin ? true : o.modified, items: clone(items) }));
}

/** Altera a descrição para o paciente de um item. */
export function setItemNote(doc: PlanDocument, dayId: string, slotId: string, optionId: string, itemId: string, note: string | null): PlanDocument {
  return mapOption(doc, dayId, slotId, optionId, (o) => ({ ...o, modified: true, items: o.items.map((i) => (i.id === itemId ? { ...i, note } : i)) }));
}

export function newAdHocOption(name: string, items: Omit<MealItem, "id">[] = []): MealOption {
  return { id: uid("op_"), name, items: items.map((i) => ({ ...clone(i), id: uid("it_") })), origin: null, modified: false };
}

export function renameOption(doc: PlanDocument, dayId: string, slotId: string, optionId: string, name: string): PlanDocument {
  return mapOption(doc, dayId, slotId, optionId, (o) => ({ ...o, name }));
}

export function duplicateSlot(doc: PlanDocument, dayId: string, slotId: string): { doc: PlanDocument; slotId: string } {
  let newId = "";
  const out = mapDay(doc, dayId, (d) => {
    const s = d.slots.find((x) => x.id === slotId);
    if (!s) throw new Error("Horário não encontrado");
    const copy = reIdSlot(clone(s));
    newId = copy.id;
    copy.label = `${s.label} (cópia)`;
    copy.createdAt = Date.now();
    const idx = d.slots.indexOf(s);
    const slots = [...d.slots];
    slots.splice(idx + 1, 0, copy);
    // sem horário: a cópia é a mais nova, vai para o fim das refeições sem horário
    return { ...d, slots: copy.time.trim() ? slots : sortByTime(slots) };
  });
  return { doc: out, slotId: newId };
}

/** Move o horário para outro dia (ou reordena no mesmo dia, mudando o horário). */
export function moveSlot(doc: PlanDocument, fromDayId: string, slotId: string, toDayId: string, newTime?: string): PlanDocument {
  const from = doc.days.find((d) => d.id === fromDayId);
  const slot = from?.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("Horário não encontrado");
  const moved = { ...slot, time: newTime ?? slot.time };
  let out = mapDay(doc, fromDayId, (d) => ({ ...d, slots: d.slots.filter((s) => s.id !== slotId) }));
  out = mapDay(out, toDayId, (d) => ({ ...d, slots: sortByTime([...d.slots, moved]) }));
  return out;
}

export function removeSlot(doc: PlanDocument, dayId: string, slotId: string): PlanDocument {
  return mapDay(doc, dayId, (d) => ({ ...d, slots: d.slots.filter((s) => s.id !== slotId) }));
}

function sortByTime(slots: MealSlot[]) {
  return sortSlots(slots);
}
function reIdSlot(s: MealSlot): MealSlot {
  const map = new Map<string, string>();
  const options = s.options.map((o) => {
    const id = uid("op_");
    map.set(o.id, id);
    return { ...o, id, items: o.items.map((i) => ({ ...i, id: uid("it_") })) };
  });
  return { ...s, id: uid("s_"), options, referenceOptionId: s.referenceOptionId ? map.get(s.referenceOptionId) ?? null : null };
}
function reId(d: DayPlan): DayPlan {
  return { ...d, id: uid("d_"), slots: d.slots.map(reIdSlot) };
}

/** Cardápio da biblioteca → novo dia do plano (cópia com novos ids). */
export function appendDayFrom(doc: PlanDocument, src: DayPlan, name: string): { doc: PlanDocument; dayId: string } {
  const day = reId({ ...clone(src), name, weekdays: [] });
  return { doc: { ...doc, days: [...doc.days, day] }, dayId: day.id };
}

/** Cardápio da biblioteca → substitui as refeições de um dia do plano (mantém nome e dias da semana). */
export function replaceDaySlots(doc: PlanDocument, dayId: string, src: DayPlan): PlanDocument {
  return mapDay(doc, dayId, (d) => ({ ...d, slots: clone(src.slots).map(reIdSlot) }));
}

/** Copia um plano inteiro (plano anterior ou modelo de dia) com novos ids. */
export function clonePlan(doc: PlanDocument): PlanDocument {
  return { ...clone(doc), days: doc.days.map((d) => reId(clone(d))) };
}

/** Histórico simples para desfazer. Guarda os documentos anteriores. */
export interface History {
  past: PlanDocument[];
  present: PlanDocument;
  labels: string[];
}
export function historyInit(doc: PlanDocument): History {
  return { past: [], present: doc, labels: [] };
}
export function historyPush(h: History, next: PlanDocument, label: string, limit = 100): History {
  const past = [...h.past, h.present].slice(-limit);
  return { past, present: next, labels: [...h.labels, label].slice(-limit) };
}
export function historyUndo(h: History): History {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], labels: h.labels.slice(0, -1) };
}
