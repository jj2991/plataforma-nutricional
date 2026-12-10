"use client";
import { useEffect, useMemo, useState } from "react";
import { ageOn, CIRCUMFERENCES, compositionSummary, JP7_REFERENCES, SKINFOLD_ORDER, SKINFOLD_PROTOCOLS, SKINFOLD_SITES, WELTMAN, findSkinfoldProtocol, isSkinfoldProtocol, fmt, bmiClass, type CompositionSummary, type JP7Result, type SkinfoldResult, type WeltmanResult } from "@porcao/core";
import { Pencil, Trash2 } from "lucide-react";
import { EvolutionCharts } from "./EvolutionCharts";
import { useConfirm } from "../ConfirmDialog";
import { Timeline } from "./Timeline";
import { AssessmentView } from "./views";
import { api } from "@/lib/api-client";
import { parseNum } from "@/lib/num";
import type { PatientInfo } from "./PatientChart";

interface Assessment { id: string; date: string; weightKg: number | null; heightCm: number | null; method: string | null; status: string; circumferences: Record<string, { right?: number | null; left?: number | null; value?: number | null; point?: string | null }>; skinfolds: Record<string, number | null>; bioimpedance: { bodyFatPct?: number; device?: string } | null; result: { bmi?: number; jp7?: JP7Result; skinfold?: SkinfoldResult; weltman?: WeltmanResult } | null }
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const fatOf = (a: Assessment) => (a.result?.skinfold?.status === "completa" ? a.result.skinfold.bodyFatPct : a.result?.jp7?.status === "completa" ? a.result.jp7.bodyFatPct : a.result?.weltman?.status === "completa" ? a.result.weltman.bodyFatPct : a.bioimpedance?.bodyFatPct ?? (a.result as { imported?: { bodyFatPct?: number } } | null)?.imported?.bodyFatPct ?? null);
const n = (s: string) => parseNum(s);
const methodName = (m: string | null) => (m === "WELTMAN" ? WELTMAN.label : m === "bioimpedancia" ? "Bioimpedância" : findSkinfoldProtocol(m ?? "")?.label ?? m ?? "sem composição");

