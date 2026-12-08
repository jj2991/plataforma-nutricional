"use client";
/** Aplicativo do paciente (versão web). O app Expo em apps/mobile consome a mesma API. */
import { useEffect, useMemo, useState } from "react";
import { computeSlot, describeQuantity, fmt, referenceOption, shoppingList, sortSlots, type DayPlan, type PlanDocument, type Totals } from "@porcao/core";
import { api, upload } from "@/lib/api-client";
import { Diario } from "./patient/Diario";
import { Chat } from "./patient/Chat";
import { MacroLine } from "./Nutrition";
import { BRAND } from "@/lib/brand";
import { BookOpenText, House, MessageCircle, NotebookPen, ShoppingBasket } from "lucide-react";

const TAB_ICONS = { hoje: House, plano: BookOpenText, diario: NotebookPen, compras: ShoppingBasket, chat: MessageCircle } as const;

interface Today { patientId: string; name: string; plan: { id: string; versionNumber: number; validFrom: string; document: PlanDocument; totalsByDay: Record<string, Totals> } | null; waterMl: number; nextAppointment: { startsAt: string; modality: string } | null; messages: { text: string; createdAt: string }[] }
type Tab = "hoje" | "plano" | "diario" | "compras" | "chat";

export function todaysDay(doc: PlanDocument, date = new Date()): DayPlan | undefined {
  return doc.days.find((d) => d.weekdays.includes(date.getDay())) ?? doc.days.find((d) => !d.weekdays.length) ?? doc.days[0];
}

