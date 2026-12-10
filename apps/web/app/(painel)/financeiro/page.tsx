"use client";
/**
 * Financeiro do consultório: separado por ano e mês, reúne os lançamentos feitos aqui e nas fichas dos pacientes.
 * Total do ano e de cada mês; novo/editar/excluir lançamento; recibos; exportar o controle em PDF e Excel.
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Plus, Search } from "lucide-react";
import { api, clearApiCache } from "@/lib/api-client";
import { useConfirm } from "@/components/ConfirmDialog";
import { brl, EntryForm, entryBody, EntryRow, MESES, ReceiptDialog, useProfessionalMissing, type Entry, type Totals } from "@/components/finance/shared";

interface YearReport { year: number; years: number[]; total: Totals; months: Totals[]; entries: Entry[] }
type Filtro = "todos" | "receitas" | "areceber" | "despesas";

export default function Financeiro() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState<number | null>(now.getMonth() + 1); // null = ano todo
  const [r, setR] = useState<YearReport | null>(null);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Entry | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [q, setQ] = useState("");
  const { confirm, dialog } = useConfirm();
  const proMissing = useProfessionalMissing();
  const load = (y = year) => api<YearReport>(`/finance?ano=${y}`).then((x) => { setR(x); setErr(""); }).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(year); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const periodo = month ? `${MESES[month - 1]} de ${year}` : `Ano de ${year}`;
  const totals = r ? (month ? r.months[month - 1] : r.total) : null;
  const list = useMemo(() => {
    if (!r) return [];
    const t = q.trim().toLowerCase();
    return r.entries.filter((e) => (!month || Number(e.entryDate.slice(5, 7)) === month)
      && (filtro === "todos" || (filtro === "receitas" && e.kind === "receita") || (filtro === "despesas" && e.kind === "despesa") || (filtro === "areceber" && e.kind === "receita" && !e.paid))
      && (!t || e.description.toLowerCase().includes(t) || (e.patientName ?? "").toLowerCase().includes(t)));
  }, [r, month, filtro, q]);
  // Agrupado por mês (no ano todo aparece um cabeçalho por mês com o subtotal)
  const groups = useMemo(() => {
    const g = new Map<number, Entry[]>();
    for (const e of list) { const m = Number(e.entryDate.slice(5, 7)); g.set(m, [...(g.get(m) ?? []), e]); }
    return [...g.entries()].sort((a, b) => b[0] - a[0]);
  }, [list]);
  const exportUrl = (formato: "pdf" | "xlsx") => `/api/financeiro/exportar?ano=${year}${month ? `&mes=${month}` : ""}&formato=${formato}`;

  const row = (e: Entry) => editing === e.id
    ? <div key={e.id} className="p-2"><EntryForm entry={e} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} /></div>
    : <EntryRow key={e.id} e={e} showPatient
        onEdit={() => { setEditing(e.id); setAdding(false); }}
        onReceipt={() => setReceipt(e)}
        onMarkPaid={async () => { await api(`/finance/entries/${e.id}`, { method: "PUT", body: entryBody(e, { paid: true }) }); load(); }}
        onDelete={() => confirm({
          title: `Excluir “${e.description}”?`, danger: true, confirmLabel: "Excluir",
          message: <>O lançamento de <b>{brl(e.amountCents)}</b>{e.patientName ? <> de {e.patientName}</> : null} sai do financeiro e dos totais{e.patientId ? " (e também da ficha do paciente)" : ""}.</>,
          onConfirm: async () => { await api(`/finance/entries/${e.id}`, { method: "DELETE" }); await load(); },
        })} />;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="large-title">Financeiro</h1>
        <div className="flex flex-wrap gap-2">
          <a className="btn" href={exportUrl("pdf")} target="_blank" rel="noreferrer" data-testid="exportar-pdf"><FileText size={15} /> PDF</a>
          <a className="btn" href={exportUrl("xlsx")} download data-testid="exportar-excel"><FileSpreadsheet size={15} /> Excel</a>
          {!adding && <button className="btn-primary" onClick={() => { setAdding(true); setEditing(null); }}><Plus size={15} /> Novo lançamento</button>}
        </div>
      </div>

      {/* Ano e mês */}
      <div className="card space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button className="rounded-full p-1.5 hover:bg-slate-100" aria-label="Ano anterior" onClick={() => setYear(year - 1)}><ChevronLeft size={18} /></button>
            <select className="rounded-full bg-transparent px-2 py-1 text-lg font-bold" aria-label="Ano" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[...new Set([...(r?.years ?? []), year])].sort((a, b) => b - a).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <button className="rounded-full p-1.5 hover:bg-slate-100" aria-label="Próximo ano" onClick={() => setYear(year + 1)}><ChevronRight size={18} /></button>
          </div>
          <span className="text-xs text-slate-500">Exportar e totais: <b>{periodo}</b></span>
        </div>
        <div className="segmented flex w-full" data-testid="meses">
          <button className={month === null ? "tab-active" : "tab"} onClick={() => setMonth(null)}>Ano todo</button>
          {MESES.map((m, i) => <button key={m} className={month === i + 1 ? "tab-active" : "tab"} onClick={() => setMonth(i + 1)}>{m.slice(0, 3)}</button>)}
        </div>
      </div>

      {err && <p className="card p-4 text-sm text-red-600">{err}</p>}
      {totals && <div className="grid grid-cols-2 gap-2 md:grid-cols-5" data-testid="totais">
        {([["Receitas", totals.receitasCents, ""], ["Recebido", totals.recebidoCents, "text-ok"], ["A receber", totals.aReceberCents, totals.aReceberCents > 0 ? "text-over" : ""], ["Despesas", totals.despesasCents, totals.despesasCents > 0 ? "text-red-700" : ""], ["Saldo", totals.saldoCents, totals.saldoCents < 0 ? "text-red-700" : ""]] as const).map(([l, v, cls]) => (
          <div key={l} className="card p-3" data-testid={`total-${l.toLowerCase().replace(" ", "-")}`}><div className="text-xs font-semibold text-slate-500">{l}</div><div className={`num text-lg font-bold ${cls}`}>{brl(v)}</div></div>
        ))}
      </div>}

      {adding && <EntryForm onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}

      {/* Mês a mês (no ano todo) */}
      {r && month === null && (
        <div className="card overflow-x-auto p-1" data-testid="mes-a-mes">
          <table className="num w-full min-w-[560px] text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="px-3 py-2">Mês</th><th className="px-3 py-2 text-right">Receitas</th><th className="px-3 py-2 text-right">Recebido</th><th className="px-3 py-2 text-right">A receber</th><th className="px-3 py-2 text-right">Despesas</th><th className="px-3 py-2 text-right">Saldo</th></tr></thead>
            <tbody>
              {r.months.map((m, i) => (
                <tr key={i} className="cursor-pointer border-t border-navy-900/[0.06] hover:bg-brand-50/50" onClick={() => setMonth(i + 1)}>
                  <td className="px-3 py-1.5 font-medium">{MESES[i]}</td>
                  <td className="px-3 py-1.5 text-right">{m.receitasCents ? brl(m.receitasCents) : "—"}</td>
                  <td className="px-3 py-1.5 text-right">{m.recebidoCents ? brl(m.recebidoCents) : "—"}</td>
                  <td className="px-3 py-1.5 text-right">{m.aReceberCents ? brl(m.aReceberCents) : "—"}</td>
                  <td className="px-3 py-1.5 text-right">{m.despesasCents ? brl(m.despesasCents) : "—"}</td>
                  <td className={`px-3 py-1.5 text-right font-semibold ${m.saldoCents < 0 ? "text-red-700" : ""}`}>{m.lancamentos ? brl(m.saldoCents) : "—"}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-navy-900/20 font-bold">
                <td className="px-3 py-2">Total do ano</td><td className="px-3 py-2 text-right">{brl(r.total.receitasCents)}</td><td className="px-3 py-2 text-right">{brl(r.total.recebidoCents)}</td>
                <td className="px-3 py-2 text-right">{brl(r.total.aReceberCents)}</td><td className="px-3 py-2 text-right">{brl(r.total.despesasCents)}</td><td className="px-3 py-2 text-right">{brl(r.total.saldoCents)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Lançamentos */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="segmented flex">
          {([["todos", "Todos"], ["receitas", "Receitas"], ["areceber", "A receber"], ["despesas", "Despesas"]] as const).map(([k, l]) => <button key={k} className={filtro === k ? "tab-active" : "tab"} onClick={() => setFiltro(k)}>{l}</button>)}
        </div>
        <label className="relative min-w-[180px] flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-8" placeholder="Buscar descrição ou paciente" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar lançamento" />
        </label>
        <span className="text-xs text-slate-500">{list.length} lançamento{list.length === 1 ? "" : "s"}</span>
      </div>
      {r && list.length === 0 && <p className="card p-4 text-sm text-slate-500">Nenhum lançamento em {periodo.toLowerCase()}.</p>}
      {groups.map(([m, es]) => {
        const sub = es.reduce((s, e) => s + (e.kind === "despesa" ? -e.amountCents : e.amountCents), 0);
        return (
          <section key={m} className="space-y-1" data-testid="grupo-mes">
            {month === null && <div className="flex items-baseline justify-between px-1 pt-1"><h2 className="text-sm font-bold">{MESES[m - 1]}</h2><span className="num text-xs text-slate-500">{es.length} · {brl(sub)}</span></div>}
            <div className="card divide-y divide-navy-900/[0.06]">{es.map(row)}</div>
          </section>
        );
      })}
      {receipt && <ReceiptDialog e={receipt} professionalMissing={proMissing} onClose={() => { setReceipt(null); clearApiCache(); load(); }} />}
      {dialog}
    </div>
  );
}