export function Avaliacao({ patient, newOn }: { patient: PatientInfo; newOn?: string }) {
  const [list, setList] = useState<Assessment[] | null>(null);
  const [adding, setAddingRaw] = useState(!!newOn);
  const [editing, setEditing] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const [f, setF] = useState<Record<string, string>>({ date: newOn ?? hojeSP(), weightKg: "", heightM: "", method: "JP3", bfPct: "", device: "" });
  const [circ, setCirc] = useState<Record<string, { right?: string; left?: string; value?: string }>>({});
  const [skin, setSkin] = useState<Record<string, string>>({});
  const [last, setLast] = useState<Assessment | null>(null);
  const load = () => api<Assessment[]>(`/patients/${patient.id}/assessments`).then((l) => {
    setList(l); if (!l.length) setAddingRaw(true);
    // Altura copiada da última avaliação (e o protocolo também, para manter a comparação)
    const prev = [...l].reverse().find((a) => a.heightCm);
    setF((x) => ({ ...x, heightM: x.heightM || (prev?.heightCm ? maskHeight(String(Math.round(prev.heightCm))) : ""), method: l.at(-1)?.method && x.method === "JP3" ? l.at(-1)!.method! : x.method }));
  });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toIn = (x: number | null | undefined) => (x == null ? "" : String(Math.round(x * 100) / 100).replace(".", ","));
  const setAdding = (v: boolean) => {
    setAddingRaw(v);
    if (v && editing) { setEditing(null); setSkin({}); setCirc({}); setF((x) => ({ ...x, date: newOn ?? hojeSP(), weightKg: "", bfPct: "", device: "" })); }
  };
  function startEdit(a: Assessment) {
    setAddingRaw(false); setEditing(a.id);
    setF({ date: a.date, weightKg: toIn(a.weightKg), heightM: a.heightCm ? maskHeight(String(Math.round(a.heightCm))) : "", method: a.method ?? "", bfPct: toIn(a.bioimpedance?.bodyFatPct), device: a.bioimpedance?.device ?? "" });
    setCirc(Object.fromEntries(Object.entries(a.circumferences).map(([k, v]) => [k, { right: toIn(v.right), left: toIn(v.left), value: toIn(v.value) }])));
    setSkin(Object.fromEntries(Object.entries(a.skinfolds).filter(([, v]) => v != null).map(([k, v]) => [k, toIn(v)])));
  }

  const protocol = isSkinfoldProtocol(f.method) ? findSkinfoldProtocol(f.method)! : null;
  const used = new Set<string>(protocol && patient.sex ? protocol.sites[patient.sex] : []);
  const heightCm = n(f.heightM) ? n(f.heightM)! * 100 : null;
  const skinNums = useMemo(() => Object.fromEntries(SKINFOLD_ORDER.map((k) => [k, n(skin[k] ?? "")])), [skin]);
  // Resultado ao vivo enquanto digita
  const live = useMemo(() => compositionSummary({ sex: patient.sex, ageYears: patient.age, weightKg: n(f.weightKg), heightCm, method: f.method, skinfolds: skinNums, abdomenCm: n(circ.abdomen?.value ?? ""), bioFatPct: n(f.bfPct) }),
    [patient.sex, patient.age, f.weightKg, heightCm, f.method, skinNums, circ.abdomen?.value, f.bfPct]);

  async function save() {
    const circumferences: Assessment["circumferences"] = {};
    for (const [k, v] of Object.entries(circ)) circumferences[k] = { right: n(v.right ?? ""), left: n(v.left ?? ""), value: n(v.value ?? "") };
    const skinfolds: Record<string, number | null> = {};
    for (const k of SKINFOLD_ORDER) if (n(skin[k] ?? "") !== null) skinfolds[k] = n(skin[k] ?? "");
    const r = await api<Assessment>(`/patients/${patient.id}/assessments`, { body: {
      editId: editing ?? undefined, date: f.date, weightKg: n(f.weightKg), heightCm, method: f.method || null, circumferences,
      skinfolds, bioimpedance: f.method === "bioimpedancia" ? { bodyFatPct: n(f.bfPct) ?? undefined, device: f.device } : null,
    } });
    setLast(r); setAddingRaw(false); setEditing(null); setSkin({}); setCirc({}); setF((x) => ({ ...x, weightKg: "", bfPct: "" })); load();
  }

  const circRow = (k: string) => {
    const c = CIRCUMFERENCES[k as keyof typeof CIRCUMFERENCES];
    return (
      <div key={k} className="grid grid-cols-[1fr_72px_72px] items-center gap-2 text-sm">
        <span className="leading-tight">{c.label}</span>
        {c.sided ? <>
          <input className="input px-2 text-center" inputMode="decimal" placeholder="dir." aria-label={`${c.label} direito`} value={circ[k]?.right ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], right: e.target.value } })} />
          <input className="input px-2 text-center" inputMode="decimal" placeholder="esq." aria-label={`${c.label} esquerdo`} value={circ[k]?.left ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], left: e.target.value } })} />
        </> : <input className="input col-span-2 px-2 text-center" inputMode="decimal" placeholder="cm" aria-label={c.label} value={circ[k]?.value ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], value: e.target.value } })} />}
      </div>
    );
  };
  const group = (g: string) => Object.entries(CIRCUMFERENCES).filter(([, c]) => c.group === g).map(([k]) => circRow(k));

  const form = (
      <div className="space-y-3" data-testid="avaliacao-form">
        <section className="card space-y-3 p-4">
          <div className="grid grid-cols-3 gap-2">
            <div><label className="label" htmlFor="av-date">Data</label><input id="av-date" type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            <div><label className="label" htmlFor="av-w">Peso (kg)</label><input id="av-w" className="input" inputMode="decimal" placeholder="78,5" value={f.weightKg} onChange={(e) => setF({ ...f, weightKg: e.target.value.replace(".", ",") })} /></div>
            <div><label className="label" htmlFor="av-h">Altura (m)</label><input id="av-h" className="input" inputMode="numeric" placeholder="1,75" value={f.heightM} onChange={(e) => setF({ ...f, heightM: maskHeight(e.target.value) })} /></div>
          </div>
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2" data-testid="imc-peso-ideal">
            <div className="rounded-xl bg-white/60 px-3 py-2">IMC: <b>{live.bmi ? `${fmt(live.bmi, 1)} kg/m²` : "—"}</b>{live.bmiClass ? <span className="text-slate-500"> · {live.bmiClass}</span> : null}</div>
            <div className="rounded-xl bg-white/60 px-3 py-2">Peso ideal (IMC 18,5–24,9): <b>{live.idealWeight ? `${fmt(live.idealWeight.min, 1)} a ${fmt(live.idealWeight.max, 1)} kg` : "—"}</b></div>
          </div>
        </section>

        <section className="card p-4">
          <h3 className="mb-2 text-sm font-semibold">Circunferências (cm)</h3>
          <div className="grid gap-x-8 gap-y-1.5 lg:grid-cols-3">
            <div className="space-y-1.5"><div className="grid grid-cols-[1fr_72px_72px] gap-2 text-[11px] font-semibold uppercase text-slate-500"><span>Membros superiores</span><span className="text-center">Direito</span><span className="text-center">Esquerdo</span></div>{group("membros_sup")}</div>
            <div className="space-y-1.5"><div className="text-[11px] font-semibold uppercase text-slate-500">Tronco</div>{group("tronco")}</div>
            <div className="space-y-1.5"><div className="grid grid-cols-[1fr_72px_72px] gap-2 text-[11px] font-semibold uppercase text-slate-500"><span>Coxas</span><span className="text-center">Direita</span><span className="text-center">Esquerda</span></div>{group("membros_inf")}</div>
          </div>
        </section>

        <section className="card space-y-3 p-4">
          <h3 className="text-sm font-semibold">Composição corporal</h3>
          <div className="max-w-md"><label className="label" htmlFor="av-m">Fórmula utilizada</label>
            <select id="av-m" className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
              <optgroup label="Dobras cutâneas">{SKINFOLD_PROTOCOLS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>
              <optgroup label="Circunferências"><option value="WELTMAN">{WELTMAN.label}</option></optgroup>
              <option value="bioimpedancia">Bioimpedância</option><option value="">Não avaliada</option>
            </select></div>
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">Pregas cutâneas (mm){protocol ? <span className="ml-1 normal-case text-brand-700">· destacadas as {used.size} usadas em {protocol.label}</span> : null}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
              {SKINFOLD_ORDER.map((k) => (
                <div key={k} className={`flex flex-col justify-end rounded-xl p-1.5 ${used.has(k) ? "bg-brand-50 ring-1 ring-brand-500" : ""}`}>
                  <label className="label whitespace-nowrap" htmlFor={`sk-${k}`}>{SKINFOLD_SITES[k]}</label>
                  <input id={`sk-${k}`} className="input px-2" inputMode="decimal" value={skin[k] ?? ""} onChange={(e) => setSkin({ ...skin, [k]: e.target.value })} />
                </div>
              ))}
            </div>
            {protocol && patient.sex && <p className="mt-1 text-[11px] text-slate-500">{protocol.equation[patient.sex]} · {protocol.population}.{protocol.directPct ? "" : ` Conversão ${JP7_REFERENCES.siri.equation}.`}</p>}
          </div>
          {f.method === "WELTMAN" && patient.sex && <p className="text-xs text-slate-600">Weltman usa a circunferência do <b>abdômen</b>, o peso{patient.sex === "F" ? " e a altura" : ""}: {WELTMAN.equation[patient.sex]}. {WELTMAN.population}.</p>}
          {f.method === "bioimpedancia" && (
            <div className="grid grid-cols-2 gap-2"><div><label className="label" htmlFor="bia">% gordura (aparelho)</label><input id="bia" className="input" inputMode="decimal" value={f.bfPct} onChange={(e) => setF({ ...f, bfPct: e.target.value })} /></div><div><label className="label" htmlFor="biad">Aparelho/protocolo</label><input id="biad" className="input" value={f.device} onChange={(e) => setF({ ...f, device: e.target.value })} /></div></div>
          )}
          <ResultGrid s={live} />
        </section>
        <div className="flex gap-2"><button className="btn-primary" onClick={save}>{editing ? "Salvar alterações" : "Salvar avaliação"}</button>{editing && <button className="btn" onClick={() => { setEditing(null); setSkin({}); setCirc({}); setF((x) => ({ ...x, date: hojeSP(), weightKg: "", bfPct: "" })); }}>Cancelar</button>}</div>
      </div>
  );
  const items = list ? [...list].reverse() : null;
  return (
    <div className="space-y-4">
      {dialog}
      <Timeline title="Avaliação física" newLabel="Nova avaliação" adding={adding} setAdding={setAdding} form={form} testId="linha-avaliacao"
        empty="Nenhuma avaliação física registrada."
        items={items?.map((a) => {
          const prev = list!.filter((x) => x.date < a.date).pop();
          const fa = fatOf(a), fp = prev ? fatOf(prev) : null;
          const lean = a.weightKg && fa !== null ? a.weightKg * (1 - fa / 100) : null;
          const leanP = prev?.weightKg && fp !== null ? prev.weightKg * (1 - fp / 100) : null;
          const d = (x: number | null | undefined, y: number | null | undefined) => (x != null && y != null ? x - y : null);
          return {
            key: a.id, date: a.date, title: last?.id === a.id ? "Avaliação física (nova)" : "Avaliação física",
            chips: <>{a.weightKg != null && <span className="chip">{fmt(a.weightKg, 1)} kg</span>}{fa != null && <span className="chip">{fmt(fa, 1)}% gordura</span>}<span className="chip">{methodName(a.method)}</span>{a.status === "parcial" && <span className="chip">parcial</span>}</>,
            body: editing === a.id ? form : <div className="space-y-3">
              <AssessmentView a={{ status: a.status, method: methodName(a.method), weightKg: a.weightKg, bmi: a.result?.bmi ?? null, fatPct: fa, leanKg: lean, waistCm: a.circumferences.waist?.value ?? null, delta: prev ? { weightKg: d(a.weightKg, prev.weightKg), fatPct: d(fa, fp), leanKg: d(lean, leanP), waistCm: d(a.circumferences.waist?.value, prev.circumferences.waist?.value) } : null }} />
              <ResultGrid s={summaryOf(a, patient)} />
              <ResultBox a={a} />
            </div>,
            actions: editing === a.id ? undefined : <><button className="btn" onClick={() => startEdit(a)}><Pencil size={14} /> Editar</button><button className="btn-danger" onClick={() => confirm({ title: "Apagar esta avaliação?", danger: true, confirmLabel: "Apagar", message: `A avaliação de ${new Date(a.date + "T12:00").toLocaleDateString("pt-BR")} sai da linha do tempo, dos gráficos e da consulta desse dia. Fica guardada no histórico de alterações.`, onConfirm: async () => { await api(`/clinical/avaliacao/${a.id}`, { method: "DELETE" }); await load(); } })}><Trash2 size={14} /> Apagar</button></>,
          };
        }) ?? null}
      />
      <Evolucao list={list ?? []} patient={patient} />
    </div>
  );
}

