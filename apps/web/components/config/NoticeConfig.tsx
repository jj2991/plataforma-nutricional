"use client";
/**
 * Configurações › Recado do nutri (pedido do Jorge, 17/12): um recado curto que aparece num popup,
 * uma única vez, quando o paciente abrir o app nas próximas 24 h. Quem não abrir nesse prazo não vê.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Megaphone, Search, Send, Trash2, Users, X } from "lucide-react";
import { cleanNoticeText, NOTICE_HOURS, NOTICE_MAX_CHARS } from "@porcao/core";
import { api } from "@/lib/api-client";
import { useConfirm } from "@/components/ConfirmDialog";
import { NoticeCard } from "@/components/notice/NoticePopup";

interface PatientRow { id: string; fullName: string; lastConsultation: string | null }
interface SentNotice { id: string; text: string; allPatients: boolean; recipientCount: number; seen: number; names: string[]; createdAt: string; expiresAt: string; active: boolean }

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

export function NoticeConfig() {
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [picked, setPicked] = useState<Map<string, string>>(new Map());
  const [sent, setSent] = useState<SentNotice[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { confirm, dialog } = useConfirm();

  const loadSent = () => api<SentNotice[]>("/notices").then(setSent).catch(() => setSent([]));
  useEffect(() => { loadSent(); }, []);
  useEffect(() => {
    if (all) return;
    const p = new URLSearchParams({ q, ordem: q.trim() ? "nome" : "ultima", limite: "50" });
    const t = setTimeout(() => api<PatientRow[]>(`/patients?${p}`).then(setRows).catch(() => setRows([])), 180);
    return () => clearTimeout(t);
  }, [q, all]);

  const len = text.trim().length;
  const left = NOTICE_MAX_CHARS - text.length;
  const pct = Math.min(100, (text.length / NOTICE_MAX_CHARS) * 100);
  const barColor = left <= 20 ? "bg-red-500" : left <= 60 ? "bg-amber-500" : "bg-brand-600";
  const ready = len > 0 && (all || picked.size > 0);
  const toggle = (p: PatientRow) => setPicked((m) => { const n = new Map(m); if (n.has(p.id)) n.delete(p.id); else n.set(p.id, p.fullName); return n; });
  const visibleAllPicked = !!rows?.length && rows.every((r) => picked.has(r.id));
  const pickVisible = () => setPicked((m) => { const n = new Map(m); for (const r of rows ?? []) { if (visibleAllPicked) n.delete(r.id); else n.set(r.id, r.fullName); } return n; });
  const active = (sent ?? []).filter((n) => n.active);
  const ended = (sent ?? []).filter((n) => !n.active);
  const apagar = (n: SentNotice) => confirm({
    title: "Apagar este recado?", danger: true, confirmLabel: "Apagar",
    message: n.active ? "Ele sai do ar na hora: quem ainda não viu não verá mais." : "Ele sai da lista de enviados.",
    onConfirm: async () => { await api(`/notices/${n.id}`, { method: "DELETE" }); await loadSent(); },
  });
  const destino = useMemo(() => all ? "todos os pacientes" : plural(picked.size, "paciente", "pacientes"), [all, picked.size]);

  function send() {
    setMsg(null);
    confirm({
      title: "Enviar recado?",
      message: <>Vai aparecer uma vez para {destino}, ao abrir o app nas próximas {NOTICE_HOURS} horas. Quem não abrir nesse prazo não verá.</>,
      confirmLabel: "Enviar",
      onConfirm: async () => {
        await api("/notices", { body: { text: text.trim(), all, patientIds: [...picked.keys()] } });
        setText(""); setPicked(new Map()); setAll(false); setQ("");
        setMsg({ ok: true, text: "Recado enviado." });
        await loadSent();
      },
    });
  }

  return (
    <section className="card space-y-4 p-4" data-testid="config-recado">
      {/* Recado atual (no ar) */}
      <div className="space-y-2" data-testid="recado-atual">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{active.length > 1 ? "Recados no ar agora" : "Recado no ar agora"}</h3>
        {active.length
          ? <ul className="space-y-2">{active.map((n) => <NoticeRow key={n.id} n={n} onDelete={() => apagar(n)} current />)}</ul>
          : <p className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-500">{sent ? "Nenhum recado no ar." : "Carregando…"}</p>}
      </div>

      <p className="flex items-start gap-2 border-t border-navy-900/[0.06] pt-4 text-sm text-slate-600"><Megaphone size={17} className="mt-0.5 shrink-0 text-brand-700" />Aparece num popup, uma única vez, quando o paciente abrir o app. Vale por {NOTICE_HOURS} horas: quem não abrir o app nesse prazo não vê.</p>

      <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,22rem)]">
        <div className="min-w-0 space-y-4">
          {/* Texto */}
          <div>
            <label className="label" htmlFor="recado-texto">Recado</label>
            <textarea
              id="recado-texto" className="input min-h-[7.5rem] resize-none leading-snug" maxLength={NOTICE_MAX_CHARS} rows={4}
              placeholder="Ex.: Bom dia! Amanhã não haverá atendimento por causa do feriado. Bons treinos!"
              value={text}
              onChange={(e) => { setText(cleanNoticeText(e.target.value).slice(0, NOTICE_MAX_CHARS)); setMsg(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
              aria-describedby="recado-contador"
            />
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-200" aria-hidden><div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} /></div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Um parágrafo, até {NOTICE_MAX_CHARS} caracteres. Quanto mais curto, maior a letra no popup.</span>
              <span id="recado-contador" aria-live="polite" data-testid="recado-contador" className={`shrink-0 tabular-nums font-semibold ${left <= 20 ? "text-red-600" : left <= 60 ? "text-amber-600" : "text-slate-500"}`}>{text.length}/{NOTICE_MAX_CHARS}</span>
            </div>
          </div>

          {/* Para quem */}
          <div className="space-y-2">
            <div className="label">Para quem</div>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-navy-900/[0.08] px-3 py-2.5 text-sm font-medium">
              <input type="checkbox" className="size-4 accent-[#3d8a49]" checked={all} onChange={(e) => setAll(e.target.checked)} data-testid="recado-todos" />
              <Users size={16} className="text-slate-500" /> Todos os pacientes
            </label>
            {!all && (
              <>
                {picked.size > 0 && (
                  <div className="flex flex-wrap gap-1.5" data-testid="recado-escolhidos">
                    {[...picked].map(([id, name]) => (
                      <span key={id} className="chip flex items-center gap-1 bg-brand-600/10 py-1 pl-2.5 pr-1 text-brand-800">{name}
                        <button type="button" className="rounded-full p-0.5 hover:bg-black/5" aria-label={`Tirar ${name}`} onClick={() => setPicked((m) => { const n = new Map(m); n.delete(id); return n; })}><X size={12} /></button>
                      </span>
                    ))}
                    <button type="button" className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline" onClick={() => setPicked(new Map())}>limpar</button>
                  </div>
                )}
                <div className="relative">
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input className="input pl-9" placeholder="Buscar paciente pelo nome" aria-label="Buscar paciente para o recado" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
                <div className="overflow-hidden rounded-2xl border border-navy-900/[0.08]">
                  <div className="flex items-center justify-between border-b border-navy-900/[0.06] bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                    <span>{q.trim() ? "Resultado da busca" : "Atendidos mais recentemente"}</span>
                    {!!rows?.length && <button type="button" className="font-semibold text-brand-700" onClick={pickVisible}>{visibleAllPicked ? "Desmarcar estes" : "Marcar estes"}</button>}
                  </div>
                  <ul className="max-h-64 overflow-y-auto" data-testid="recado-lista">
                    {rows?.map((p) => (
                      <li key={p.id}>
                        <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
                          <input type="checkbox" className="size-4 accent-[#3d8a49]" checked={picked.has(p.id)} onChange={() => toggle(p)} />
                          <span className="flex-1 truncate">{p.fullName}</span>
                          {p.lastConsultation && <span className="text-xs text-slate-400">{p.lastConsultation.split("-").reverse().join("/")}</span>}
                        </label>
                      </li>
                    ))}
                    {rows && !rows.length && <li className="px-3 py-3 text-sm text-slate-500">Nenhum paciente encontrado.</li>}
                    {!rows && <li className="px-3 py-3 text-sm text-slate-400">Carregando…</li>}
                  </ul>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary flex items-center gap-1.5" disabled={!ready} onClick={send} data-testid="recado-enviar"><Send size={15} /> Enviar recado</button>
            <span className="text-xs text-slate-500">{ready ? `Para ${destino}` : len ? "Escolha os pacientes ou marque “Todos”" : "Escreva o recado"}</span>
            {msg && <span className={`flex items-center gap-1 text-sm ${msg.ok ? "text-ok" : "text-red-700"}`}>{msg.ok && <Check size={15} />}{msg.text}</span>}
          </div>
        </div>

        {/* Prévia: como o paciente vai ver */}
        <div className="min-w-0">
          <div className="label">Como o paciente vê</div>
          <div className="grid place-items-center rounded-[28px] bg-gradient-to-b from-[#1B1C38] to-[#2b2d55] px-5 pb-6 pt-16">
            <NoticeCard text={text.trim()} preview />
          </div>
        </div>
      </div>

      {/* Encerrados nos últimos 7 dias */}
      {!!ended.length && (
        <div className="space-y-2 border-t border-navy-900/[0.06] pt-3" data-testid="recados-enviados">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Encerrados (últimos 7 dias)</h3>
          <ul className="space-y-2">{ended.map((n) => <NoticeRow key={n.id} n={n} onDelete={() => apagar(n)} />)}</ul>
        </div>
      )}
      {dialog}
    </section>
  );
}

function NoticeRow({ n, onDelete, current }: { n: SentNotice; onDelete: () => void; current?: boolean }) {
  return (
    <li className={`flex items-start gap-3 rounded-2xl p-3 text-sm ${current ? "bg-brand-600/10" : "bg-slate-50"}`}>
      <div className="min-w-0 flex-1">
        <p className={current ? "font-medium text-slate-900" : "text-slate-800"}>{n.text}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>Enviado {when(n.createdAt)}</span>
          <span>{n.allPatients ? "Todos os pacientes" : n.names.length <= 3 ? n.names.join(", ") : `${n.names.slice(0, 3).join(", ")} e mais ${n.names.length - 3}`}</span>
          <span>Visto por {n.seen.toLocaleString("pt-BR")} de {n.recipientCount.toLocaleString("pt-BR")}</span>
          {n.active ? <span className="chip bg-green-50 text-ok">no ar até {when(n.expiresAt)}</span> : <span className="chip">encerrado</span>}
        </div>
      </div>
      <button type="button" className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50" onClick={onDelete} aria-label={`Apagar recado: ${n.text.slice(0, 40)}`}><Trash2 size={14} /> Apagar</button>
    </li>
  );
}
