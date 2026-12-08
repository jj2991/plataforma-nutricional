"use client";
import { useEffect, useMemo, useState } from "react";
import { CIRCUMFERENCES, JP7_REFERENCES, SKINFOLD_PROTOCOLS, SKINFOLD_SITES, findSkinfoldProtocol, isSkinfoldProtocol, skinfoldBodyFat, fmt, bmiClass, type JP7Result, type SkinfoldResult } from "@porcao/core";
import { Trash2 } from "lucide-react";
import { EvolutionCharts } from "./EvolutionCharts";
import { useConfirm } from "../ConfirmDialog";
import { Timeline } from "./Timeline";
import { AssessmentView } from "./views";
import { api, upload } from "@/lib/api-client";
import { parseNum } from "@/lib/num";
import type { PatientInfo } from "./PatientChart";

interface Assessment { id: string; date: string; weightKg: number | null; heightCm: number | null; method: string | null; status: string; circumferences: Record<string, { right?: number | null; left?: number | null; value?: number | null; point?: string | null }>; skinfolds: Record<string, number | null>; bioimpedance: { bodyFatPct?: number; device?: string } | null; result: { bmi?: number; jp7?: JP7Result; skinfold?: SkinfoldResult } | null }
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const fatOf = (a: Assessment) => (a.result?.skinfold?.status === "completa" ? a.result.skinfold.bodyFatPct : a.result?.jp7?.status === "completa" ? a.result.jp7.bodyFatPct : a.bioimpedance?.bodyFatPct ?? null);
const n = (s: string) => parseNum(s);

