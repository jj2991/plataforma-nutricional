"use client";
/**
 * Aplicativo do paciente (versão web). O app Expo em apps/mobile consome a mesma API.
 * Só visualização. Abas (pedido do Jorge, 14/12): Início (dieta atual com a próxima refeição + última
 * avaliação), Dieta (refeições fechadas que abrem ao clicar, salvar e enviar PDF), Avaliações (todas, por
 * data, PDF de cada uma e comparador) e Seu nutri (Dados profissionais, sem o CPF).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { itemText, fmt, referenceOption, slotHeading, sortSlots, type DayPlan, type MealSlot, type PlanDocument, type Totals } from "@porcao/core";
import { api } from "@/lib/api-client";
import { ComparisonView } from "./patient/ComparisonView";
import { NoticePopup, type Notice } from "./notice/NoticePopup";
import { Comparador, waPhone } from "./patient/Comparador";
import type { PatientInfo } from "./patient/PatientChart";
import { compareAssessments, methodName, shortDate, summaryOf, type AssessmentLike, type PatientLike } from "@/lib/assessment-compare";
import { BRAND } from "@/lib/brand";
import { sendPdf } from "@/lib/share-pdf";
import { useThemePref } from "@/lib/theme";
import { Eye, Moon, Sun } from "lucide-react";
import { AtSign, BookOpenText, CalendarCheck, CalendarClock, ChevronLeft, ChevronRight, ChevronDown, Download, House, Mail, MapPin, MessageCircle, Ruler, Send, UserRound } from "lucide-react";

type Tab = "inicio" | "dieta" | "avaliacoes" | "nutri";
const TABS: { key: Tab; label: string; Icon: typeof House }[] = [
  { key: "inicio", label: "Início", Icon: House },
  { key: "dieta", label: "Dieta", Icon: BookOpenText },
  { key: "avaliacoes", label: "Avaliações", Icon: Ruler },
  { key: "nutri", label: "Seu nutri", Icon: UserRound },
];

interface Contact { name: string; crn?: string; phone: string; email?: string; instagram: string; address?: string; city?: string; location: string | null }
interface Today {
  patientId: string; name: string;
  plan: { id: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals> } | null;
  evolution?: { patient: PatientLike; assessments: AssessmentLike[] } | null;
  contact?: Contact | null;
  visits?: { appointment: { startsAt: string; modality: string } | null; forecast: { startsAt: string } | null } | null;
}

export function todaysDay(doc: PlanDocument, date = new Date()): DayPlan | undefined {
  return doc.days.find((d) => d.weekdays.includes(date.getDay())) ?? doc.days.find((d) => !d.weekdays.length) ?? doc.days[0];
}
/** Próxima refeição: a primeira com horário a partir de agora; depois da última do dia, a primeira de amanhã. */
function nextSlot(slots: MealSlot[], now = new Date().toTimeString().slice(0, 5)) {
  const timed = slots.filter((s) => s.time);
  return timed.find((s) => s.time >= now) ?? timed[0] ?? slots[0];
}
const APP_CACHE = "porcao:app-hoje";
const loadNotices = () => api<Notice[]>("/app/notices");
const firstName = (n: string) => n.split(" ")[0];
const fileSlug = (n: string) => firstName(n).normalize("NFD").replace(/[^\w]/g, "").toLowerCase();


