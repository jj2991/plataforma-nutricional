"use client";
/**
 * Peças do financeiro usadas na aba Financeiro do paciente e no menu Financeiro:
 * formulário de lançamento (novo e editar), linha de lançamento e janela do recibo.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, Download, Eye, FileText, Mail, MessageCircle, Pencil, Trash2, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { NumberInput } from "../NumberInput";

export const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
export const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const METODOS: [string, string][] = [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["credito", "Cartão de crédito"], ["debito", "Cartão de débito"], ["transferencia", "Transferência"], ["boleto", "Boleto"], ["outro", "Outro"]];
export const metodo = (m: string | null) => (m ? METODOS.find(([k]) => k === m)?.[1] ?? m : "—");

export interface Entry {
  id: string; kind: "receita" | "despesa"; patientId: string | null; patientName: string | null; patientCpfMasked: string | null;
  patientMobile: string | null; patientEmail: string | null; description: string; amountCents: number; entryDate: string;
  method: string | null; paid: boolean; sessionsIncluded: number; notes: string | null; receiptNumber: number | null;
}
export interface Totals { receitasCents: number; recebidoCents: number; aReceberCents: number; despesasCents: number; saldoCents: number; lancamentos: number }

export const cpfLabel = (masked: string | null) => (masked ? `CPF ${masked}` : "CPF não informado");

// ───── Formulário de lançamento ─────
interface FormProps {
  /** paciente fixo (aba do paciente); sem ele, o formulário deixa escolher o paciente */
  patient?: { id: string; fullName: string };
  entry?: Entry;
  onSaved: () => void;
  onCancel: () => void;
}
export function EntryForm({ patient, entry, onSaved, onCancel }: FormProps) {
  const [kind, setKind] = useState<"receita" | "despesa">(entry?.kind ?? "receita");
  const [f, setF] = useState({
    description: entry?.description ?? (patient ? "Consulta" : ""),
    amount: entry ? entry.amountCents / 100 : (null as number | null),
    entryDate: entry?.entryDate ?? hoje(),
    method: entry?.method ?? "pix",
    paid: entry?.paid ?? true,
    sessions: (entry?.sessionsIncluded ?? 1) as number | null,
    notes: entry?.notes ?? "",
  });
  const [pat, setPat] = useState<{ id: string; fullName: string } | null>(patient ?? (entry?.patientId ? { id: entry.patientId, fullName: entry.patientName ?? "" } : null));
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; fullName: string }[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (patient || q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => api<{ id: string; fullName: string }[]>(`/patients?q=${encodeURIComponent(q.trim())}&limite=8`).then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(t);
  }, [q, patient]);
  const pid = entry?.id ?? "novo";
  return (
    <form className="card grid gap-3 p-4 md:grid-cols-4" data-testid="form-lancamento" onSubmit={async (e) => {
      e.preventDefault(); setErr("");
      if (!f.amount) { setErr("Informe o valor."); return; }
      const body = { kind, patientId: kind === "receita" ? pat?.id ?? null : patient?.id ?? null, description: f.description, amountCents: Math.round(f.amount * 100), entryDate: f.entryDate, method: f.method, paid: f.paid, sessionsIncluded: f.sessions ?? 1, notes: f.notes };
      setBusy(true);
      try { await api(entry ? `/finance/entries/${entry.id}` : "/finance/entries", { method: entry ? "PUT" : "POST", body }); onSaved(); }
      catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
    }}>
      <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-4">
        <b className="text-[15px]">{entry ? "Editar lançamento" : "Novo lançamento"}</b>
        {!patient && <div className="segmented flex" role="radiogroup" aria-label="Tipo">
          <button type="button" role="radio" aria-checked={kind === "receita"} className={kind === "receita" ? "tab-active" : "tab"} onClick={() => setKind("receita")}>Receita</button>
          <button type="button" role="radio" aria-checked={kind === "despesa"} className={kind === "despesa" ? "tab-active" : "tab"} onClick={() => setKind("despesa")}>Despesa</button>
        </div>}
      </div>
      {!patient && kind === "receita" && (
        <div className="relative md:col-span-4">
          <label className="label" htmlFor={`lc-pac-${pid}`}>Paciente (opcional)</label>
          {pat ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-sm">
              <span className="flex-1 font-medium">{pat.fullName}</span>
              <button type="button" className="rounded-full p-1 text-slate-500 hover:bg-slate-100" aria-label="Tirar paciente" onClick={() => setPat(null)}><X size={14} /></button>
            </div>
          ) : (
            <>
              <input id={`lc-pac-${pid}`} className="input" placeholder="Digite o nome para buscar" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
              {found.length > 0 && <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                {found.map((p) => <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-brand-50" onClick={() => { setPat(p); setQ(""); setFound([]); }}>{p.fullName}</button></li>)}
              </ul>}
            </>
          )}
        </div>
      )}
      <div className="md:col-span-2"><label className="label" htmlFor={`lc-desc-${pid}`}>Descrição</label>
        <input id={`lc-desc-${pid}`} className="input" list={`lc-sug-${pid}`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required placeholder={kind === "despesa" ? "Ex.: Aluguel da sala" : "Ex.: Consulta, Pacote 3 meses"} />
        <datalist id={`lc-sug-${pid}`}>{(kind === "despesa" ? ["Aluguel da sala", "Software", "Material", "Impostos"] : ["Consulta", "Retorno", "Pacote 3 consultas", "Pacote 6 consultas", "Avaliação física"]).map((s) => <option key={s} value={s} />)}</datalist></div>
      <div><label className="label" htmlFor={`lc-valor-${pid}`}>Valor (R$)</label><NumberInput id={`lc-valor-${pid}`} value={f.amount} onValue={(v) => setF({ ...f, amount: v })} /></div>
      <div><label className="label" htmlFor={`lc-data-${pid}`}>Data</label><input id={`lc-data-${pid}`} type="date" className="input" value={f.entryDate} onChange={(e) => setF({ ...f, entryDate: e.target.value })} required /></div>
      <div><label className="label" htmlFor={`lc-forma-${pid}`}>Forma de pagamento</label>
        <select id={`lc-forma-${pid}`} className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METODOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div><span className="label">Situação</span>
        <div className="segmented flex" role="radiogroup" aria-label="Situação">
          <button type="button" role="radio" aria-checked={f.paid} className={f.paid ? "tab-active" : "tab"} onClick={() => setF({ ...f, paid: true })}>{kind === "despesa" ? "Pago" : "Recebido"}</button>
          <button type="button" role="radio" aria-checked={!f.paid} className={!f.paid ? "tab-active" : "tab"} onClick={() => setF({ ...f, paid: false })}>{kind === "despesa" ? "A pagar" : "A receber"}</button>
        </div></div>
      {kind === "receita" ? <div><label className="label" htmlFor={`lc-sess-${pid}`}>Consultas incluídas</label><NumberInput id={`lc-sess-${pid}`} integer value={f.sessions} onValue={(v) => setF({ ...f, sessions: v })} /></div> : <div />}
      <div><label className="label" htmlFor={`lc-obs-${pid}`}>Observação</label><textarea id={`lc-obs-${pid}`} className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
      <div className="flex items-center justify-end gap-2 md:col-span-4">
        {err && <p className="mr-auto text-sm text-red-600">{err}</p>}
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button className="btn-primary" disabled={busy}>{busy ? "Salvando…" : entry ? "Salvar alterações" : "Salvar lançamento"}</button>
      </div>
    </form>
  );
}

// ───── Situação ─────
export function StatusChip({ e }: { e: Entry }) {
  if (e.kind === "despesa") return <span className="chip bg-red-50 text-red-700">{e.paid ? "Despesa paga" : "Despesa a pagar"}</span>;
  return e.paid ? <span className="chip bg-brand-50 text-brand-800">Recebido</span> : <span className="chip bg-amber-50 text-amber-800">A receber</span>;
}

// ───── Linha de lançamento com Recibo / Editar / Excluir ─────
export function EntryRow({ e, showPatient, onEdit, onDelete, onReceipt, onMarkPaid }: {
  e: Entry; showPatient?: boolean; onEdit: () => void; onDelete: () => void; onReceipt: () => void; onMarkPaid: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:p-4" data-testid="lancamento">
      <div className="num hidden w-[74px] shrink-0 text-sm text-slate-500 sm:block">{dataBR(e.entryDate)}</div>
      <div className="min-w-0 flex-1 basis-[200px]">
        <div className="num text-xs text-slate-500 sm:hidden">{dataBR(e.entryDate)}</div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="break-words">{e.description}</b><StatusChip e={e} />{e.receiptNumber != null && <span className="chip" title="Recibo já gerado">Recibo nº {String(e.receiptNumber).padStart(4, "0")}</span>}</div>
        <div className="text-xs text-slate-500">
          {showPatient && (e.patientId
            ? <><Link className="font-medium text-brand-700 hover:underline" href={`/pacientes/${e.patientId}?aba=financeiro`}>{e.patientName}</Link> · <span data-testid="cpf-lancamento">{cpfLabel(e.patientCpfMasked)}</span> · </>
            : e.kind === "receita" ? "Sem paciente · " : "")}
          {metodo(e.method)}{e.sessionsIncluded > 1 ? ` · ${e.sessionsIncluded} consultas` : ""}{e.notes ? ` · ${e.notes}` : ""}
        </div>
      </div>
      <div className={`num ml-auto whitespace-nowrap text-right font-bold sm:w-28 ${e.kind === "despesa" ? "text-red-700" : ""}`}>{e.kind === "despesa" ? "− " : ""}{brl(e.amountCents)}</div>
      <div className="flex shrink-0 items-center gap-1 max-sm:w-full max-sm:justify-end">
        {e.kind === "receita" && (e.paid
          ? <button className="btn" onClick={onReceipt}><FileText size={14} /> Recibo</button>
          : <button className="btn" onClick={onMarkPaid}><Check size={14} /> Marcar recebido</button>)}
        <button className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label={`Editar ${e.description}`} title="Editar" onClick={onEdit}><Pencil size={15} /></button>
        <button className="rounded-full p-2 text-red-600 hover:bg-red-50" aria-label={`Excluir ${e.description}`} title="Excluir" onClick={onDelete}><Trash2 size={15} /></button>
      </div>
    </div>
  );
}

/** Corpo do PUT para mudar só a situação de um lançamento. */
export const entryBody = (e: Entry, patch: Partial<Entry> = {}) => {
  const x = { ...e, ...patch };
  return { kind: x.kind, patientId: x.patientId, description: x.description, amountCents: x.amountCents, entryDate: x.entryDate, method: x.method, paid: x.paid, sessionsIncluded: x.sessionsIncluded, notes: x.notes };
};

// ───── Janela do recibo ─────
const waNumber = (m: string | null) => {
  const d = (m ?? "").replace(/\D/g, "");
  if (!d) return "";
  return (m ?? "").trim().startsWith("+") ? d : `55${d.replace(/^55(?=\d{10,11}$)/, "")}`;
};
const isPhone = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export function ReceiptDialog({ e, professionalMissing, onClose }: { e: Entry; professionalMissing?: boolean; onClose: () => void }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/recibo/${e.id}`;
  const primeiroNome = (e.patientName ?? "").split(" ")[0];
  const texto = `Olá${primeiroNome ? `, ${primeiroNome}` : ""}! Segue o recibo de ${e.description} (${brl(e.amountCents)}).`;
  async function baixarArquivo(): Promise<File> {
    const res = await fetch(`${url}?baixar=1`, { credentials: "same-origin" });
    if (!res.ok) throw new Error((await res.text()) || "Não foi possível gerar o recibo");
    const nome = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "recibo.pdf";
    return new File([await res.blob()], nome, { type: "application/pdf" });
  }
  function salvar(file: File) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function enviar(canal: "whatsapp" | "email") {
    setBusy(true); setMsg("");
    try {
      const file = await baixarArquivo();
      // No celular: abre a folha de compartilhar já com o PDF anexado (escolha WhatsApp ou e-mail).
      if (isPhone() && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: file.name, text: texto }); return; } catch (x) { if ((x as Error).name === "AbortError") return; }
      }
      // No computador: baixa o PDF e abre o WhatsApp Web ou o e-mail com a mensagem pronta para anexar.
      salvar(file);
      if (canal === "whatsapp") {
        const n = waNumber(e.patientMobile);
        window.open(`https://wa.me/${n}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
        setMsg(`O recibo foi baixado (${file.name}). Anexe-o na conversa do WhatsApp que abriu${n ? "" : " (o paciente não tem celular cadastrado: escolha o contato)"}.`);
      } else {
        window.location.href = `mailto:${e.patientEmail ?? ""}?subject=${encodeURIComponent(`Recibo — ${e.description}`)}&body=${encodeURIComponent(texto)}`;
        setMsg(`O recibo foi baixado (${file.name}). Anexe-o no e-mail que abriu${e.patientEmail ? "" : " (o paciente não tem e-mail cadastrado)"}.`);
      }
    } catch (x) { setMsg((x as Error).message); } finally { setBusy(false); }
  }
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center bg-navy-900/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="recibo-title" data-testid="janela-recibo" onClick={onClose}>
      <div className="card w-full max-w-md space-y-3 bg-white/95 p-5" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 id="recibo-title" className="text-[17px] font-bold">Recibo</h3>
            <p className="text-sm text-slate-600">{e.description} · <b>{brl(e.amountCents)}</b> · {dataBR(e.entryDate)}</p>
            <p className="text-xs text-slate-500">{e.patientName ?? "Sem paciente"}{e.patientId ? ` · ${cpfLabel(e.patientCpfMasked)}` : ""}</p>
          </div>
          <button className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Fechar" onClick={onClose}><X size={16} /></button>
        </div>
        {professionalMissing && <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-800">Seus dados profissionais (nome, CRN, CPF) ainda não estão preenchidos. <Link className="font-semibold underline" href="/configuracoes">Preencher em Configurações</Link></p>}
        {e.patientId && !e.patientCpfMasked && <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-800">O paciente está sem CPF; o recibo sai com “CPF não informado”. <Link className="font-semibold underline" href={`/pacientes/${e.patientId}?aba=acesso`}>Completar cadastro</Link></p>}
        <div className="grid grid-cols-2 gap-2">
          <a className="btn" href={url} target="_blank" rel="noreferrer"><Eye size={14} /> Visualizar PDF</a>
          <a className="btn" href={`${url}?baixar=1`} download><Download size={14} /> Salvar PDF</a>
          <button className="btn" disabled={busy} onClick={() => enviar("email")}><Mail size={14} /> Enviar por e-mail</button>
          <button className="btn" disabled={busy} onClick={() => enviar("whatsapp")}><MessageCircle size={14} /> Enviar no WhatsApp</button>
        </div>
        {msg && <p className="text-xs text-slate-600" data-testid="recibo-aviso">{msg}</p>}
      </div>
    </div>,
    document.body,
  );
}

/** Saber se os dados profissionais já foram preenchidos (para avisar na janela do recibo). */
export function useProfessionalMissing() {
  const [missing, setMissing] = useState(false);
  useEffect(() => { api<{ fullName: string; crn: string }>("/settings/professional").then((p) => setMissing(!p.fullName || !p.crn)).catch(() => {}); }, []);
  return missing;
}