/** Resultado: classificação pelo IMC, % e kg de massa gorda e magra, soma de dobras. */
function ResultGrid({ s }: { s: CompositionSummary }) {
  const cell = (label: string, value: string, id: string) => <div className="rounded-xl bg-white/70 px-3 py-2" data-testid={id}><div className="text-[11px] font-semibold uppercase text-slate-500">{label}</div><div className="num text-[15px] font-semibold text-navy-900">{value}</div></div>;
  const v = (x: number | null, d: number, u: string) => (x === null ? "—" : `${fmt(x, d)}${u}`);
  return (
    <div data-testid="resultado-composicao">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {cell("Classificação IMC", s.bmiClass ?? "—", "res-imc")}
        {cell("% Massa gorda", v(s.fatPct, 1, "%"), "res-pct-mg")}
        {cell("% Massa magra", v(s.leanPct, 1, "%"), "res-pct-mm")}
        {cell("Massa gorda", v(s.fatKg, 1, " kg"), "res-kg-mg")}
        {cell("Massa magra", v(s.leanKg, 1, " kg"), "res-kg-mm")}
        {cell("Soma de dobras", s.skinfoldSumMm === null ? "—" : `${fmt(s.skinfoldSumMm, 1)} mm`, "res-soma")}
      </div>
      {s.missing.length > 0 && <p className="mt-1 text-xs text-warn">Para calcular a composição ({s.methodLabel}) falta: {s.missing.join(", ")}.</p>}
    </div>
  );
}
const summaryOf = (a: Assessment, p: PatientInfo) => compositionSummary({ sex: p.sex, ageYears: p.birthDate ? ageOn(p.birthDate, new Date(a.date + "T12:00")) : null, knownFatPct: (a.result as { imported?: { bodyFatPct?: number } } | null)?.imported?.bodyFatPct ?? null, weightKg: a.weightKg, heightCm: a.heightCm, method: a.method, skinfolds: a.skinfolds, abdomenCm: a.circumferences.abdomen?.value ?? null, bioFatPct: a.bioimpedance?.bodyFatPct ?? null });
/** Altura em metros com a vírgula automática: 175 → 1,75 */
function maskHeight(s: string): string { const d = s.replace(/\D/g, "").slice(0, 3); return d.length <= 1 ? d : `${d[0]},${d.slice(1)}`; }

