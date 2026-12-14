"use client";
/** Comparador: o nutricionista escolhe as avaliações, vê números e gráficos e envia em PDF. */
import { useMemo, useState } from "react";
import { ChevronDown, Download, FileText, GitCompareArrows, Mail, MessageCircle, Send } from "lucide-react";
import { fmt } from "@porcao/core";
import { api, ApiError } from "@/lib/api-client";
import { compareAssessments, comparisonText, shortDate, type AssessmentLike } from "@/lib/assessment-compare";
import { ComparisonView } from "./ComparisonView";
import { sendPdf } from "@/lib/share-pdf";
import type { PatientInfo } from "./PatientChart";

/** `asPatient`: no app do paciente — só ver e salvar o PDF (sem envio por e-mail/WhatsApp). */
export function Comparador({ list, patient, asPatient }: { list: AssessmentLike[]; patient: PatientInfo; asPatient?: boolean }) {
  const sorted = useMemo(() => [...list].sort((a, b) => a.date.localeCompare(b.date)), [list]);
  const [open, setOpen] = useState(false);
  // Abre sem nenhuma avaliação marcada: o nutricionista escolhe quais comparar.
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  const chosen = sorted.filter((a) => sel.has(a.id));
  const c = useMemo(() => compareAssessments(chosen, patient), [chosen, patient]); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = chosen.map((a) => a.id).join(",");
  const pdfPath = `/api/avaliacoes/${patient.id}?ids=${ids}`;
  const first = patient.fullName.split(" ")[0];
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  /** Link do PDF que abre sem login (assinado, vale 30 dias) para mandar ao paciente. */
  async function shareLink() {
    const r = await api<{ path: string }>(`/patients/${patient.id}/assessments/share`, { body: { ids: chosen.map((a) => a.id) } });
    return `${location.origin}${r.path}`;
  }
  async function pdfFile(): Promise<File | null> {
    const res = await fetch(pdfPath, { credentials: "same-origin" });
    if (!res.ok) return null;
    return new File([await res.blob()], fileName(patient.fullName, c.dates), { type: "application/pdf" });
  }
  async function run(kind: "whats" | "email") {
    setErr(""); setBusy(kind);
    // A janela é aberta já no clique (o navegador bloqueia pop-up aberto depois de esperar a rede).
    const w = kind === "whats" ? window.open("about:blank", "_blank") : null;
    try {
      const text = comparisonText(c, first, fmt);
      if (kind === "whats") {
        // No celular, compartilha o próprio PDF (o Roni escolhe o WhatsApp na lista).
        const file = typeof navigator.canShare === "function" && /Android|iPhone|iPad/i.test(navigator.userAgent) ? await pdfFile() : null;
        if (file && navigator.canShare({ files: [file] })) { w?.close(); await navigator.share({ files: [file], title: "Comparação de avaliações", text }); return; }
        const url = await shareLink();
        const tel = waPhone(patient.mobile);
        const msg = `${text}\n\nPDF com números e gráficos: ${url}`;
        const href = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
        if (w) w.location.href = href; else location.href = href;
      } else {
        const url = await shareLink();
        const body = `${text}\n\nPDF com números e gráficos: ${url}\n(o link vale por 30 dias)`;
        location.href = `mailto:${patient.email ?? ""}?subject=${encodeURIComponent(`Comparação das avaliações físicas — ${patient.fullName}`)}&body=${encodeURIComponent(body)}`;
      }
    } catch (e) {
      w?.close();
      if ((e as Error).name !== "AbortError") setErr(e instanceof ApiError ? e.message : "Não foi possível preparar o envio.");
    } finally { setBusy(""); }
  }

  return (
    <div className="card p-4" data-testid="comparador">
      <button className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="flex items-center gap-2 text-sm font-semibold"><GitCompareArrows size={16} className="text-brand-700" /> Comparar avaliações</span>
        <span className="flex items-center gap-2 text-xs text-slate-500">{chosen.length} de {sorted.length} escolhidas<ChevronDown size={16} className={`transition ${open ? "rotate-180" : ""}`} /></span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Escolha as avaliações
              <button className="btn-ghost normal-case tracking-normal" onClick={() => setSel(new Set(sorted.map((a) => a.id)))}>Todas</button>
              {sorted.length > 1 && <button className="btn-ghost normal-case tracking-normal" onClick={() => setSel(new Set([sorted[0].id, sorted[sorted.length - 1].id]))}>Primeira e última</button>}
              {sorted.length > 1 && <button className="btn-ghost normal-case tracking-normal" onClick={() => setSel(new Set(sorted.slice(-2).map((a) => a.id)))}>Últimas duas</button>}
            </div>
            <div className="flex flex-wrap gap-1.5" data-testid="comparador-datas">
              {sorted.map((a) => (
                <label key={a.id} className={`chip cursor-pointer select-none gap-1.5 ${sel.has(a.id) ? "bg-brand-600 text-white" : ""}`}>
                  <input type="checkbox" className="sr-only" checked={sel.has(a.id)} onChange={() => toggle(a.id)} />
                  {shortDate(a.date)}{a.weightKg != null ? ` · ${fmt(a.weightKg, 1)} kg` : ""}
                </label>
              ))}
            </div>
          </div>
          {chosen.length === 0 ? <p className="text-sm text-slate-500">Escolha ao menos uma avaliação.</p> : <>
            <div className="flex flex-wrap gap-2" data-testid="comparador-acoes">
              <a className="btn" href={pdfPath} target="_blank" rel="noreferrer" data-testid="comparador-ver-pdf"><FileText size={16} /> Visualizar PDF</a>
              <a className="btn" href={`${pdfPath}&dl=1`} download={fileName(patient.fullName, c.dates)} data-testid="comparador-salvar-pdf"><Download size={16} /> Salvar PDF</a>
              {asPatient && <button className="btn" disabled={!!busy} data-testid="comparador-enviar-pdf" onClick={async () => { setErr(""); setBusy("send"); try { setErr(await sendPdf(pdfPath, fileName(patient.fullName, c.dates), "Comparação de avaliações")); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } }}><Send size={16} /> {busy === "send" ? "Preparando…" : "Enviar PDF"}</button>}
              {!asPatient && <button className="btn" disabled={!!busy} onClick={() => run("email")} data-testid="comparador-email"><Mail size={16} /> {busy === "email" ? "Preparando…" : "Enviar por e-mail"}</button>}
              {!asPatient && <button className="btn" disabled={!!busy} onClick={() => run("whats")} data-testid="comparador-whats"><MessageCircle size={16} /> {busy === "whats" ? "Preparando…" : "Enviar pelo WhatsApp"}</button>}
            </div>
            {!asPatient && !patient.mobile && <p className="text-xs text-slate-500">Sem celular no cadastro: o WhatsApp abre para você escolher o contato.</p>}
            {!asPatient && !patient.email && <p className="text-xs text-slate-500">Sem e-mail no cadastro: o e-mail abre sem destinatário.</p>}
            {err && <p className="text-sm text-red-700">{err}</p>}
            <ComparisonView c={c} testId="quadro-comparador" footnote={chosen.length > 1 ? "Diferença entre as duas últimas avaliações escolhidas que têm a medida." : "Escolha duas ou mais para ver a diferença."} />
          </>}
        </div>
      )}
    </div>
  );
}

/** Celular no formato do wa.me (só dígitos, com DDI; sem DDI assume Brasil). */
export function waPhone(mobile: string | null): string {
  const d = (mobile ?? "").replace(/\D/g, "");
  if (!d) return "";
  return (mobile ?? "").trim().startsWith("+") ? d : `55${d.replace(/^55(?=\d{10,11}$)/, "")}`;
}
const fileName = (name: string, dates: string[]) => `comparacao-avaliacoes-${name.split(" ")[0].normalize("NFD").replace(/[^\w]/g, "").toLowerCase()}-${dates.at(-1) ?? ""}.pdf`;
