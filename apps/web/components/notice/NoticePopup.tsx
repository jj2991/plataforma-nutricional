"use client";
/**
 * Recado do nutri no app do paciente (pedido do Jorge, 17/12): aparece uma vez, ao abrir o app, e some.
 * Um parágrafo; quanto mais curto, maior a letra; sem hifenização.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { noticeFontSize } from "@porcao/core";
import { BRAND } from "@/lib/brand";

export interface Notice { id: string; text: string; createdAt: string }

/** O cartão do recado. `preview` desenha sem fundo nem portal (Configurações › Recado do nutri). */
export function NoticeCard({ text, onClose, step, preview }: { text: string; onClose?: () => void; step?: { i: number; n: number }; preview?: boolean }) {
  const { fontSize, lineHeight } = noticeFontSize(text || " ");
  const last = !step || step.i === step.n - 1;
  return (
    <div className={`relative w-full max-w-[22rem] ${preview ? "" : "recado-entra"}`} data-testid={preview ? "recado-previa" : "recado-popup"}>
      {/* selo redondo com a marca, metade para fora do cartão (como na referência) */}
      <div className="recado-selo absolute left-1/2 top-0 z-10 grid size-[5.5rem] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white shadow-[0_10px_30px_-8px_rgba(27,28,56,0.35)] ring-[6px] ring-white/60">
        <img src={BRAND.logo.green} alt="" className="w-[3.4rem]" />
        <span className="absolute right-1.5 top-1.5 size-4 rounded-full bg-brand-600 ring-[3px] ring-white" aria-hidden />
      </div>
      <div className="recado-cartao rounded-[30px] bg-white px-6 pb-6 pt-14 text-center shadow-[0_24px_60px_-20px_rgba(27,28,56,0.55)]">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">Recado do seu nutri</div>
        <p
          className="recado-texto mx-auto mt-3 font-semibold text-navy-900"
          style={{ fontSize, lineHeight }}
          data-testid="recado-texto"
        >
          {text || <span className="text-slate-400">Seu recado aparece aqui</span>}
        </p>
        <div className="mt-3 text-[13px] text-slate-500">{BRAND.name}</div>
        <button type="button" className="mt-5 w-full rounded-full bg-brand-600 py-3 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(70,157,83,0.9)] transition outline-none focus-visible:ring-2 focus-visible:ring-brand-600/50 focus-visible:ring-offset-2 active:scale-[0.97]" onClick={onClose} tabIndex={preview ? -1 : 0}>
          {last ? "Entendi" : "Próximo"}
        </button>
        {step && step.n > 1 && <div className="mt-2 text-xs text-slate-400">{step.i + 1} de {step.n}</div>}
      </div>
    </div>
  );
}

/** Busca os recados pendentes ao abrir o app; o servidor já os marca como vistos (não voltam a aparecer). */
export function NoticePopup({ load }: { load: () => Promise<Notice[]> }) {
  const [list, setList] = useState<Notice[]>([]);
  const [i, setI] = useState(0);
  useEffect(() => { load().then((x) => setList(x ?? [])).catch(() => {}); }, [load]);
  const cur = list[i];
  if (!cur || typeof document === "undefined") return null;
  const next = () => (i + 1 < list.length ? setI(i + 1) : setList([]));
  return createPortal(
    <div className="recado-fundo fixed inset-0 z-[95] grid place-items-center bg-navy-900/45 px-6 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Recado do seu nutri" onClick={(e) => { if (e.target === e.currentTarget) next(); }}>
      <NoticeCard key={cur.id} text={cur.text} onClose={next} step={{ i, n: list.length }} />
    </div>,
    document.body,
  );
}
