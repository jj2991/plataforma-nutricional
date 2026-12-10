"use client";
/**
 * Enviar o plano em PDF por WhatsApp ou e-mail.
 * - "Enviar arquivo PDF": usa o compartilhamento do sistema (celular/Windows/Mac) e anexa o PDF de verdade.
 * - "Abrir WhatsApp" / "Abrir e-mail": mensagem pronta com o link do PDF (assinado, válido por 30 dias).
 */
import { useEffect, useState } from "react";
import { Mail, MessageCircle, Share2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { Sheet } from "../meals/Sheet";
import type { PatientInfo } from "./PatientChart";
import type { PlanRow } from "./Planos";

/** Telefone para o wa.me: só dígitos, com DDI (55 quando não informado). */
export function waNumber(mobile: string | null | undefined) {
  const tel = (mobile ?? "").replace(/\D/g, "");
  if (!tel) return "";
  return (mobile ?? "").trim().startsWith("+") ? tel : `55${tel.replace(/^55(?=\d{10,11}$)/, "")}`;
}

export function SendPlanDialog({ patient, plan, version, onClose, onPublished }: {
  patient: PatientInfo; plan: PlanRow; version: { versionNumber: number; sourceDraftRevision: number } | null; onClose: () => void; onPublished: () => void;
}) {
  const first = patient.fullName.split(" ")[0];
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [phone, setPhone] = useState(patient.mobile ?? "");
  const [email, setEmail] = useState(patient.email ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [canShareFile, setCanShareFile] = useState(false);
  const pending = version ? plan.draftRevision > version.sourceDraftRevision : false;

  async function makeLink() {
    setErr("");
    try {
      const r = await api<{ token: string; expiresAt: string }>(`/plans/${plan.id}/share`, { body: {} });
      const url = `${window.location.origin}/api/pdf/c/${r.token}`;
      setLink(url);
      setText(`Olá, ${first}! Segue o seu plano alimentar em PDF:\n${url}\n\nQualquer dúvida, é só me chamar.`);
    } catch (e) { setErr((e as Error).message); }
  }
  useEffect(() => {
    makeLink();
    try { setCanShareFile(!!navigator.canShare?.({ files: [new File([""], "a.pdf", { type: "application/pdf" })] })); } catch { setCanShareFile(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function publishNow() {
    setBusy(true); setErr("");
    try {
      await api(`/plans/${plan.id}/publish`, { body: { idempotencyKey: crypto.randomUUID(), expectedRevision: plan.draftRevision } });
      onPublished(); await makeLink(); setMsg("Alterações publicadas. O PDF já sai com elas.");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function shareFile() {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`/api/pdf/plano/${plan.id}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error("Não foi possível gerar o PDF");
      const name = (res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1]) ?? "plano-alimentar.pdf";
      const file = new File([await res.blob()], name, { type: "application/pdf" });
      await navigator.share({ files: [file], title: "Plano alimentar", text: `Olá, ${first}! Segue o seu plano alimentar.` });
    } catch (e) { if ((e as Error).name !== "AbortError") setErr((e as Error).message); } finally { setBusy(false); }
  }
  const wa = waNumber(phone);

  return (
    <Sheet title={`Enviar “${plan.name}”`} onClose={onClose} testId="enviar-plano">
      {pending && (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Há alterações feitas depois da versão {version!.versionNumber}. O PDF enviado mostra a versão publicada.
          <button className="btn-ghost ml-1 bg-white/70" disabled={busy} onClick={publishNow}>Publicar alterações agora</button>
        </div>
      )}
      {!version && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Este plano ainda é rascunho: o PDF sai com o rascunho atual e o app do paciente ainda não mostra o plano.</p>}
      {msg && <p className="rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-800" role="status">{msg}</p>}
      {err && <p className="text-sm font-medium text-over" role="alert">{err}</p>}

      {canShareFile && (
        <div className="rounded-2xl bg-white/60 p-3">
          <button className="btn-primary w-full" disabled={busy} onClick={shareFile} data-action="compartilhar-arquivo"><Share2 size={16} /> Enviar arquivo PDF (WhatsApp, e-mail…)</button>
          <p className="mt-1 text-xs text-slate-500">Abre o compartilhamento do aparelho com o PDF anexado. Escolha WhatsApp ou e-mail.</p>
        </div>
      )}

      <div>
        <label className="label" htmlFor="env-msg">Mensagem {canShareFile ? "(com o link do PDF)" : ""}</label>
        <textarea id="env-msg" className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Gerando link do PDF…" />
        {link && <p className="mt-1 text-[11px] text-slate-500">O link abre o PDF sem precisar de login e vale por 30 dias.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 rounded-2xl bg-white/60 p-3">
          <label className="label" htmlFor="env-tel">WhatsApp</label>
          <input id="env-tel" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+55 (11) 99999-9999" inputMode="tel" />
          <a className={`btn w-full ${!wa || !link ? "pointer-events-none opacity-50" : ""}`} href={wa && link ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : undefined} target="_blank" rel="noreferrer" data-action="whatsapp"><MessageCircle size={16} /> Abrir WhatsApp</a>
        </div>
        <div className="space-y-1.5 rounded-2xl bg-white/60 p-3">
          <label className="label" htmlFor="env-mail">E-mail</label>
          <input id="env-mail" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="paciente@email.com" />
          <a className={`btn w-full ${!email.includes("@") || !link ? "pointer-events-none opacity-50" : ""}`} href={email.includes("@") && link ? `mailto:${email.trim()}?subject=${encodeURIComponent("Seu plano alimentar")}&body=${encodeURIComponent(text)}` : undefined} data-action="email"><Mail size={16} /> Abrir e-mail</a>
        </div>
      </div>
    </Sheet>
  );
}