function ResultBox({ a }: { a: Assessment }) {
  const r = a.result?.skinfold ?? (a.result?.jp7 ? { ...a.result.jp7, protocol: "JP7" as const } : undefined);
  const label = r ? findSkinfoldProtocol(r.protocol)?.label : "";
  return (
    <div className="rounded-2xl bg-white/50 p-3 text-sm" data-testid="resultado-avaliacao">
      <div>Avaliação <b>{a.status}</b>{a.result?.bmi ? ` · IMC ${fmt(a.result.bmi, 1)} kg/m² (${bmiClass(a.result.bmi)})` : ""}</div>
      {r?.status === "parcial" && <div className="text-warn">Faltam para calcular o % de gordura: {r.missing.join(", ")}</div>}
      {r?.status === "completa" && (
        <div className="mt-1 space-y-0.5 text-xs">
          <div>{label} · Soma das {"sites" in r ? r.sites.length : 7} dobras: <b>{fmt(r.sumMm, 1)} mm</b></div>
          <div>Equação: {r.equation}{r.bodyDensity ? <> → densidade corporal <b>{fmt(r.bodyDensity, 5)} g/cm³</b></> : null}</div>
          <div>{r.conversionEquation ? `Conversão: ${r.conversionEquation} → ` : "Resultado: "}<b data-testid="pct-gordura">{fmt(r.bodyFatPct, 1)}% de gordura</b>{r.fatMassKg !== null ? ` · massa gorda ${fmt(r.fatMassKg, 1)} kg · massa magra ${fmt(r.leanMassKg, 1)} kg` : ""}</div>
          <div className="text-slate-500">Fonte: {r.source} População: {r.population}{r.outsideValidatedAge ? " — ATENÇÃO: idade fora da faixa validada" : ""}</div>
        </div>
      )}
    </div>
  );
}

