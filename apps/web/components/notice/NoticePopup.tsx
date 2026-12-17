"use client";
/**
 * Recado do nutri no app do paciente (pedido do Jorge, 17/12): aparece uma vez, ao abrir o app, e some.
 * Um parágrafo; quanto mais curto, maior a letra; sem hifenização.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { noticeFontSize } from "@porcao/core";
import { X } from "lucide-react";
import { BRAND } from "@/lib/brand";

export interface Notice { id: string; text: string; createdAt: string }

/** O cartão do recado. `preview` desenha sem fundo nem portal (menu › Recado do nutri).
 *  Sem botão: só um X discreto no canto (Jorge, 17/12); o texto se distribui em linhas equilibradas no cartão. */
export function NoticeCard({ text, onClose, step, preview }: { text: string; onClose?: () => void; step?: { i: number; n: number }; preview?: boolean }) {
  const { fontSize, lineHeight } = noticeFontSize(text || " ");
  return (
    <div className={`relative w-full max-w-[22rem] ${preview ? "" : "recado-entra"}`} data-testid={preview ? "recado-previa" : "recado-popup"}>
      {/* selo redondo com a marca, metade para fora do cartão (como na referência) */}
      <div className="recado-selo absolute left-1/2 top-0 z-10 grid size-[5.5rem] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white shadow-[0_10px_30px_-8px_rgba(27,28,56,0.35)] ring-[6px] ring-white/60">
        <img src={BRAND.logo.green} alt="" className="w-[3.4rem]" />
        <span className="absolute right-1.5 top-1.5 size-4 rounded-full bg-brand-600 ring-[3px] ring-white" aria-hidden />
      </div>
      <div className="recado-cartao relative flex min-h-[15rem] flex-col rounded-[30px] bg-white px-7 pb-7 pt-14 text-center shadow-[0_24px_60px_-20px_rgba(27,28,56,0.55)]">
        <button type="button" onClick={onClose} tabIndex={preview ? -1 : 0} aria-label={step && step.i < step.n - 1 ? "Próximo recado" : "Fechar recado"} data-testid="recado-fechar"
          className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-slate-400 outline-none transition hover:bg-slate-100 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-brand-600/40 active:scale-90">
          <X size={17} strokeWidth={2} aria-hidden />
        </button>
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">Recado do seu nutri</div>
        <div className="flex flex-1 flex-col justify-center py-4">
          <p className="recado-texto mx-auto font-semibold text-navy-900" style={{ fontSize, lineHeight }} data-testid="recado-texto">
            {text || <span className="text-slate-400">Seu recado aparece aqui</span>}
          </p>
        </div>
        <div className="text-[13px] text-slate-500">{BRAND.name}{step && step.n > 1 && <span className="text-slate-400"> · {step.i + 1} de {step.n}</span>}</div>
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
