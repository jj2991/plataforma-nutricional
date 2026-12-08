"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { parseNum } from "@/lib/num";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export default function Financeiro() {
  const [r, setR] = useState<{ consultasRealizadas: number; valorCobradoCents: number; valorRecebidoCents: number; despesasCents: number; cobrancas: { id: string; description: string; amountCents: number; paidCents: number; balanceCents: number; sessionsIncluded: number }[] } | null>(null);
  const [c, setC] = useState({ description: "", amount: "", sessions: "1" });
  const [err, setErr] = useState("");
  const load = () => api("/finance").then(setR).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <p className="p-6 text-sm">{err}</p>;
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
      <h1 className="large-title">Financeiro</h1>
      {r && <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[["Consultas realizadas", String(r.consultasRealizadas)], ["Valor cobrado", brl(r.valorCobradoCents)], ["Valor recebido", brl(r.valorRecebidoCents)], ["Despesas", brl(r.despesasCents)]].map(([l, v]) => <div key={l} className="card p-3"><div className="text-xs text-slate-500">{l}</div><div className="text-lg font-semibold">{v}</div></div>)}
      </div>}
      <form className="card flex flex-wrap items-end gap-2 p-3" onSubmit={async (e) => { e.preventDefault(); await api("/finance/charges", { body: { description: c.description, amountCents: Math.round((parseNum(c.amount) ?? 0) * 100), sessionsIncluded: (parseNum(c.sessions) ?? 0) } }); setC({ description: "", amount: "", sessions: "1" }); load(); }}>
        <input className="input w-64" placeholder="Descrição (ex.: pacote 4 consultas)" value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} aria-label="Descrição" />
        <input className="input w-28" inputMode="decimal" placeholder="Valor R$" value={c.amount} onChange={(e) => setC({ ...c, amount: e.target.value })} aria-label="Valor" />
        <input className="input w-24" inputMode="numeric" placeholder="Sessões" value={c.sessions} onChange={(e) => setC({ ...c, sessions: e.target.value })} aria-label="Sessões" />
        <button className="btn-primary">Nova cobrança</button>
      </form>
      <table className="card w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="p-2">Cobrança</th><th>Sessões</th><th>Cobrado</th><th>Recebido</th><th>Saldo</th><th></th></tr></thead>
        <tbody>{r?.cobrancas.map((x) => (
          <tr key={x.id} className="border-t border-navy-900/[0.06]"><td className="p-2">{x.description}</td><td>{x.sessionsIncluded}</td><td>{brl(x.amountCents)}</td><td>{brl(x.paidCents)}</td><td>{brl(x.balanceCents)}</td>
            <td className="space-x-1"><button className="btn-ghost" onClick={async () => { const v = prompt("Valor recebido (R$):", String(x.balanceCents / 100)); if (v) { await api("/finance/payments", { body: { chargeId: x.id, amountCents: Math.round((parseNum(v) ?? 0) * 100), method: "pix", receivedOn: new Date().toISOString().slice(0, 10) } }); load(); } }}>Registrar pagamento</button>
              <button className="btn-ghost" onClick={async () => { const v = prompt("Valor a estornar (R$):"); if (v) { await api("/finance/payments", { body: { chargeId: x.id, amountCents: -Math.round((parseNum(v) ?? 0) * 100), method: "estorno", receivedOn: new Date().toISOString().slice(0, 10) } }); load(); } }}>Estorno</button></td></tr>
        ))}</tbody></table>
    </div>
  );
}