/** Com `previewPatientId`, o nutricionista vê exatamente a tela do paciente. */
export function PatientApp({ previewPatientId }: { previewPatientId?: string } = {}) {
  const [t, setT] = useState<Today | null>(null);
  const [tab, setTab] = useState<Tab>("inicio");
  /** Refeição ou avaliação que deve abrir ao trocar de aba (clique no resumo do Início). */
  const [focus, setFocus] = useState<string | null>(null);
  // iPhone (iOS 26): a barra de status pega a cor do que está fixo no topo e desfoca o conteúdo que passa por
  // baixo dela. Fundo azul-marinho no html + faixa sólida fixa na área da barra = topo sem embaçado (Jorge, 16/12).
  useEffect(() => { if (previewPatientId) return; document.documentElement.classList.add("app-paciente"); return () => document.documentElement.classList.remove("app-paciente"); }, [previewPatientId]);
  // Abre na hora com os dados da última visita (guardados neste aparelho) e atualiza em seguida (Jorge, 16/12: velocidade).
  useEffect(() => {
    if (previewPatientId) { api<Today>(`/patients/${previewPatientId}/app-preview`).then(setT); return; }
    try { const c = localStorage.getItem(APP_CACHE); if (c) setT((x) => x ?? JSON.parse(c)); } catch { /* cache inválido: ignora */ }
    api<Today>("/app/today").then((x) => { setT(x); try { localStorage.setItem(APP_CACHE, JSON.stringify(x)); } catch { /* sem espaço: segue sem cache */ } });
  }, [previewPatientId]);
  if (!t) return (
    <div aria-busy="true" aria-label="Carregando">
      <div className="h-[calc(env(safe-area-inset-top)+4.25rem)] bg-navy-900" />
      <div className="space-y-4 p-4">{[7, 16, 12].map((h) => <div key={h} className="animate-pulse rounded-3xl bg-navy-900/[0.07]" style={{ height: `${h}rem` }} />)}</div>
    </div>
  );
  const go = (x: Tab, f: string | null = null) => { setFocus(f); setTab(x); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); };
  return (
    <div>
      {!previewPatientId && <NoticePopup load={loadNotices} />}
      {!previewPatientId && <div aria-hidden className="fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-navy-900" data-testid="faixa-status" />}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-navy-900 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] text-white">
        <div className="flex items-center gap-3"><img src={BRAND.logo.green} alt="Logo" className="h-8 w-auto" /><div><div className="text-[11px] font-medium uppercase tracking-wider text-white/80">{new Date().toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "long" })}</div><div className="text-[17px] font-semibold">Olá, {firstName(t.name)}</div></div></div>
        <div className="flex items-center gap-2">
        <ThemeToggle />
        {!previewPatientId && <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 transition active:scale-95" onClick={async () => { try { localStorage.removeItem(APP_CACHE); } catch { /* ok */ } await api("/auth/logout", { method: "POST" }); location.href = "/entrar"; }}>Sair</button>}
        </div>
      </header>
      <div className="p-4 pb-28">
        {tab === "inicio" && <Inicio t={t} go={go} />}
        {tab === "dieta" && <Dieta t={t} focus={focus} />}
        {tab === "avaliacoes" && <Avaliacoes t={t} focus={focus} />}
        {tab === "nutri" && <SeuNutri c={t.contact ?? null} />}
      </div>
      <nav className="glass bg-white/80 fixed bottom-3 left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[25rem] -translate-x-1/2 rounded-[26px] px-1 py-1.5">
        {TABS.map(({ key, label, Icon }) => <button key={key} data-testid={`aba-${key}`} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-semibold transition active:scale-95 ${tab === key ? "text-brand-700" : "text-slate-500"}`} onClick={() => go(key)}><Icon aria-hidden size={22} strokeWidth={tab === key ? 2.4 : 1.8} />{label}</button>)}
      </nav>
    </div>
  );
}

/** Um toque alterna claro ⇄ escuro (pedido do Jorge, 16/12): no escuro mostra o sol (vai para o claro), no claro mostra a lua. */
function ThemeToggle() {
  const [pref, setPref] = useThemePref();
  const [dark, setDark] = useState(true);
  useEffect(() => { setDark(document.documentElement.classList.contains("tema-escuro")); }, [pref]);
  const label = dark ? "Mudar para o modo claro" : "Mudar para o modo escuro";
  return (
    <button type="button" className="grid size-8 place-items-center rounded-full bg-white/10 text-white/90 transition active:scale-90" onClick={() => setPref(dark ? "claro" : "escuro")} aria-label={label} title={label} data-testid="app-tema" data-tema={dark ? "escuro" : "claro"}>
      {dark ? <Sun size={17} aria-hidden /> : <Moon size={16} aria-hidden />}
    </button>
  );
}

const SEM_PLANO = <p className="rounded-2xl bg-white/50 p-3 text-sm">Sua dieta ainda não foi liberada. Assim que o seu nutricionista salvar, ela aparece aqui.</p>;
const SEM_AVALIACAO = <p className="rounded-2xl bg-white/50 p-3 text-sm">Ainda não há avaliações físicas registradas.</p>;

// ───────────── Início ─────────────
function Inicio({ t, go }: { t: Today; go: (x: Tab, f?: string | null) => void }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const slots = day ? sortSlots(day.slots) : [];
  const next = nextSlot(slots);
  const list = useMemo(() => [...(t.evolution?.assessments ?? [])].sort((a, b) => a.date.localeCompare(b.date)), [t.evolution]);
  const last = list.at(-1);
  const s = last && t.evolution ? summaryOf(last, t.evolution.patient) : null;
  return (
    <div className="space-y-4" data-testid="inicio-paciente">
      <Visitas t={t} />
      {!t.plan ? SEM_PLANO : next && <ProximaRefeicao slots={slots} next={next} go={go} />}
      {!last || !s ? SEM_AVALIACAO : <ComparacaoBreve t={t} list={list} go={go} />}
    </div>
  );
}

/** Próxima refeição, com setas para ver a anterior e a seguinte (dá a volta no dia). */
function ProximaRefeicao({ slots, next, go }: { slots: MealSlot[]; next: MealSlot; go: (x: Tab, f?: string | null) => void }) {
  const start = Math.max(0, slots.findIndex((x) => x.id === next.id));
  const [i, setI] = useState(start);
  const sl = slots[i] ?? next;
  const n = slots.length;
  const titulo = sl.id === next.id ? "Próxima refeição" : "Refeição";
  // Arrastar para o lado troca de refeição (as setas continuam). Um arrasto não abre a dieta.
  // O conteúdo acompanha o dedo direto no DOM (sem re-renderizar a cada quadro) e troca com um
  // deslize curto de 120 ms na GPU (Jorge, 16/12: "mais rápida e mais fluida").
  const touch = useRef<{ x: number; y: number; swiped: boolean; horiz: boolean | null; dx: number; t: number } | null>(null);
  const box = useRef<HTMLElement>(null);
  const parts = useRef<(HTMLElement | null)[]>([]);
  const raf = useRef(0);
  const paint = (dx: number, ms = 0) => {
    for (const el of parts.current) {
      if (!el) continue;
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1), opacity ${ms}ms linear` : "none";
      el.style.transform = `translate3d(${dx}px,0,0)`;
      el.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 420));
    }
  };
  const busy = useRef(false);
  const slide = (dir: 1 | -1) => {
    if (busy.current) return; busy.current = true;
    // dir 1 = próxima (sai pela esquerda), -1 = anterior (sai pela direita)
    const w = Math.min(box.current?.offsetWidth ?? 320, 360) * 0.6;
    paint(-dir * w, 110);
    setTimeout(() => {
      setI((x) => (x + dir + n) % n);
      paint(dir * w * 0.6);
      requestAnimationFrame(() => requestAnimationFrame(() => { paint(0, 150); busy.current = false; }));
    }, 110);
  };
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY, swiped: false, horiz: null, dx: 0, t: e.timeStamp }; };
  const onTouchMove = (e: React.TouchEvent) => {
    const s0 = touch.current; if (!s0 || n < 2 || busy.current) return;
    const t = e.touches[0]; const mx = t.clientX - s0.x, my = t.clientY - s0.y;
    if (s0.horiz === null && (Math.abs(mx) > 6 || Math.abs(my) > 6)) s0.horiz = Math.abs(mx) > Math.abs(my);
    if (!s0.horiz) return;
    s0.dx = mx;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => paint(mx));
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s0 = touch.current; if (!s0 || n < 2) return;
    cancelAnimationFrame(raf.current);
    const t = e.changedTouches[0]; const mx = t.clientX - s0.x, my = t.clientY - s0.y;
    // Arrasto longo OU um "peteleco" rápido trocam a refeição
    const fast = Math.abs(mx) > 20 && Math.abs(mx) / Math.max(1, e.timeStamp - s0.t) > 0.35;
    if (s0.horiz && (Math.abs(mx) > 40 || fast) && Math.abs(mx) > Math.abs(my)) { s0.swiped = true; slide(mx < 0 ? 1 : -1); }
    else if (s0.horiz) paint(0, 140);
  };
  const arrow = "grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-white transition active:scale-90 disabled:opacity-30";
  return (
    <section className="touch-pan-y select-none overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-white shadow-[0_12px_30px_-12px_rgba(52,119,63,0.7)] [&_b]:text-white" data-testid="proxima-refeicao" ref={box} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={() => paint(0, 140)}>
      <div className="flex items-center gap-2">
        <button type="button" className={arrow} aria-label="Refeição anterior" data-testid="refeicao-anterior" disabled={n < 2} onClick={() => slide(-1)}><ChevronLeft size={20} aria-hidden /></button>
        <div className="min-w-0 flex-1 text-center will-change-transform" ref={(el) => { parts.current[0] = el; }}>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/75" data-testid="refeicao-titulo">{titulo}{sl.time ? ` · ${sl.time}` : ""}</div>
          <div className="truncate text-xl font-bold" data-testid="refeicao-nome">{sl.label}</div>
        </div>
        <button type="button" className={arrow} aria-label="Próxima refeição" data-testid="refeicao-seguinte" disabled={n < 2} onClick={() => slide(1)}><ChevronRight size={20} aria-hidden /></button>
      </div>
      <button type="button" onClick={() => { if (touch.current?.swiped) { touch.current = null; return; } go("dieta", sl.id); }} ref={(el) => { parts.current[1] = el; }} className="mt-3 block w-full text-left will-change-transform">
        <ul className="divide-y divide-white/15 rounded-2xl bg-white/10 px-3 text-sm">
          {referenceOption(sl)?.items.map((it) => { const x = itemText(it); return <li key={it.id} className="flex items-start justify-between gap-3 py-2"><span className="whitespace-pre-line">{x.text}</span>{x.quantity && <b className="num shrink-0 text-right">{x.quantity}</b>}</li>; })}
        </ul>
        <div className="mt-2 flex justify-between text-xs text-white/80"><span>{sl.options.length > 1 ? `+ ${sl.options.length - 1} ${sl.options.length > 2 ? "opções" : "opção"} de substituição` : ""}</span><span className="font-semibold">Ver na dieta ›</span></div>
      </button>
    </section>
  );
}

