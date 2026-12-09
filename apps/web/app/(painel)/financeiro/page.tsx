"use client";
/** Financeiro do consultório: totais, cobranças de todos os pacientes e pagamentos (sem janelas do navegador). */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import { api } from "@/lib/api-client";
import { NumberInput } from "@/components/NumberInput";
import { PaymentForm, type Charge } from "@/components/patient/Financeiro";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (d: string) => new Date(`${d.slice(0, 10)}T12:00`).toLocaleDateString("pt-BR");
type Row = Charge & { patientId: string | null; patientName: string | null };
interface Report { consultasRealizadas: number; valorCobradoCents: number; valorRecebidoCents: number; despesasCents: number; cobrancas: Row[] }

export default function Financeiro() {
  const [r, setR] = useState<Report | null>(null);
  const [c, setC] = useState({ description: "", amount: null as number | null, sessions: 1 as number | null });
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);
  const [filter, setFilter] = useState<"todas" | "abertas">("todas");
  const [err, setErr] = useState("");
  const load = () => api<Report>("/finance").then(setR).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err && !r) return <p className="p-6 text-sm">{err}</p>;
  const list = (r?.cobrancas ?? []).filter((x) => filter === "todas" || x.balanceCents > 0);
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="large-title">Financeiro</h1>
        {!adding && <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={15} /> Nova cobrança avulsa</button>}
      </div>
      {r && <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[["Consultas realizadas", String(r.consultasRealizadas)], ["Valor cobrado", brl(r.valorCobradoCents)], ["Valor recebido", brl(r.valorRecebidoCents)], ["Despesas", brl(r.despesasCents)]].map(([l, v]) => <div key={l} className="card p-3"><div className="text-xs font-semibold text-slate-500">{l}</div><div className="num text-lg font-bold">{v}</div></div>)}
      </div>}
      {adding && (
        <form className="card grid gap-2 p-4 sm:grid-cols-[1fr_140px_120px_auto]" onSubmit={async (e) => {
          e.preventDefault(); setErr("");
          if (!c.amount) { setErr("Informe o valor."); return; }
          try { await api("/finance/charges", { body: { description: c.description, amountCents: Math.round(c.amount * 100), sessionsIncluded: c.sessions ?? 1 } }); setC({ description: "", amount: null, sessions: 1 }); setAdding(false); load(); } catch (x) { setErr((x as Error).message); }
        }}>
          <div><label className="label" htmlFor="fx-desc">Descrição</label><input id="fx-desc" className="input" required placeholder="Ex.: pacote 4 consultas" value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} /></div>
          <div><label className="label" htmlFor="fx-valor">Valor (R$)</label><NumberInput id="fx-valor" value={c.amount} onValue={(v) => setC({ ...c, amount: v })} /></div>
          <div><label className="label" htmlFor="fx-sessoes">Consultas</label><NumberInput id="fx-sessoes" integer value={c.sessions} onValue={(v) => setC({ ...c, sessions: v })} /></div>
          <div className="flex items-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancelar</button><button className="btn-primary">Salvar</button></div>
          {err && <p className="text-sm text-red-600 sm:col-span-4">{err}</p>}
          <p className="text-[11px] text-slate-500 sm:col-span-4">Para cobrar um paciente, use a aba Financeiro dentro da ficha dele.</p>
        </form>
      )}
      <div className="flex items-center gap-2">
        <div className="segmented flex">
          <button className={filter === "todas" ? "tab-active" : "tab"} onClick={() => setFilter("todas")}>Todas</button>
          <button className={filter === "abertas" ? "tab-active" : "tab"} onClick={() => setFilter("abertas")}>Em aberto</button>
        </div>
        <span className="text-xs text-slate-500">{list.length} cobrança{list.length === 1 ? "" : "s"}</span>
      </div>
      <div className="card divide-y divide-navy-900/[0.06]">
        {r && list.length === 0 && <p className="p-4 text-sm text-slate-500">Nenhuma cobrança.</p>}
        {list.map((x) => (
          <div key={x.id} className="p-3 sm:p-4" data-testid="cobranca">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <div className="font-semibold">{x.description}</div>
                <div className="text-xs text-slate-500">
                  {x.patientId ? <Link className="font-medium text-brand-700 hover:underline" href={`/pacientes/${x.patientId}?aba=financeiro`}>{x.patientName}</Link> : "Avulsa"}
                  {` · ${dataBR(x.createdAt)}`}{x.sessionsIncluded > 1 ? ` · ${x.sessionsIncluded} consultas` : ""}
                </div>
              </div>
              <div className="num text-right text-sm">
                <div className="font-bold">{brl(x.amountCents)}</div>
                <div className="text-xs text-slate-500">recebido {brl(x.paidCents)} · <span className={x.balanceCents > 0 ? "font-semibold text-over" : "text-ok"}>{x.balanceCents > 0 ? `falta ${brl(x.balanceCents)}` : "pago"}</span></div>
              </div>
            </div>
            {paying === x.id
              ? <PaymentForm charge={x} onCancel={() => setPaying(null)} onSaved={() => { setPaying(null); load(); }} />
              : x.balanceCents > 0 && <div className="mt-2 flex justify-end"><button className="btn" onClick={() => setPaying(x.id)}><Wallet size={14} /> Registrar pagamento</button></div>}
          </div>
        ))}
      </div>
    </div>
  );
}
