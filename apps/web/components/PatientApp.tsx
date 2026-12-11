"use client";
/**
 * Aplicativo do paciente (versão web). O app Expo em apps/mobile consome a mesma API.
 * Só visualização (pedido do Jorge, 11/12): três abas — Início, Meu plano e Evolução. Quem edita é o nutricionista.
 */
import { useEffect, useMemo, useState } from "react";
import { itemText, computeSlot, fmt, referenceOption, slotHeading, sortSlots, type DayPlan, type PlanDocument, type Totals } from "@porcao/core";
import { api } from "@/lib/api-client";
import { EvolutionCharts } from "./patient/EvolutionCharts";
import { ComparisonView } from "./patient/ComparisonView";
import { waPhone } from "./patient/Comparador";
import { compareAssessments, shortDate, type AssessmentLike, type Comparison, type PatientLike } from "@/lib/assessment-compare";
import { BeforeAfter, type BeforeAfterData } from "./BeforeAfter";
import { MacroLine } from "./Nutrition";
import { BRAND } from "@/lib/brand";
import { BookOpenText, CalendarDays, ChevronDown, Download, House, MessageCircle, TrendingUp } from "lucide-react";

type Tab = "inicio" | "plano" | "evolucao";
const TABS: { key: Tab; label: string; Icon: typeof House }[] = [
  { key: "inicio", label: "Início", Icon: House },
  { key: "plano", label: "Meu plano", Icon: BookOpenText },
  { key: "evolucao", label: "Evolução", Icon: TrendingUp },
];

interface Today {
  patientId: string; name: string;
  plan: { id: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals> } | null;
  beforeAfter?: BeforeAfterData | null;
  evolution?: { patient: PatientLike; assessments: AssessmentLike[] } | null;
  nextVisit?: { startsAt: string; forecast: boolean; modality: string } | null;
  contact?: { name: string; phone: string; instagram: string; location: string | null } | null;
}

export function todaysDay(doc: PlanDocument, date = new Date()): DayPlan | undefined {
  return doc.days.find((d) => d.weekdays.includes(date.getDay())) ?? doc.days.find((d) => !d.weekdays.length) ?? doc.days[0];
}

