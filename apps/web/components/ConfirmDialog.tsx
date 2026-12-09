"use client";
/** Confirmação antes de ações que apagam ou arquivam. */
import { useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";

export interface ConfirmOptions { title: string; message: React.ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<void> | void }

export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const dialog = opts && typeof document !== "undefined" && createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center bg-navy-900/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="confirm-title" data-testid="confirmar">
      <div className="card w-full max-w-md space-y-3 bg-white/95 p-5">
        <div className="flex items-start gap-3">
          {opts.danger && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-100 text-red-600"><AlertTriangle size={18} /></span>}
          <div>
            <h3 id="confirm-title" className="text-[17px] font-bold">{opts.title}</h3>
            <div className="mt-1 text-sm text-slate-600">{opts.message}</div>
          </div>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn" disabled={busy} onClick={() => { setOpts(null); setErr(""); }}>Cancelar</button>
          <button className={opts.danger ? "btn border-transparent bg-red-600 text-white hover:bg-red-700" : "btn-primary"} disabled={busy} onClick={async () => {
            setBusy(true); setErr("");
            try { await opts.onConfirm(); setOpts(null); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          }}>{busy ? "Aguarde…" : opts.confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
  return { confirm: setOpts, dialog };
}
