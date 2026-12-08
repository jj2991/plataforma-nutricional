import type { Viewport } from "next";

/** Tela de login ocupa exatamente a tela do celular (sem faixa branca nem rolagem no Safari). */
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1B1C38" };

export default function EntrarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
