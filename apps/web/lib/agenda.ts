/** Tipos, cores e situações da agenda (compartilhado entre a Agenda, a ficha do paciente e o painel). */
export type Kind = "consulta" | "previsao" | "livre" | "retorno" | "bloqueio";
export type Status = "agendada" | "confirmada" | "realizada" | "cancelada" | "faltou";

export interface Appt { id: string; patientId: string | null; kind: Kind; allDay: boolean; startsAt: string; endsAt: string; status: Status; modality: string; videoRoom: string | null; notes: string | null }
export interface Row { a: Appt; patientName: string | null }

/** Consulta azul, previsão de retorno lilás, livre cinza. */
export const KIND: Record<Kind, { label: string; block: string; chip: string; dot: string }> = {
  consulta: { label: "Consulta", block: "bg-sky-500 text-white border-sky-600", chip: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  retorno: { label: "Consulta", block: "bg-sky-500 text-white border-sky-600", chip: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  previsao: { label: "Previsão de retorno", block: "bg-violet-500 text-white border-violet-600", chip: "bg-violet-100 text-violet-800", dot: "bg-violet-500" },
  livre: { label: "Livre", block: "bg-slate-400 text-white border-slate-500", chip: "bg-slate-200 text-slate-700", dot: "bg-slate-400" },
  bloqueio: { label: "Livre", block: "bg-slate-400 text-white border-slate-500", chip: "bg-slate-200 text-slate-700", dot: "bg-slate-400" },
};

export const STATUS_OPTIONS: Record<"horario" | "previsao", [Status, string][]> = {
  horario: [["agendada", "Pendente"], ["confirmada", "Confirmada"], ["realizada", "Realizada"], ["cancelada", "Cancelada"]],
  previsao: [["agendada", "Avisar paciente"], ["confirmada", "Paciente avisado"], ["realizada", "Consulta marcada"], ["cancelada", "Não vai voltar"]],
};
export const statusLabel = (kind: Kind, s: Status) => (s === "faltou" ? "Faltou" : STATUS_OPTIONS[kind === "previsao" ? "previsao" : "horario"].find(([k]) => k === s)?.[1] ?? s);

export const titleOf = (r: Row) => (r.a.kind === "livre" || r.a.kind === "bloqueio" ? r.a.notes || "Livre" : r.patientName ?? "Paciente");

/** AAAA-MM-DD no fuso local do navegador. */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const hm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00`); d.setDate(d.getDate() + n); return ymd(d); };