const TZ = "America/Sao_Paulo";
function Visitas({ t }: { t: Today }) {
  const a = t.visits?.appointment, f = t.visits?.forecast;
  if (!a && !f) return null;
  const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
  const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  const online = a && /online|video|vídeo|tele/i.test(a.modality);
  return (
    <section className="card divide-y divide-navy-900/[0.06] p-0" data-testid="proxima-consulta">
      {a && (
        <div className="flex items-center gap-3 p-4" data-testid="consulta-agendada">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-600/10 text-brand-700"><CalendarCheck size={20} aria-hidden /></span>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Consulta agendada</div>
            <div className="font-semibold first-letter:uppercase">{dia(a.startsAt)} às {hora(a.startsAt)}</div>
            <div className="text-xs text-slate-500">{[online ? "Online" : "Presencial", !online && t.contact?.location].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
      )}
      {f && (
        <div className="flex items-center gap-3 p-4" data-testid="previsao-retorno">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-violet-500/10 text-violet-700"><CalendarClock size={20} aria-hidden /></span>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Previsão da próxima consulta</div>
            <div className="font-semibold first-letter:uppercase">{dia(f.startsAt)}</div>
            <div className="text-xs text-slate-500">Seu nutricionista vai entrar em contato para confirmar o horário.</div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Comparação breve no Início: Última, Duas últimas, Três últimas ou Primeira e última (só as medidas principais). */
type Breve = "ultima" | "duas" | "tres" | "primeira";
const BREVE: { key: Breve; label: string; min: number }[] = [
  { key: "ultima", label: "Última", min: 1 }, { key: "duas", label: "Duas últimas", min: 2 },
  { key: "tres", label: "Três últimas", min: 3 }, { key: "primeira", label: "Primeira e última", min: 3 },
];
const BREVE_ROWS = ["peso", "imc", "pmg", "pmm", "mg", "mm", "soma", "c-waist", "c-abdomen", "c-hip"];
function ComparacaoBreve({ t, list, go }: { t: Today; list: AssessmentLike[]; go: (x: Tab, f?: string | null) => void }) {
  const [mode, setMode] = useState<Breve>("ultima");
  const opts = BREVE.filter((o) => list.length >= o.min);
  const chosen = mode === "ultima" ? list.slice(-1) : mode === "duas" ? list.slice(-2) : mode === "tres" ? list.slice(-3) : [list[0], list[list.length - 1]];
  const c = useMemo(() => compareAssessments(chosen, t.evolution!.patient), [chosen, t.evolution]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = c.groups.flatMap((g) => g.rows).filter((r) => BREVE_ROWS.includes(r.key)).sort((a, b) => BREVE_ROWS.indexOf(a.key) - BREVE_ROWS.indexOf(b.key));
  const last = list[list.length - 1];
  const n = c.dates.length;
  return (
    <section className="card p-4" data-testid="ultima-avaliacao">
      <div className="flex items-center justify-between"><span className="font-semibold">Avaliação física</span><span className="text-xs text-slate-500">última em {shortDate(last.date)}</span></div>
      {opts.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-1.5" data-testid="comparacao-breve-opcoes">
          {opts.map((o) => <button key={o.key} type="button" onClick={() => setMode(o.key)} className={`chip ${mode === o.key ? "bg-brand-600 text-white" : ""}`} aria-pressed={mode === o.key}>{o.label}</button>)}
        </div>
      )}
      {mode === "ultima" ? (() => { const s = summaryOf(last, t.evolution!.patient); return (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center" data-testid="resumo-ultima">
          <Stat label="Peso" value={last.weightKg} unit="kg" />
          <Stat label="IMC" value={s.bmi} unit="" />
          <Stat label="% gordura" value={s.fatPct} unit="%" />
          <Stat label="% massa magra" value={s.leanPct} unit="%" />
          <Stat label="Massa gorda" value={s.fatKg} unit="kg" />
          <Stat label="Massa magra" value={s.leanKg} unit="kg" />
        </div>); })() : (
      <table className="num mt-3 w-full text-sm" data-testid="comparacao-breve">
        <thead><tr className="text-[11px] text-slate-500">
          <th className="py-1 text-left font-semibold">Medida</th>
          {c.dates.map((d, i) => <th key={i} className="px-1 text-right font-semibold">{shortDate(d)}</th>)}
          {n > 1 && <th className="pl-1 text-right font-semibold">Dif.</th>}
        </tr></thead>
        <tbody>{rows.map((r) => {
          // Na comparação breve, a diferença é entre a primeira e a última coluna com a medida.
          const known = r.values.filter((v): v is number => v !== null);
          const d = known.length > 1 ? known[known.length - 1] - known[0] : null;
          const down = ["peso", "imc", "pmg", "mg", "soma", "c-waist", "c-abdomen", "c-hip"].includes(r.key);
          const good = d === null || Math.abs(d) < 1e-9 ? null : (d < 0) === down;
          return (
            <tr key={r.key} className="border-t border-navy-900/[0.06]">
              <td className="py-1 pr-1 text-left">{r.label}{r.unit && r.unit !== "kg/m²" ? <span className="text-[11px] text-slate-500"> ({r.unit})</span> : null}</td>
              {r.values.map((v, i) => <td key={i} className="px-1 text-right">{v === null ? "—" : fmt(v, r.dec)}</td>)}
              {n > 1 && <td className={`pl-1 text-right font-semibold ${good === null ? "text-slate-500" : good ? "text-brand-700" : "text-over"}`}>{d === null ? "—" : `${d > 0 ? "+" : ""}${fmt(d, r.dec)}`}</td>}
            </tr>
          );
        })}</tbody>
      </table>)}
      <button type="button" className="mt-2 text-xs font-semibold text-brand-700" onClick={() => go("avaliacoes", last.id)}>Ver avaliação completa ›</button>
    </section>
  );
}

// ───────────── Dieta ─────────────
function Dieta({ t, focus }: { t: Today; focus: string | null }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(focus ? [focus] : []));
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  useEffect(() => { if (focus) document.querySelector(`[data-slot-id="${focus}"]`)?.scrollIntoView({ block: "center" }); }, [focus]);
  if (!t.plan) return SEM_PLANO;
  const doc = t.plan.document;
  const pdf = `/api/pdf/${t.plan.id}`;
  const name = `dieta-${fileSlug(t.name)}-${t.plan.validFrom}.pdf`;
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="space-y-4" data-testid="plano-paciente">
      <div><h2 className="text-base font-semibold">Minha dieta</h2><div className="text-xs text-slate-500">Atualizada em {new Date(t.plan.validFrom + "T12:00").toLocaleDateString("pt-BR")}</div></div>
      <div className="grid grid-cols-3 gap-2 [&_.btn]:px-2 [&_.btn]:text-[13px]">
        <a className="btn justify-center" href={pdf} target="_blank" rel="noreferrer" data-testid="dieta-ver-pdf"><Eye size={16} aria-hidden /> Visualizar</a>
        <a className="btn justify-center" href={pdf} download={name} data-testid="dieta-salvar-pdf"><Download size={16} aria-hidden /> Salvar PDF</a>
        <button className="btn justify-center" disabled={busy} data-testid="dieta-enviar-pdf" onClick={async () => { setBusy(true); setMsg(""); try { setMsg(await sendPdf(pdf, name, "Minha dieta")); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } }}><Send size={16} aria-hidden /> {busy ? "Preparando…" : "Enviar PDF"}</button>
      </div>
      {msg && <p className="text-xs text-slate-600">{msg}</p>}
      {doc.days.map((d) => (
        <section key={d.id}>
          {doc.days.length > 1 && <h3 className="mb-1 text-sm font-semibold text-slate-600">{d.name}</h3>}
          {sortSlots(d.slots).map((s) => {
            const isOpen = open.has(s.id);
            return (
              <div key={s.id} className="mb-2 card p-0" data-testid="slot-paciente" data-slot={s.label} data-slot-id={s.id}>
                <button type="button" className="flex w-full items-center justify-between gap-2 p-3 text-left" onClick={() => toggle(s.id)} aria-expanded={isOpen}>
                  <b>{slotHeading(s)}</b>
                  <ChevronDown size={18} className={`shrink-0 text-slate-400 transition ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {isOpen && (
                  <div className="border-t border-navy-900/[0.06] px-3 pb-3 pt-2" data-testid="slot-aberto">
                    {s.options.map((o, idx) => (
                      <div key={o.id}>
                        {idx > 0 && <div className="my-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"><span className="h-px flex-1 bg-slate-200" />ou<span className="h-px flex-1 bg-slate-200" /></div>}
                        <div className={s.options.length > 1 ? "rounded-2xl bg-navy-900/[0.03] px-3 py-2" : ""}>
                          {s.options.length > 1 && <div className="mb-1 text-xs font-semibold text-brand-800">{idx === 0 ? "Opção 1" : `Opção ${idx + 1} (substituição)`}{o.name ? `: ${o.name}` : ""}</div>}
                          <ul className="divide-y divide-navy-900/[0.06] text-[15px]">{o.items.map((i) => { const x = itemText(i); return (
                            <li key={i.id} className="flex items-start justify-between gap-4 py-2.5">
                              <span className="min-w-0 whitespace-pre-line leading-snug">{x.text}</span>
                              {x.quantity && <b className="num shrink-0 rounded-lg bg-brand-600/10 px-2 py-0.5 text-right text-sm text-brand-800" data-testid="qtd">{x.quantity}</b>}
                            </li>); })}</ul>
                          {o.notes && <p className="mt-1 whitespace-pre-line text-xs text-slate-500">{o.notes}</p>}
                        </div>
                      </div>
                    ))}
                    {s.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700" data-testid="obs-refeicao">{s.notes}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {doc.guidance && <section className="card p-4 text-sm"><b>Orientações do nutricionista</b><p className="mt-1 whitespace-pre-wrap">{doc.guidance}</p></section>}
    </div>
  );
}

// ───────────── Avaliações ─────────────
function Avaliacoes({ t, focus }: { t: Today; focus: string | null }) {
  const ev = t.evolution;
  const list = useMemo(() => [...(ev?.assessments ?? [])].sort((a, b) => b.date.localeCompare(a.date)), [ev]);
  const [open, setOpen] = useState<string | null>(focus);
  useEffect(() => { if (focus) document.querySelector(`[data-aval-id="${focus}"]`)?.scrollIntoView({ block: "start" }); }, [focus]);
  if (!ev || !list.length) return SEM_AVALIACAO;
  // O comparador do nutricionista, sem os botões de envio (o paciente vê e salva em PDF).
  const me = { id: t.patientId, fullName: t.name, sex: ev.patient.sex, birthDate: ev.patient.birthDate, email: null, mobile: null } as unknown as PatientInfo;
  return (
    <div className="space-y-3" data-testid="avaliacoes-paciente">
      <h2 className="text-base font-semibold">Minhas avaliações físicas</h2>
      {list.length > 1 && <Comparador list={list} patient={me} asPatient />}
      {list.map((a) => <AvaliacaoItem key={a.id} a={a} patient={ev.patient} patientId={t.patientId} name={t.name} open={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} />)}
      <p className="text-center text-[11px] text-slate-500">Somente visualização. As avaliações são registradas pelo seu nutricionista.</p>
    </div>
  );
}

function AvaliacaoItem({ a, patient, patientId, name, open, onToggle }: { a: AssessmentLike; patient: PatientLike; patientId: string; name: string; open: boolean; onToggle: () => void }) {
  const s = summaryOf(a, patient);
  const c = useMemo(() => (open ? compareAssessments([a], patient) : null), [open, a, patient]);
  const pdfView = `/api/avaliacoes/${patientId}?ids=${a.id}`;
  const pdf = `${pdfView}&dl=1`;
  const fname = `avaliacao-fisica-${fileSlug(name)}-${a.date}.pdf`;
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  return (
    <section className="card p-0" data-testid="avaliacao-item" data-aval-id={a.id}>
      <button type="button" className="flex w-full items-center justify-between gap-2 p-4 text-left" onClick={onToggle} aria-expanded={open}>
        <span><span className="block font-semibold">{new Date(a.date + "T12:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })}</span>
          <span className="block text-xs text-slate-500">{[a.weightKg != null && `${fmt(a.weightKg, 1)} kg`, s.fatPct != null && `${fmt(s.fatPct, 1)}% de gordura`].filter(Boolean).join(" · ") || methodName(a.method)}</span></span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && c && (
        <div className="space-y-3 border-t border-navy-900/[0.06] px-4 pb-4 pt-3" data-testid="avaliacao-aberta">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Peso" value={a.weightKg} unit="kg" />
            <Stat label="IMC" value={s.bmi} unit="" />
            <Stat label="% gordura" value={s.fatPct} unit="%" />
            <Stat label="% massa magra" value={s.leanPct} unit="%" />
            <Stat label="Massa gorda" value={s.fatKg} unit="kg" />
            <Stat label="Massa magra" value={s.leanKg} unit="kg" />
          </div>
          <ComparisonView c={c} testId="avaliacao-medidas" footnote="" legend={false} />
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">PDF desta avaliação</div>
          <div className="!mt-1.5 grid grid-cols-3 gap-2 [&_.btn]:whitespace-nowrap [&_.btn]:px-2 [&_.btn]:text-[13px]">
            <a className="btn justify-center" href={pdfView} target="_blank" rel="noreferrer" data-testid="avaliacao-ver-pdf"><Eye size={16} aria-hidden /> Visualizar</a>
            <a className="btn justify-center" href={pdf} download={fname} data-testid="avaliacao-pdf"><Download size={16} aria-hidden /> Salvar</a>
            <button type="button" className="btn justify-center" disabled={busy} data-testid="avaliacao-enviar-pdf" onClick={async () => { setBusy(true); setMsg(""); try { setMsg(await sendPdf(pdfView, fname, "Avaliação física")); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } }}><Send size={16} aria-hidden /> {busy ? "…" : "Enviar"}</button>
          </div>
          {msg && <p className="text-xs text-slate-600">{msg}</p>}
        </div>
      )}
    </section>
  );
}

// ───────────── Seu nutri ─────────────
/** Igual ao crnValue dos PDFs: "CRN-3 12345" → "12345 (3ª Região)". */
function crnValue(crn: string) {
  const c = crn.trim();
  const reg = c.match(/^crn\s*-?\s*(\d{1,2})\s*[/\s:-]\s*(\S.*)$/i);
  if (reg) return `${reg[2].trim()} (${Number(reg[1])}ª Região)`;
  return c.replace(/^crn\s*[:\-]?\s*(?=\d)/i, "").trim();
}
function SeuNutri({ c }: { c: Contact | null }) {
  if (!c || !(c.name || c.phone || c.email || c.instagram)) return <p className="rounded-2xl bg-white/50 p-3 text-sm" data-testid="seu-nutri">Os dados do seu nutricionista ainda não foram preenchidos.</p>;
  const wa = waPhone(c.phone || null);
  const insta = (c.instagram ?? "").replace(/^@/, "").trim();
  const endereco = [c.address, c.city].filter(Boolean).join(" · ");
  return (
    <div className="space-y-3" data-testid="seu-nutri">
      <section className="card p-4">
        <div className="text-lg font-bold">{c.name || "Seu nutricionista"}</div>
        {c.crn && <div className="text-sm text-slate-500" data-testid="nutri-crn">CRN: {crnValue(c.crn)}</div>}
      </section>
      <section className="card divide-y divide-navy-900/[0.06] p-0 text-sm">
        {wa && <Linha href={`https://wa.me/${wa}`} Icon={MessageCircle} label="WhatsApp" value={c.phone} testId="nutri-whats" />}
        {c.email && <Linha href={`mailto:${c.email}`} Icon={Mail} label="E-mail" value={c.email} />}
        {insta && <Linha href={`https://instagram.com/${insta}`} Icon={AtSign} label="Instagram" value={`@${insta}`} />}
        {(endereco || c.location) && <Linha href={endereco ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}` : undefined} Icon={MapPin} label={c.location ? `Atendimento · ${c.location}` : "Endereço"} value={endereco || c.location || ""} />}
      </section>
    </div>
  );
}
function Linha({ href, Icon, label, value, testId }: { href?: string; Icon: typeof Mail; label: string; value: string; testId?: string }) {
  const inner = <><span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-600/10 text-brand-700"><Icon size={18} aria-hidden /></span><span className="min-w-0 flex-1"><span className="block text-[11px] text-slate-500">{label}</span><span className="block break-words font-medium">{value}</span></span>{href && <span className="text-slate-400">›</span>}</>;
  return href
    ? <a className="flex items-center gap-3 p-3 transition active:bg-navy-900/[0.03]" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" data-testid={testId}>{inner}</a>
    : <div className="flex items-center gap-3 p-3">{inner}</div>;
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
