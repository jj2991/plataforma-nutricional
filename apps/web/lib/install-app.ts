"use client";
/**
 * "Baixar aplicativo" (pedido do Jorge, 16/12): salva o app na tela de início com um clique.
 * Android/Chrome/Edge: o navegador dispara `beforeinstallprompt`; guardamos o evento e o botão abre
 * a janela "Instalar app" do próprio navegador. iPhone/iPad: a Apple não deixa abrir esse atalho por
 * código, então o botão mostra o caminho curto (Compartilhar › Adicionar à Tela de Início).
 */
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

let deferred: BeforeInstallPromptEvent | null = null;
if (typeof window !== "undefined") {
  // Registrado no carregamento do módulo: o evento pode chegar antes do React montar a página.
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; });
}

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
export function isIos() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}


export const OTHER_HINT = "Abra o menu do navegador (⋮) e toque em “Instalar app” ou “Adicionar à tela inicial”.";

export function useInstallApp() {
  const [installed, setInstalled] = useState(false);
  const [hint, setHint] = useState("");
  const [iosGuide, setIosGuide] = useState(false);
  useEffect(() => {
    setInstalled(isStandalone());
    const done = () => { setInstalled(true); setHint(""); };
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, []);
  async function run() {
    if (deferred) {
      const ev = deferred; deferred = null;
      await ev.prompt();
      const r = await ev.userChoice.catch(() => null);
      if (r?.outcome === "accepted") setInstalled(true);
      return;
    }
    // iPhone: a Apple não deixa instalar por código; abre o passo a passo (3 toques) em vez de só um texto.
    if (isIos()) { setIosGuide(true); return; }
    setHint(OTHER_HINT);
  }
  return { installed, hint, run, iosGuide, closeIosGuide: () => setIosGuide(false) };
}
