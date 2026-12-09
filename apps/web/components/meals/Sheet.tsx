"use client";
/** Popup (janela sobre a tela) no estilo vidro. Fecha com Esc. */
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function Sheet({ title, onClose, children, footer, wide, level = 0, testId }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean; level?: number; testId?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  // Portal: um ancestral com backdrop-filter (vidro fosco) prenderia o "fixed" dentro dele.
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 grid place-items-center overflow-y-auto bg-navy-900/40 p-3 backdrop-blur-sm" style={{ zIndex: 50 + level * 10 }} role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
      <div className={`card my-6 flex max-h-[92vh] w-full flex-col bg-white/90 ${wide ? "max-w-4xl" : "max-w-xl"}`}>
        <div className="flex items-center justify-between border-b border-navy-900/[0.06] px-5 py-3.5">
          <h2 className="text-[17px] font-semibold text-navy-900">{title}</h2>
          <button className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-navy-900/[0.06] px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
