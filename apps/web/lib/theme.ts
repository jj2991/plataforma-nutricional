"use client";
/**
 * Tema claro/escuro (pedido do Jorge, 14/12): cada pessoa escolhe em Configurações — no computador
 * e no app do paciente. "auto" segue o aparelho. Guardado no aparelho (localStorage).
 */
import { useEffect, useState } from "react";

export type ThemePref = "claro" | "escuro" | "auto";
import { THEME_KEY, OLD_KEY } from "./theme-boot";
export { THEME_KEY };


export function readPref(): ThemePref {
  // Sem escolha, começa sempre no escuro (pedido do Jorge, 14/12).
  if (typeof window === "undefined") return "escuro";
  const v = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(OLD_KEY);
  return v === "claro" || v === "auto" ? v : "escuro";
}
export function applyTheme(pref: ThemePref) {
  const dark = pref === "escuro" || (pref === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("tema-escuro", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b0c18" : "#1B1C38");
}
export function useThemePref(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>("escuro");
  useEffect(() => {
    setPref(readPref());
    // "Automático": acompanha quando o aparelho troca de claro para escuro.
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => { if (readPref() === "auto") applyTheme("auto"); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return [pref, (p: ThemePref) => { localStorage.setItem(THEME_KEY, p); localStorage.removeItem(OLD_KEY); setPref(p); applyTheme(p); }];
}