/** Com `previewPatientId`, o nutricionista vê exatamente a tela do paciente. */
export function PatientApp({ previewPatientId }: { previewPatientId?: string } = {}) {
  const [t, setT] = useState<Today | null>(null);
  const [tab, setTab] = useState<Tab>("inicio");
  useEffect(() => { api<Today>(previewPatientId ? `/patients/${previewPatientId}/app-preview` : "/app/today").then(setT); }, [previewPatientId]);
  if (!t) return <div className="p-6 text-sm text-slate-500">Carregando…</div>;
  const go = (x: Tab) => { setTab(x); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); };
  return (
    <div>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-navy-900/[0.92] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white backdrop-blur-2xl backdrop-saturate-150">
        <div className="flex items-center gap-3"><img src={BRAND.logo.green} alt="Logo" className="h-8 w-auto" /><div><div className="text-[11px] font-medium uppercase tracking-wider text-white/60">{new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</div><div className="text-[17px] font-semibold">Olá, {t.name.split(" ")[0]}</div></div></div>
        {!previewPatientId && <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 transition active:scale-95" onClick={async () => { await api("/auth/logout", { method: "POST" }); location.href = "/entrar"; }}>Sair</button>}
      </header>
      <div className="p-4 pb-28">
        {tab === "inicio" && <Inicio t={t} go={go} />}
        {tab === "plano" && <Plano t={t} />}
        {tab === "evolucao" && <Evolucao t={t} />}
      </div>
      <nav className="glass bg-white/80 fixed bottom-3 left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[25rem] -translate-x-1/2 rounded-[26px] px-1 py-1.5">
        {TABS.map(({ key, label, Icon }) => <button key={key} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-semibold transition active:scale-95 ${tab === key ? "text-brand-700" : "text-slate-500"}`} onClick={() => go(key)}><Icon aria-hidden size={22} strokeWidth={tab === key ? 2.4 : 1.8} />{label}</button>)}
      </nav>
    </div>
  );
}

// ───────────── Início ─────────────
function Inicio({ t, go }: { t: Today; go: (x: Tab) => void }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const now = new Date().toTimeString().slice(0, 5);
  const slots = day ? sortSlots(day.slots) : [];
  const timed = slots.filter((s) => s.time);
  const next = timed.find((s) => s.time >= now) ?? timed[0] ?? slots[0];
  const c = useEvolution(t);
  const last = c?.points.at(-1);
  const wa = waPhone(t.contact?.phone ?? null);
  return (
    <div className="space-y-4" data-testid="inicio-paciente">
      <ProximaVisita t={t} />
      {next ? (
        <button type="button" onClick={() => go("plano")} className="block w-full rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-left text-white shadow-[0_12px_30px_-12px_rgba(52,119,63,0.7)] transition active:scale-[0.99] [&_b]:text-white" data-testid="proxima-refeicao">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/75">Próxima refeição{next.time ? ` · ${next.time}` : ""}</div>
          <div className="text-xl font-bold">{next.label}</div>
          <ul className="mt-1 text-sm">{referenceOption(next)?.items.map((i) => { const x = itemText(i); return <li key={i.id} className="whitespace-pre-line">{x.text}{x.quantity && <> — <b>{x.quantity}</b></>}</li>; })}</ul>
          <div className="mt-2 text-xs font-semibold text-white/80">Ver plano completo ›</div>
        </button>
      ) : !t.plan && <p className="rounded-2xl bg-white/50 p-3 text-sm">Seu plano alimentar ainda não foi liberado. Assim que o seu nutricionista publicar, ele aparece aqui.</p>}
      {last && c && (
        <button type="button" className="card block w-full p-4 text-left transition active:scale-[0.99]" onClick={() => go("evolucao")} data-testid="ultima-avaliacao">
          <div className="flex items-center justify-between"><span className="font-semibold">Última avaliação</span><span className="text-xs text-slate-500">{shortDate(last.date)}</span></div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Stat label="Peso" value={last.weightKg} unit="kg" delta={since(c, "weightKg")} downGood />
            <Stat label="Gordura" value={last.fatPct} unit="%" delta={since(c, "fatPct")} downGood />
            <Stat label="Massa magra" value={last.leanKg} unit="kg" delta={since(c, "leanKg")} downGood={false} />
          </div>
          {c.points.length > 1 && <div className="mt-2 text-[11px] text-slate-500">Diferença desde a primeira avaliação com a medida</div>}
          <div className="mt-1 text-xs font-semibold text-brand-700">Ver minha evolução ›</div>
        </button>
      )}
      {t.beforeAfter && <BeforeAfter d={t.beforeAfter} compact />}
      {wa && (
        <a className="card flex items-center gap-3 p-4 transition active:scale-[0.99]" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" data-testid="falar-nutricionista">
          <span className="grid size-10 place-items-center rounded-full bg-[#25D366]/15 text-[#128C7E]"><MessageCircle size={20} aria-hidden /></span>
          <span className="flex-1"><span className="block font-semibold">Falar com {t.contact?.name ? t.contact.name.split(" ")[0] : "o nutricionista"}</span><span className="block text-xs text-slate-500">Dúvidas sobre o plano ou para remarcar, pelo WhatsApp</span></span>
          <span className="text-slate-400">›</span>
        </a>
      )}
    </div>
  );
}

function ProximaVisita({ t }: { t: Today }) {
  const v = t.nextVisit;
  if (!v) return null;
  const d = new Date(v.startsAt);
  const data = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const online = /online|video|vídeo|tele/i.test(v.modality);
  return (
    <section className="card flex items-center gap-3 p-4" data-testid="proxima-consulta">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-navy-900/[0.06] text-navy-900"><CalendarDays size={20} aria-hidden /></span>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{v.forecast ? "Previsão de retorno" : "Próxima consulta"}</div>
        <div className="font-semibold first-letter:uppercase">{data}{!v.forecast && ` às ${hora}`}</div>
        <div className="text-xs text-slate-500">{v.forecast ? "Seu nutricionista vai entrar em contato para confirmar o horário." : [online ? "Online" : "Presencial", !online && t.contact?.location].filter(Boolean).join(" · ")}</div>
      </div>
    </section>
  );
}

// ───────────── Meu plano ─────────────
function Plano({ t }: { t: Today }) {
  if (!t.plan) return <p className="rounded-2xl bg-white/50 p-3 text-sm">Seu plano alimentar ainda não foi liberado. Assim que o seu nutricionista publicar, ele aparece aqui.</p>;
  const doc = t.plan.document;
  return (
    <div className="space-y-4" data-testid="plano-paciente">
      <div className="flex items-center justify-between gap-2">
        <div><h2 className="text-base font-semibold">Meu plano alimentar</h2><div className="text-xs text-slate-500">Versão {t.plan.versionNumber} · atualizado em {new Date(t.plan.validFrom + "T12:00").toLocaleDateString("pt-BR")}</div></div>
        <a className="btn shrink-0" href={`/api/pdf/${t.plan.id}`} target="_blank" rel="noreferrer"><Download size={16} aria-hidden /> PDF</a>
      </div>
      {doc.days.map((d) => (
        <section key={d.id}>
          {doc.days.length > 1 && <h3 className="mb-1 text-sm font-semibold text-slate-600">{d.name}</h3>}
          {doc.showNutrientsToPatient && t.plan!.totalsByDay[d.id] && <MacroLine t={t.plan!.totalsByDay[d.id]} className="mb-2" />}
          {sortSlots(d.slots).map((s) => (
            <div key={s.id} className="mb-2 card p-3" data-testid="slot-paciente" data-slot={s.label}>
              <div className="flex justify-between"><b>{slotHeading(s)}</b>{doc.showNutrientsToPatient && <span className="text-xs text-slate-500">{fmt(computeSlot(s).energy_kcal.value)} kcal</span>}</div>
              {s.options.map((o, idx) => (
                <div key={o.id} className={idx ? "mt-2 border-t border-dashed border-slate-300 pt-2" : ""}>
                  {s.options.length > 1 && <div className="text-xs font-semibold text-brand-800">{idx === 0 ? "Opção 1" : `ou Opção ${idx + 1} (substituição)`}: {o.name}</div>}
                  <ul className="text-sm">{o.items.map((i) => { const x = itemText(i); return <li key={i.id} className="flex justify-between gap-2"><span className="whitespace-pre-line">{x.text}</span>{x.quantity && <b className="num shrink-0" data-testid="qtd">{x.quantity}</b>}</li>; })}</ul>
                  {o.notes && <p className="whitespace-pre-line text-xs text-slate-500">{o.notes}</p>}
                </div>
              ))}
              {s.notes && <p className="mt-1 whitespace-pre-line text-xs text-slate-600" data-testid="obs-refeicao"><b>Observação:</b> {s.notes}</p>}
            </div>
          ))}
        </section>
      ))}
      {doc.guidance && <section className="card p-4 text-sm"><b>Orientações do nutricionista</b><p className="mt-1 whitespace-pre-wrap">{doc.guidance}</p></section>}
    </div>
  );
}

// ───────────── Evolução ─────────────
type PointKey = "weightKg" | "fatPct" | "leanKg" | "fatKg" | "waistCm";
function useEvolution(t: Today): Comparison | null {
  const ev = t.evolution;
  return useMemo(() => (ev && ev.assessments.length ? compareAssessments(ev.assessments, ev.patient) : null), [ev]);
}
/** Diferença entre a primeira e a última avaliação que têm a medida. */
function since(c: Comparison, k: PointKey): number | null {
  const known = c.points.map((p) => p[k]).filter((v): v is number => typeof v === "number");
  return known.length > 1 ? known[known.length - 1] - known[0] : null;
}

function Stat({ label, value, unit, delta, downGood }: { label: string; value: number | null | undefined; unit: string; delta?: number | null; downGood?: boolean }) {
  const has = typeof value === "number" && Number.isFinite(value);
  const good = delta == null || Math.abs(delta) < 1e-9 || downGood === undefined ? null : (delta < 0) === downGood;
  return (
    <div className="rounded-2xl bg-navy-900/[0.04] px-2 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="num text-base font-bold">{has ? fmt(value as number, 1) : "—"}{has && unit && <span className="ml-0.5 text-[11px] font-medium text-slate-500">{unit}</span>}</div>
      {delta != null && <div className={`num text-[11px] font-semibold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{delta > 0 ? "+" : ""}{fmt(delta, 1)} {unit}</div>}
    </div>
  );
}

function Evolucao({ t }: { t: Today }) {
  const ev = t.evolution;
  const c = useEvolution(t);
  const sorted = useMemo(() => [...(ev?.assessments ?? [])].sort((a, b) => a.date.localeCompare(b.date)), [ev]);
  // Primeira × última: só as medidas que existem nas duas (sem linhas de "—")
  const firstLast = useMemo(() => {
    if (!ev || sorted.length < 2) return null;
    const fl = compareAssessments([sorted[0], sorted[sorted.length - 1]], ev.patient);
    const groups = fl.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => r.values.every((v) => v !== null)) })).filter((g) => g.rows.length);
    return groups.length ? { ...fl, groups, points: [] } : null;
  }, [ev, sorted]);
  const [hist, setHist] = useState(false);
  if (!ev || !c) return <p className="rounded-2xl bg-white/50 p-3 text-sm">Ainda não há avaliações físicas registradas.</p>;
  const pts = c.points;
  const last = pts[pts.length - 1];
  const pdf = `/api/avaliacoes/${t.patientId}?ids=${sorted.map((a) => a.id).join(",")}&dl=1`;
  return (
    <div className="space-y-4" data-testid="evolucao-paciente">
      <section className="card p-4">
        <div className="flex items-center justify-between"><span className="font-semibold">Última avaliação</span><span className="text-xs text-slate-500">{shortDate(last.date)}</span></div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <Stat label="Peso" value={last.weightKg} unit="kg" delta={since(c, "weightKg")} downGood />
          <Stat label="Gordura" value={last.fatPct} unit="%" delta={since(c, "fatPct")} downGood />
          <Stat label="Massa magra" value={last.leanKg} unit="kg" delta={since(c, "leanKg")} downGood={false} />
          <Stat label="Massa gorda" value={last.fatKg} unit="kg" delta={since(c, "fatKg")} downGood />
          <Stat label="Cintura" value={last.waistCm} unit="cm" delta={since(c, "waistCm")} downGood />
          <Stat label="IMC" value={last.bmi} unit="" />
        </div>
        {pts.length > 1 && <p className="mt-2 text-[11px] text-slate-500">Diferença desde a primeira avaliação com a medida · {sorted.length} avaliações</p>}
        <a className="btn mt-3 w-full justify-center" href={pdf} target="_blank" rel="noreferrer" data-testid="pdf-evolucao"><Download size={16} aria-hidden /> Baixar PDF da evolução</a>
      </section>
      {pts.length > 1 && <section><h2 className="mb-2 text-base font-semibold">Gráficos</h2><EvolutionCharts compact points={pts.filter((p) => p.weightKg !== null || p.fatPct !== null || p.waistCm !== null)} /></section>}
      {firstLast && (
        <section className="card p-4">
          <h2 className="mb-2 text-base font-semibold">Primeira × última avaliação</h2>
          <ComparisonView c={firstLast} testId="quadro-paciente" footnote="Só as medidas feitas nas duas avaliações." />
        </section>
      )}
      <section className="card p-4">
        <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setHist(!hist)} aria-expanded={hist} data-testid="historico-toggle">
          <span className="text-base font-semibold">Histórico de avaliações</span>
          <span className="flex items-center gap-1 text-xs text-slate-500">{sorted.length}<ChevronDown size={18} className={`transition ${hist ? "rotate-180" : ""}`} aria-hidden /></span>
        </button>
        {hist && (
          <table className="num mt-2 w-full text-sm" data-testid="historico">
            <thead><tr className="text-xs text-slate-500"><th className="py-1 text-left font-semibold">Data</th><th className="text-right font-semibold">Peso</th><th className="text-right font-semibold">% gordura</th><th className="text-right font-semibold">Cintura</th></tr></thead>
            <tbody>{[...pts].reverse().map((p, i) => <tr key={i} className="border-t border-navy-900/[0.06]"><td className="py-1">{shortDate(p.date)}</td><td className="text-right">{p.weightKg == null ? "—" : `${fmt(p.weightKg, 1)} kg`}</td><td className="text-right">{p.fatPct == null ? "—" : `${fmt(p.fatPct, 1)}%`}</td><td className="text-right">{p.waistCm == null ? "—" : `${fmt(p.waistCm, 1)} cm`}</td></tr>)}</tbody>
          </table>
        )}
      </section>
      <p className="text-center text-[11px] text-slate-500">Somente visualização. As avaliações são registradas pelo seu nutricionista.</p>
    </div>
  );
}