export function Avaliacao({ patient, newOn }: { patient: PatientInfo; newOn?: string }) {
  const [list, setList] = useState<Assessment[] | null>(null);
  const [adding, setAdding] = useState(!!newOn);
  const { confirm, dialog } = useConfirm();
  const [f, setF] = useState<Record<string, string>>({ date: newOn ?? hojeSP(), weightKg: "", heightCm: "", method: "JP7", bfPct: "", device: "" });
  const [circ, setCirc] = useState<Record<string, { right?: string; left?: string; value?: string; point?: string }>>({});
  const [skin, setSkin] = useState<Record<string, string>>({});
  const [last, setLast] = useState<Assessment | null>(null);
  const load = () => api<Assessment[]>(`/patients/${patient.id}/assessments`).then((l) => { setList(l); if (!l.length) setAdding(true); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const protocol = isSkinfoldProtocol(f.method) ? findSkinfoldProtocol(f.method)! : null;
  // Prévia ao vivo do % de gordura enquanto as dobras são digitadas
  const preview = useMemo(() => {
    if (!protocol) return null;
    const sk: Record<string, number | null> = {};
    for (const k of protocol.sites[patient.sex]) sk[k] = n(skin[k] ?? "");
    return skinfoldBodyFat({ protocol: protocol.id, sex: patient.sex, ageYears: patient.age, skinfolds: sk, weightKg: n(f.weightKg) });
  }, [protocol, skin, f.weightKg, patient.sex, patient.age]);

  async function save() {
    const circumferences: Assessment["circumferences"] = {};
    for (const [k, v] of Object.entries(circ)) circumferences[k] = { right: n(v.right ?? ""), left: n(v.left ?? ""), value: n(v.value ?? ""), point: v.point || null };
    const skinfolds: Record<string, number | null> = {};
    for (const k of protocol?.sites[patient.sex] ?? []) skinfolds[k] = n(skin[k] ?? "");
    const r = await api<Assessment>(`/patients/${patient.id}/assessments`, { body: {
      date: f.date, weightKg: n(f.weightKg), heightCm: n(f.heightCm), method: f.method || null, circumferences,
      skinfolds: protocol ? skinfolds : {}, bioimpedance: f.method === "bioimpedancia" ? { bodyFatPct: n(f.bfPct) ?? undefined, device: f.device } : null,
    } });
    setLast(r); setAdding(false); setSkin({}); setCirc({}); setF((x) => ({ ...x, weightKg: "", bfPct: "" })); load();
  }

  const form = (
      <div className="card space-y-3 p-4" data-testid="avaliacao-form">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <div><label className="label" htmlFor="av-date">Data</label><input id="av-date" type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div><label className="label" htmlFor="av-w">Peso (kg)</label><input id="av-w" className="input" inputMode="decimal" value={f.weightKg} onChange={(e) => setF({ ...f, weightKg: e.target.value })} /></div>
          <div><label className="label" htmlFor="av-h">Altura (cm)</label><input id="av-h" className="input" inputMode="decimal" value={f.heightCm} onChange={(e) => setF({ ...f, heightCm: e.target.value })} /></div>
          <div className="col-span-2"><label className="label" htmlFor="av-m">Composição corporal</label>
            <select id="av-m" className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
              <optgroup label="Dobras cutâneas">{[...SKINFOLD_PROTOCOLS].reverse().map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>
              <option value="bioimpedancia">Bioimpedância</option><option value="">Não avaliada</option>
            </select></div>
        </div>
        <details open>
          <summary className="cursor-pointer text-sm font-semibold">Circunferências (cm)</summary>
          <div className="mt-2 grid gap-x-6 gap-y-1.5 lg:grid-cols-2">
            {Object.entries(CIRCUMFERENCES).map(([k, c]) => (
              <div key={k} className="grid grid-cols-[96px_56px_56px_1fr] items-center gap-1.5 text-sm sm:grid-cols-[112px_64px_64px_1fr]">
                <span className="leading-tight">{c.label}</span>
                {c.sided ? <>
                  <input className="input px-2 text-center" inputMode="decimal" placeholder="dir." aria-label={`${c.label} direito`} value={circ[k]?.right ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], right: e.target.value } })} />
                  <input className="input px-2 text-center" inputMode="decimal" placeholder="esq." aria-label={`${c.label} esquerdo`} value={circ[k]?.left ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], left: e.target.value } })} />
                </> : <><input className="input px-2 text-center" inputMode="decimal" placeholder="cm" aria-label={c.label} value={circ[k]?.value ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], value: e.target.value } })} /><span aria-hidden /></>}
                <input className="input" placeholder={c.point} aria-label={`Ponto anatômico de ${c.label}`} title="Ponto anatômico medido" value={circ[k]?.point ?? ""} onChange={(e) => setCirc({ ...circ, [k]: { ...circ[k], point: e.target.value } })} />
              </div>
            ))}
          </div>
        </details>
        {protocol && (
          <div>
            <div className="text-sm font-semibold">Dobras cutâneas (mm) — {protocol.label}</div>
            <p className="text-[11px] text-slate-500">Preencha só as {protocol.sites[patient.sex].length} dobras deste protocolo ({patient.sex === "F" ? "feminino" : "masculino"}).</p>
            <div className="mt-1 grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
              {protocol.sites[patient.sex].map((k) => <div key={k}><label className="label" htmlFor={`sk-${k}`}>{SKINFOLD_SITES[k]}</label><input id={`sk-${k}`} className="input" inputMode="decimal" value={skin[k] ?? ""} onChange={(e) => setSkin({ ...skin, [k]: e.target.value })} /></div>)}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{protocol.equation[patient.sex]} · {protocol.population}.{protocol.directPct ? "" : ` Conversão ${JP7_REFERENCES.siri.equation}.`}</p>
            {preview?.status === "completa" && <p className="mt-1 text-sm">Prévia: <b>{fmt(preview.bodyFatPct, 1)}% de gordura</b> (Σ {fmt(preview.sumMm, 1)} mm){preview.outsideValidatedAge ? " · idade fora da faixa validada" : ""}</p>}
          </div>
        )}
        {f.method === "bioimpedancia" && (
          <div className="grid grid-cols-2 gap-2"><div><label className="label" htmlFor="bia">% gordura (aparelho)</label><input id="bia" className="input" inputMode="decimal" value={f.bfPct} onChange={(e) => setF({ ...f, bfPct: e.target.value })} /></div><div><label className="label" htmlFor="biad">Aparelho/protocolo</label><input id="biad" className="input" value={f.device} onChange={(e) => setF({ ...f, device: e.target.value })} /></div></div>
        )}
        <button className="btn-primary" onClick={save}>Salvar avaliação</button>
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
            chips: <>{a.weightKg != null && <span className="chip">{fmt(a.weightKg, 1)} kg</span>}{fa != null && <span className="chip">{fmt(fa, 1)}% gordura</span>}<span className="chip">{findSkinfoldProtocol(a.method ?? "")?.label ?? a.method ?? "sem composição"}</span>{a.status === "parcial" && <span className="chip">parcial</span>}</>,
            body: <div className="space-y-3">
              <AssessmentView a={{ status: a.status, method: findSkinfoldProtocol(a.method ?? "")?.label ?? a.method, weightKg: a.weightKg, bmi: a.result?.bmi ?? null, fatPct: fa, leanKg: lean, waistCm: a.circumferences.waist?.value ?? null, delta: prev ? { weightKg: d(a.weightKg, prev.weightKg), fatPct: d(fa, fp), leanKg: d(lean, leanP), waistCm: d(a.circumferences.waist?.value, prev.circumferences.waist?.value) } : null }} />
              <ResultBox a={a} />
            </div>,
            actions: <button className="btn-danger" onClick={() => confirm({ title: "Apagar esta avaliação?", danger: true, confirmLabel: "Apagar", message: `A avaliação de ${new Date(a.date + "T12:00").toLocaleDateString("pt-BR")} sai da linha do tempo, dos gráficos e da consulta desse dia. Fica guardada no histórico de alterações.`, onConfirm: async () => { await api(`/clinical/avaliacao/${a.id}`, { method: "DELETE" }); await load(); } })}><Trash2 size={14} /> Apagar</button>,
          };
        }) ?? null}
      />
      <Evolucao list={list ?? []} />
      <Fotos patient={patient} />
    </div>
  );
}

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

