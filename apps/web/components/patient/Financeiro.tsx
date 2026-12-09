"use client";
/**
 * Aba Financeiro do paciente: cobranças (consulta avulsa ou pacote) e os pagamentos de cada uma.
 * Usa as mesmas cobranças do menu Financeiro do consultório, filtradas por paciente.
 */
import { useEffect, useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { api } from "@/lib/api-client";
import { NumberInput } from "../NumberInput";
import type { PatientInfo } from "./PatientChart";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataBR = (d: string) => new Date(`${d.slice(0, 10)}T12:00`).toLocaleDateString("pt-BR");
export const PAYMENT_METHODS: [string, string][] = [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["credito", "Cartão de crédito"], ["debito", "Cartão de débito"], ["transferencia", "Transferência"], ["estorno", "Estorno"]];
const methodLabel = (m: string) => PAYMENT_METHODS.find(([k]) => k === m)?.[1] ?? m;

interface Payment { id: string; amountCents: number; method: string; receivedOn: string }
export interface Charge { id: string; description: string; amountCents: number; sessionsIncluded: number; dueDate: string | null; createdAt: string; payments: Payment[]; paidCents: number; balanceCents: number }
interface Report { cobradoCents: number; recebidoCents: number; emAbertoCents: number; cobrancas: Charge[] }

export function PaymentForm({ charge, onSaved, onCancel }: { charge: Charge; onSaved: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState<number | null>(Math.max(0, charge.balanceCents) / 100 || null);
  const [method, setMethod] = useState("pix");
  const [date, setDate] = useState(hoje());
  const [err, setErr] = useState("");
  return (
    <form className="mt-2 grid gap-2 rounded-xl bg-white/70 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]" data-testid="form-pagamento" onSubmit={async (e) => {
      e.preventDefault(); setErr("");
      if (!amount) { setErr("Informe o valor."); return; }
      const cents = Math.round(amount * 100) * (method === "estorno" ? -1 : 1);
      try { await api("/finance/payments", { body: { chargeId: charge.id, amountCents: cents, method, receivedOn: date } }); onSaved(); } catch (x) { setErr((x as Error).message); }
    }}>
      <div><label className="label" htmlFor={`pg-v-${charge.id}`}>Valor (R$)</label><NumberInput id={`pg-v-${charge.id}`} value={amount} onValue={setAmount} /></div>
      <div><label className="label" htmlFor={`pg-m-${charge.id}`}>Forma</label>
        <select id={`pg-m-${charge.id}`} className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div><label className="label" htmlFor={`pg-d-${charge.id}`}>Data</label><input id={`pg-d-${charge.id}`} type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
      <div className="flex items-end gap-2"><button type="button" className="btn" onClick={onCancel}>Cancelar</button><button className="btn-primary">Salvar</button></div>
      {err && <p className="text-sm text-red-600 sm:col-span-4">{err}</p>}
    </form>
  );
}

function ChargeForm({ patient, onSaved, onCancel }: { patient: PatientInfo; onSaved: () => void; onCancel: () => void }) {
  const [dates, setDates] = useState<string[]>([]);
  const [f, setF] = useState({ description: "Consulta", amount: null as number | null, sessions: 1 as number | null, dueDate: hoje() });
  const [paidNow, setPaidNow] = useState(false);
  const [method, setMethod] = useState("pix");
  const [err, setErr] = useState("");
  useEffect(() => { api<{ date: string }[]>(`/patients/${patient.id}/consultations`).then((cs) => setDates(cs.map((c) => c.date))).catch(() => {}); }, [patient.id]);
  return (
    <form className="card grid gap-2 p-4 md:grid-cols-4" data-testid="form-cobranca" onSubmit={async (e) => {
      e.preventDefault(); setErr("");
      if (!f.amount) { setErr("Informe o valor."); return; }
      try {
        const c = await api<{ id: string }>("/finance/charges", { body: { patientId: patient.id, description: f.description, amountCents: Math.round(f.amount * 100), sessionsIncluded: f.sessions ?? 1, dueDate: f.dueDate || undefined } });
        if (paidNow) await api("/finance/payments", { body: { chargeId: c.id, amountCents: Math.round(f.amount * 100), method, receivedOn: f.dueDate || hoje() } });
        onSaved();
      } catch (x) { setErr((x as Error).message); }
    }}>
      <div className="md:col-span-2"><label className="label" htmlFor="cb-desc">Descrição</label>
        <input id="cb-desc" className="input" list="cb-consultas" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required placeholder="Ex.: Consulta, Pacote 3 meses" />
        <datalist id="cb-consultas">{dates.map((d) => <option key={d} value={`Consulta de ${dataBR(d)}`} />)}<option value="Pacote 3 consultas" /></datalist></div>
      <div><label className="label" htmlFor="cb-valor">Valor (R$)</label><NumberInput id="cb-valor" value={f.amount} onValue={(v) => setF({ ...f, amount: v })} /></div>
      <div><label className="label" htmlFor="cb-sessoes">Consultas incluídas</label><NumberInput id="cb-sessoes" integer value={f.sessions} onValue={(v) => setF({ ...f, sessions: v })} /></div>
      <div><label className="label" htmlFor="cb-venc">Vencimento</label><input id="cb-venc" type="date" className="input" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></div>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} /> Já foi pago</label>
      {paidNow ? <div><label className="label" htmlFor="cb-forma">Forma</label><select id="cb-forma" className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.filter(([k]) => k !== "estorno").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div> : <div />}
      <div className="flex items-end justify-end gap-2"><button type="button" className="btn" onClick={onCancel}>Cancelar</button><button className="btn-primary">Salvar cobrança</button></div>
      {err && <p className="text-sm text-red-600 md:col-span-4">{err}</p>}
    </form>
  );
}

export function Financeiro({ patient }: { patient: PatientInfo }) {
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);
  const load = () => api<Report>(`/patients/${patient.id}/finance`).then(setR).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <p className="card p-4 text-sm">{err}</p>;
  if (!r) return <p className="p-4 text-sm text-slate-500">Carregando…</p>;
  const status = (c: Charge) => c.balanceCents <= 0 ? <span className="chip bg-brand-50 text-brand-800">Pago</span>
    : c.paidCents > 0 ? <span className="chip bg-amber-50 text-amber-800">Parcial</span>
    : c.dueDate && c.dueDate < hoje() ? <span className="chip bg-red-50 text-red-700">Vencido</span> : <span className="chip">Em aberto</span>;
  return (
    <div className="space-y-3" data-testid="financeiro-paciente">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Financeiro</h2>
        {!adding && <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={14} /> Nova cobrança</button>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {([["Cobrado", r.cobradoCents, "fin-cobrado"], ["Recebido", r.recebidoCents, "fin-recebido"], ["Em aberto", r.emAbertoCents, "fin-aberto"]] as const).map(([l, v, id]) => (
          <div key={l} className="card p-3" data-testid={id}><div className="text-xs font-semibold text-slate-500">{l}</div><div className={`num text-lg font-bold ${l === "Em aberto" && v > 0 ? "text-over" : ""}`}>{brl(v)}</div></div>
        ))}
      </div>
      {adding && <ChargeForm patient={patient} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
      {r.cobrancas.length === 0 && !adding && <p className="card p-4 text-sm text-slate-500">Nenhuma cobrança para este paciente. Clique em “Nova cobrança” para registrar uma consulta ou um pacote.</p>}
      {r.cobrancas.map((c) => (
        <div key={c.id} className="card p-4" data-testid="cobranca">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2"><b>{c.description}</b>{status(c)}</div>
              <div className="text-xs text-slate-500">Lançada em {dataBR(c.createdAt)}{c.dueDate ? ` · vence ${dataBR(c.dueDate)}` : ""}{c.sessionsIncluded > 1 ? ` · ${c.sessionsIncluded} consultas` : ""}</div>
            </div>
            <div className="num text-right text-sm"><div><b>{brl(c.amountCents)}</b></div><div className="text-xs text-slate-500">recebido {brl(c.paidCents)} · saldo <span data-testid="saldo">{brl(c.balanceCents)}</span></div></div>
          </div>
          {c.payments.length > 0 && (
            <ul className="mt-2 divide-y divide-navy-900/[0.06] rounded-xl bg-white/50 text-sm">
              {c.payments.map((p) => <li key={p.id} className="flex items-center gap-3 px-3 py-1.5"><Wallet size={14} className="text-slate-400" /><span className="num w-24">{dataBR(p.receivedOn)}</span><span className="flex-1">{methodLabel(p.method)}</span><span className={`num font-semibold ${p.amountCents < 0 ? "text-over" : ""}`}>{brl(p.amountCents)}</span></li>)}
            </ul>
          )}
          {paying === c.id
            ? <PaymentForm charge={c} onCancel={() => setPaying(null)} onSaved={() => { setPaying(null); load(); }} />
            : <div className="mt-2 flex justify-end"><button className="btn" onClick={() => setPaying(c.id)}><Wallet size={14} /> Registrar pagamento</button></div>}
        </div>
      ))}
    </div>
  );
}