function Evolucao({ list, patient }: { list: Assessment[]; patient: PatientInfo }) {
  const rows = useMemo(() => list.map((a) => ({ a, s: summaryOf(a, patient) })), [list, patient]);
  if (!list.length) return null;
  const pts = rows.filter(({ a }) => a.weightKg);
  type Row = { label: string; unit: string; dec: number; get: (x: (typeof rows)[number]) => number | null | undefined; downGood?: boolean };
  const circRows: Row[] = Object.entries(CIRCUMFERENCES).flatMap(([k, c]) => c.sided
    ? [{ label: `${c.label} D`, unit: "cm", dec: 1, get: (x) => x.a.circumferences[k]?.right }, { label: `${c.label} E`, unit: "cm", dec: 1, get: (x) => x.a.circumferences[k]?.left }] as Row[]
    : [{ label: c.label, unit: "cm", dec: 1, get: (x) => x.a.circumferences[k]?.value }] as Row[]);
  const groups: [string, Row[]][] = [
    ["Medidas e composição", [
      { label: "Peso", unit: "kg", dec: 1, get: (x) => x.a.weightKg, downGood: true },
      { label: "IMC", unit: "kg/m²", dec: 1, get: (x) => x.s.bmi, downGood: true },
      { label: "% Massa gorda", unit: "%", dec: 1, get: (x) => x.s.fatPct, downGood: true },
      { label: "% Massa magra", unit: "%", dec: 1, get: (x) => x.s.leanPct, downGood: false },
      { label: "Massa gorda", unit: "kg", dec: 1, get: (x) => x.s.fatKg, downGood: true },
      { label: "Massa magra", unit: "kg", dec: 1, get: (x) => x.s.leanKg, downGood: false },
      { label: "Soma de dobras", unit: "mm", dec: 1, get: (x) => x.s.skinfoldSumMm, downGood: true },
    ]],
    ["Circunferências (cm)", circRows],
    ["Dobras cutâneas (mm)", SKINFOLD_ORDER.map((k) => ({ label: SKINFOLD_SITES[k], unit: "mm", dec: 1, get: (x) => x.a.skinfolds[k] }))],
  ];
  const visible = groups.map(([g, rs]) => [g, rs.filter((r) => rows.some((x) => r.get(x) != null))] as [string, Row[]]).filter(([, rs]) => rs.length);
  const dt = (d: string) => new Date(d + "T12:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  return (
    <div className="card p-4" data-testid="evolucao-geral">
      <h3 className="mb-2 text-sm font-semibold">Evolução geral</h3>
      <EvolutionCharts points={pts.map(({ a, s }) => ({ date: a.date, weightKg: a.weightKg, fatPct: s.fatPct, leanKg: s.leanKg, fatKg: s.fatKg, bmi: s.bmi, skinSum: s.skinfoldSumMm, waistCm: a.circumferences.waist?.value ?? null, abdomenCm: a.circumferences.abdomen?.value ?? null }))} />
      <div className="overflow-x-auto">
        <table className="num w-full text-sm" data-testid="quadro-evolucao">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="py-1 pr-3 text-left font-semibold">Medida</th>
              {rows.map(({ a }) => <th key={a.id} className="px-2 py-1 text-right font-semibold">{dt(a.date)}</th>)}
              {rows.length > 1 && <th className="px-2 py-1 text-right font-semibold">Diferença</th>}
            </tr>
            <tr className="text-[11px] text-slate-500">
              <td className="pr-3">Método</td>
              {rows.map(({ a }, i) => { const changed = i > 0 && a.method && rows[i - 1].a.method && rows[i - 1].a.method !== a.method; return <td key={a.id} className="px-2 text-right">{methodName(a.method)}{changed && <span className="ml-1 text-warn" title="Método diferente da avaliação anterior: comparação limitada">⚠</span>}</td>; })}
              {rows.length > 1 && <td />}
            </tr>
          </thead>
          {visible.map(([g, rs]) => (
            <tbody key={g}>
              <tr><td colSpan={rows.length + 2} className="pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g}</td></tr>
              {rs.map((r) => {
                const vals = rows.map((x) => r.get(x) ?? null);
                const known = vals.filter((v): v is number => v !== null);
                const delta = known.length > 1 ? known[known.length - 1] - known[0] : null;
                const good = delta === null || delta === 0 || r.downGood === undefined ? null : (delta < 0) === r.downGood;
                return (
                  <tr key={r.label} className="border-t border-navy-900/[0.06]">
                    <td className="py-1 pr-3 text-left">{r.label}</td>
                    {vals.map((v, i) => <td key={i} className="px-2 py-1 text-right">{v === null ? "—" : fmt(v, r.dec)}</td>)}
                    {rows.length > 1 && <td className={`px-2 py-1 text-right font-semibold ${good === null ? "text-slate-600" : good ? "text-brand-700" : "text-over"}`}>{delta === null ? "—" : `${delta > 0 ? "+" : ""}${fmt(delta, r.dec)}`}</td>}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Diferença entre a primeira e a última avaliação com a medida. Verde: melhora · vermelho: piora (peso, gordura e medidas descendo; massa magra subindo).</p>
    </div>
  );
}
