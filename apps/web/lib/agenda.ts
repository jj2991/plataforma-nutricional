/** Tipos, cores e situações da agenda (compartilhado entre a Agenda, a ficha do paciente e o painel). */
import type { CSSProperties } from "react";
export type Kind = "consulta" | "previsao" | "livre" | "retorno" | "bloqueio";
export type Status = "agendada" | "confirmada" | "realizada" | "cancelada" | "faltou";

export interface Appt { id: string; patientId: string | null; kind: Kind; allDay: boolean; startsAt: string; endsAt: string; status: Status; modality: string; videoRoom: string | null; notes: string | null }
export interface Row { a: Appt; patientName: string | null }

/** Cores configuráveis (Configurações › Agenda): as classes ag-* leem as variáveis --ag-consulta/--ag-previsao/--ag-livre. */
export const KIND: Record<Kind, { label: string; block: string; chip: string; dot: string }> = {
  consulta: { label: "Consulta", block: "ag-block-consulta", chip: "ag-chip-consulta", dot: "ag-dot-consulta" },
  retorno: { label: "Consulta", block: "ag-block-consulta", chip: "ag-chip-consulta", dot: "ag-dot-consulta" },
  previsao: { label: "Previsão de retorno", block: "ag-block-previsao", chip: "ag-chip-previsao", dot: "ag-dot-previsao" },
  livre: { label: "Livre", block: "ag-block-livre", chip: "ag-chip-livre", dot: "ag-dot-livre" },
  bloqueio: { label: "Livre", block: "ag-block-livre", chip: "ag-chip-livre", dot: "ag-dot-livre" },
};

export interface AgendaSettings { startHour: number; endHour: number; days: number[]; colors: { consulta: string; previsao: string; livre: string } }
export const AGENDA_DEFAULTS: AgendaSettings = { startHour: 9, endHour: 21, days: [0, 1, 2, 3, 4, 5, 6], colors: { consulta: "#0ea5e9", previsao: "#8b5cf6", livre: "#94a3b8" } };
export const agendaVars = (s: AgendaSettings) => ({ "--ag-consulta": s.colors.consulta, "--ag-previsao": s.colors.previsao, "--ag-livre": s.colors.livre }) as CSSProperties;

export const STATUS_OPTIONS: Record<"horario" | "previsao", [Status, string][]> = {
  horario: [["agendada", "Pendente"], ["confirmada", "Confirmada"], ["realizada", "Realizada"], ["cancelada", "Cancelada"]],
  previsao: [["agendada", "Avisar paciente"], ["confirmada", "Paciente avisado"], ["realizada", "Consulta marcada"], ["cancelada", "Não vai voltar"]],
};
export const statusLabel = (kind: Kind, s: Status) => (s === "faltou" ? "Faltou" : STATUS_OPTIONS[kind === "previsao" ? "previsao" : "horario"].find(([k]) => k === s)?.[1] ?? s);

export const titleOf = (r: Row) => (r.a.kind === "livre" || r.a.kind === "bloqueio" ? r.a.notes || "Livre" : r.patientName ?? "Paciente");

/** AAAA-MM-DD no fuso local do navegador. */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
/**
 * Busca de paciente por qualquer parte do nome: cada palavra digitada precisa ser o começo de algum nome ou
 * sobrenome, em qualquer ordem e sem acento. Quem só tem o texto no meio de uma palavra vem depois.
 */
export function searchByName<T extends { fullName: string }>(list: T[], q: string): T[] {
  const terms = plain(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return list;
  const starts: T[] = [], inside: T[] = [];
  for (const p of list) {
    const name = plain(p.fullName), words = name.split(/[\s'-]+/);
    if (terms.every((t) => words.some((w) => w.startsWith(t)))) starts.push(p);
    else if (terms.every((t) => name.includes(t))) inside.push(p);
  }
  return [...starts, ...inside];
}
export const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00`); d.setDate(d.getDate() + n); return ymd(d); };