function Evolucao({ list }: { list: Assessment[] }) {
  const pts = list.filter((a) => a.weightKg);
  const fat = (a: Assessment) => (a.result?.skinfold?.status === "completa" ? a.result.skinfold.bodyFatPct : a.result?.jp7?.status === "completa" ? a.result.jp7.bodyFatPct : a.bioimpedance?.bodyFatPct ?? null);
  return (
    <div className="card p-4">
      <h3 className="mb-2 text-sm font-semibold">Evolução</h3>
      <EvolutionCharts points={pts.map((a) => ({ date: a.date, weightKg: a.weightKg, fatPct: fat(a), leanKg: a.weightKg && fat(a) !== null ? a.weightKg * (1 - fat(a)! / 100) : null, waistCm: a.circumferences.waist?.value ?? null }))} />
      <table className="num w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500"><th>Data</th><th>Peso</th><th>IMC</th><th>Cintura</th><th>% gordura</th><th>Massa magra</th><th>Método</th><th>Situação</th></tr></thead>
        <tbody>
          {list.map((a, i) => {
            const changed = i > 0 && (list[i - 1].method ?? "") !== (a.method ?? "") && a.method && list[i - 1].method;
            return (
              <tr key={a.id} className="border-t border-navy-900/[0.06]">
                <td>{new Date(a.date + "T12:00").toLocaleDateString("pt-BR")}</td><td>{fmt(a.weightKg, 1)} kg</td><td>{fmt(a.result?.bmi, 1)}</td><td>{fmt(a.circumferences.waist?.value, 1)}</td>
                <td>{fmt(fat(a), 1)}%</td><td>{a.weightKg && fat(a) !== null ? `${fmt(a.weightKg * (1 - fat(a)! / 100), 1)} kg` : "—"}</td><td>{findSkinfoldProtocol(a.method ?? "")?.label ?? a.method ?? "—"}{changed && <span className="ml-1 text-warn" title="Método diferente da avaliação anterior: comparação limitada">⚠ mudou</span>}</td><td>{a.status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Fotos({ patient }: { patient: PatientInfo }) {
  const [photos, setPhotos] = useState<{ id: string; fileId: string; position: string; takenOn: string }[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [pos, setPos] = useState("frente"); const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [consent, setConsent] = useState(false);
  const [cmp, setCmp] = useState<{ a?: string; b?: string }>({});
  const load = async () => {
    const ps = await api(`/patients/${patient.id}/photos`); setPhotos(ps);
    const u: Record<string, string> = {};
    for (const p of ps) u[p.fileId] = (await api(`/files/${p.fileId}/url`)).url;
    setUrls(u);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const positions = [...new Set(photos.map((p) => p.position))];
  const byPos = (p: string) => photos.filter((x) => x.position === p);
  return (
    <div className="card space-y-2 p-4">
      <h3 className="text-sm font-semibold">Fotos de evolução</h3>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <div><label className="label" htmlFor="ph-pos">Posição</label><input id="ph-pos" list="posicoes" className="input w-36" value={pos} onChange={(e) => setPos(e.target.value)} /><datalist id="posicoes"><option>frente</option><option>perfil</option><option>costas</option></datalist></div>
        <div><label className="label" htmlFor="ph-date">Data</label><input id="ph-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <label className="flex items-center gap-1"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Paciente autorizou o registro</label>
        <label className="btn">Enviar foto<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; const up = await upload(file, patient.id); await api(`/patients/${patient.id}/photos`, { body: { fileId: up.id, position: pos, takenOn: date, consent } }); load(); }} /></label>
      </div>
      {positions.map((p) => (
        <div key={p}>
          <div className="text-xs font-semibold uppercase text-slate-500">{p}</div>
          <div className="flex gap-2 overflow-x-auto">{byPos(p).map((x) => (
            <button key={x.id} className={`shrink-0 rounded border-2 ${cmp.a === x.id || cmp.b === x.id ? "border-brand-600" : "border-transparent"}`} onClick={() => setCmp((c) => (!c.a || c.b ? { a: x.id } : { ...c, b: x.id }))}>
              {urls[x.fileId] && <img src={urls[x.fileId]} alt={`${p} ${x.takenOn}`} className="h-28 w-auto rounded" />}<div className="text-[11px]">{new Date(x.takenOn + "T12:00").toLocaleDateString("pt-BR")}</div>
            </button>
          ))}</div>
        </div>
      ))}
      {cmp.a && cmp.b && (() => { const A = photos.find((x) => x.id === cmp.a)!, B = photos.find((x) => x.id === cmp.b)!; return A.position !== B.position ? <p className="text-sm text-warn">Compare fotos da mesma posição.</p> : (
        <div className="grid grid-cols-2 gap-2">{[A, B].map((x) => <figure key={x.id}><img src={urls[x.fileId]} alt="" className="w-full rounded" /><figcaption className="text-center text-xs">{new Date(x.takenOn + "T12:00").toLocaleDateString("pt-BR")}</figcaption></figure>)}</div>
      ); })()}
      <p className="text-[11px] text-slate-500">Fotos ficam em armazenamento privado e são exibidas por links temporários. Avaliação automatizada por imagem: nenhum fornecedor validado integrado.</p>
    </div>
  );
}