/** Com `previewPatientId`, o nutricionista vê exatamente a tela do paciente, sem poder registrar nada. */
export function PatientApp({ previewPatientId }: { previewPatientId?: string } = {}) {
  const [t, setT] = useState<Today | null>(null);
  const [tab, setTab] = useState<Tab>("hoje");
  const load = () => api<Today>(previewPatientId ? `/patients/${previewPatientId}/app-preview` : "/app/today").then(setT);
  useEffect(() => { load(); }, []);
  if (!t) return <div className="p-6 text-sm text-slate-500">Carregando…</div>;
  return (
    <div>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-navy-900/[0.92] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white backdrop-blur-2xl backdrop-saturate-150">
        <div className="flex items-center gap-3"><img src={BRAND.logo.green} alt="Logo" className="h-8 w-auto" /><div><div className="text-[11px] font-medium uppercase tracking-wider text-white/60">{new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</div><div className="text-[17px] font-semibold">Olá, {t.name.split(" ")[0]}</div></div></div>
        {!previewPatientId && <button className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 transition active:scale-95" onClick={async () => { await api("/auth/logout", { method: "POST" }); location.href = "/entrar"; }}>Sair</button>}
      </header>
      <fieldset disabled={!!previewPatientId} className="m-0 min-w-0 border-0 p-4 pb-28">
        {tab === "hoje" && <Hoje t={t} reload={load} />}
        {tab === "plano" && <Plano t={t} />}
        {tab === "diario" && <DiarioPaciente t={t} />}
        {tab === "compras" && <Compras t={t} />}
        {tab === "chat" && <Chat patientId={t.patientId} />}
      </fieldset>
      <nav className="glass bg-white/80 fixed bottom-3 left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[25rem] -translate-x-1/2 rounded-[26px] px-1 py-1.5">
        {(["hoje", "plano", "diario", "compras", "chat"] as Tab[]).map((x) => { const I = TAB_ICONS[x]; return <button key={x} className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1 text-[10px] font-semibold transition active:scale-95 ${tab === x ? "text-brand-700" : "text-slate-500"}`} onClick={() => setTab(x)}><I aria-hidden size={22} strokeWidth={tab === x ? 2.4 : 1.8} />{{ hoje: "Hoje", plano: "Plano", diario: "Diário", compras: "Compras", chat: "Chat" }[x]}</button>; })}
      </nav>
    </div>
  );
}

function Hoje({ t, reload }: { t: Today; reload: () => void }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const now = new Date().toTimeString().slice(0, 5);
  const slots = day ? sortSlots(day.slots) : [];
  const next = slots.find((s) => s.time >= now) ?? slots[0];
  const goal = t.plan?.document.waterGoalMl ?? 2000;
  return (
    <div className="space-y-4">
      {!t.plan && <p className="rounded-2xl bg-white/50 p-3 text-sm">Seu nutricionista ainda não publicou seu plano.</p>}
      {next && (
        <section className="rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-[0_12px_30px_-12px_rgba(52,119,63,0.7)] [&_b]:text-white" data-testid="proxima-refeicao">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/75">Próxima refeição · {next.time}</div>
          <div className="text-xl font-bold">{next.label}</div>
          <ul className="mt-1 text-sm">{referenceOption(next)?.items.map((i) => <li key={i.id}>{i.food.name} — <b>{describeQuantity(i)}</b></li>)}</ul>
        </section>
      )}
      <section className="card p-4">
        <div className="flex items-center justify-between"><span className="font-semibold">Água</span><span className="num text-sm" data-testid="agua">{fmt(t.waterMl)} / {fmt(goal)} ml</span></div>
        <div className="my-3 h-2 rounded-full bg-navy-900/[0.07]"><div className="h-2 rounded-full bg-gradient-to-r from-sky-400 to-sky-600 transition-all" style={{ width: `${Math.min(100, (t.waterMl / goal) * 100)}%` }} /></div>
        <div className="flex gap-2">{[200, 300, 500].map((ml) => <button key={ml} className="btn flex-1" onClick={async () => { await api(`/patients/${t.patientId}/water`, { body: { ml, date: new Date().toISOString().slice(0, 10) } }); reload(); }}>+{ml} ml</button>)}</div>
      </section>
      {day && <section className="card p-4"><div className="mb-1 font-semibold">Hoje: {day.name}</div>{slots.map((s) => <div key={s.id} className="flex justify-between border-t border-navy-900/[0.06] py-1 text-sm"><span>{s.time} {s.label}</span><span className="text-slate-500">{referenceOption(s)?.name}</span></div>)}</section>}
      {t.nextAppointment && <section className="card p-4 text-sm"><b>Próxima consulta:</b> {new Date(t.nextAppointment.startsAt).toLocaleString("pt-BR")} ({t.nextAppointment.modality})</section>}
      {t.messages.length > 0 && <section className="card p-4 text-sm"><b>Mensagens</b>{t.messages.map((m, i) => <p key={i} className="truncate text-slate-600">{m.text}</p>)}</section>}
    </div>
  );
}

function Plano({ t }: { t: Today }) {
  if (!t.plan) return <p className="text-sm">Plano ainda não publicado.</p>;
  const doc = t.plan.document;
  return (
    <div className="space-y-4" data-testid="plano-paciente">
      <div className="flex items-center justify-between text-xs text-slate-500"><span>Versão {t.plan.versionNumber} · desde {new Date(t.plan.validFrom + "T12:00").toLocaleDateString("pt-BR")}</span><a className="btn" href={`/api/pdf/${t.plan.id}`} target="_blank">Baixar PDF</a></div>
      {doc.days.map((d) => (
        <section key={d.id}>
          <h2 className="mb-1 text-base font-semibold">{d.name}</h2>
          {doc.showNutrientsToPatient && t.plan!.totalsByDay[d.id] && <MacroLine t={t.plan!.totalsByDay[d.id]} className="mb-2" />}
          {sortSlots(d.slots).map((s) => (
            <div key={s.id} className="mb-2 card p-3" data-testid="slot-paciente" data-slot={s.label}>
              <div className="flex justify-between"><b>{s.time} · {s.label}</b>{doc.showNutrientsToPatient && <span className="text-xs text-slate-500">{fmt(computeSlot(s).energy_kcal.value)} kcal</span>}</div>
              {s.options.map((o, idx) => (
                <div key={o.id} className={idx ? "mt-2 border-t border-dashed border-slate-300 pt-2" : ""}>
                  {s.options.length > 1 && <div className="text-xs font-semibold text-brand-800">{idx === 0 ? "Opção 1" : `ou Opção ${idx + 1} (substituição)`}: {o.name}</div>}
                  <ul className="text-sm">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-2"><span>{i.food.name}{i.food.brand ? ` (${i.food.brand})` : ""}</span><b className="num shrink-0" data-testid="qtd">{describeQuantity(i)}</b></li>)}</ul>
                  {o.notes && <p className="text-xs text-slate-500">{o.notes}</p>}
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
      {doc.guidance && <section className="rounded-2xl bg-white/50 p-3 text-sm"><b>Orientações</b><p className="whitespace-pre-wrap">{doc.guidance}</p></section>}
    </div>
  );
}

function DiarioPaciente({ t }: { t: Today }) {
  const day = t.plan ? todaysDay(t.plan.document) : undefined;
  const [f, setF] = useState({ slotId: "", time: new Date().toTimeString().slice(0, 5), text: "", hunger: "", satiety: "" });
  const [file, setFile] = useState<File | null>(null);
  const [k, setK] = useState(0);
  return (
    <div className="space-y-3">
      <form className="space-y-2 card p-3" onSubmit={async (e) => {
        e.preventDefault();
        const photo = file ? await upload(file, t.patientId, true) : null;
        const slot = day?.slots.find((s) => s.id === f.slotId);
        await api(`/patients/${t.patientId}/diary`, { body: { date: new Date().toISOString().slice(0, 10), time: f.time, slotId: slot?.id ?? null, slotLabel: slot?.label ?? null, text: f.text, photoFileId: photo?.id ?? null, hunger: f.hunger ? Number(f.hunger) : null, satiety: f.satiety ? Number(f.satiety) : null } });
        setF({ ...f, text: "" }); setFile(null); setK((x) => x + 1);
      }}>
        <div className="font-semibold">Registrar refeição</div>
        <select className="input" value={f.slotId} onChange={(e) => setF({ ...f, slotId: e.target.value })} aria-label="Refeição do plano"><option value="">Fora do plano</option>{day?.slots.map((s) => <option key={s.id} value={s.id}>{s.time} {s.label}</option>)}</select>
        <input className="input" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} aria-label="Horário" />
        <textarea className="input" rows={2} placeholder="O que comeu? Como se sentiu?" aria-label="Descrição" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
        <div className="flex gap-2"><input className="input" placeholder="Fome 1–5" aria-label="Fome" value={f.hunger} onChange={(e) => setF({ ...f, hunger: e.target.value })} /><input className="input" placeholder="Saciedade 1–5" aria-label="Saciedade" value={f.satiety} onChange={(e) => setF({ ...f, satiety: e.target.value })} /></div>
        <input type="file" accept="image/*" capture="environment" aria-label="Foto da refeição" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button className="btn-primary w-full">Enviar</button>
      </form>
      <Diario key={k} patientId={t.patientId} canComment={false} />
    </div>
  );
}

function Compras({ t }: { t: Today }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const doc = t.plan?.document;
  useEffect(() => { if (doc) setCounts(Object.fromEntries(doc.days.map((d) => [d.id, d.weekdays.length || 7]))); }, [doc]);
  const list = useMemo(() => (doc ? shoppingList(doc, counts) : []), [doc, counts]);
  if (!doc) return <p className="text-sm">Plano ainda não publicado.</p>;
  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">Lista de compras (1 semana)</div>
      {doc.days.map((d) => <label key={d.id} className="flex items-center justify-between text-sm">{d.name}: <input className="input w-16" value={counts[d.id] ?? 0} onChange={(e) => setCounts({ ...counts, [d.id]: Number(e.target.value) || 0 })} /> dias</label>)}
      <ul className="divide-y divide-navy-900/[0.06] text-sm">{list.map((l) => <li key={l.foodId} className="flex justify-between py-1"><span>{l.name}</span><b className="num">{l.grams >= 1000 ? `${fmt(l.grams / 1000, 2)} kg` : `${fmt(l.grams)} g`}</b></li>)}</ul>
      <p className="text-[11px] text-slate-500">Considera a opção principal de cada refeição e expande receitas em ingredientes.</p>
    </div>
  );
}
