"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useThemePref, type ThemePref } from "@/lib/theme";

const OPTS: { key: ThemePref; label: string; Icon: typeof Sun }[] = [
  { key: "claro", label: "Claro", Icon: Sun },
  { key: "escuro", label: "Escuro", Icon: Moon },
  { key: "auto", label: "Automático", Icon: Monitor },
];

/** Escolha do tema (Configurações › Aparência). Vale só para este aparelho. */
export function ThemePicker() {
  const [pref, setPref] = useThemePref();
  return (
    <section className="card p-4" data-testid="aparencia">
      <h2 className="text-sm font-semibold">Aparência</h2>
      <p className="mb-3 text-xs text-slate-500">Modo noturno: escolha o tema deste aparelho. “Automático” segue o tema do celular ou do computador.</p>
      <div className="segmented" role="radiogroup" aria-label="Tema">
        {OPTS.map(({ key, label, Icon }) => (
          <button key={key} type="button" role="radio" aria-checked={pref === key} data-testid={`tema-${key}`} className={`${pref === key ? "tab-active" : "tab"} inline-flex items-center gap-1.5`} onClick={() => setPref(key)}>
            <Icon size={15} aria-hidden />{label}
          </button>
        ))}
      </div>
    </section>
  );
}
