import "./globals.css";
import type { Metadata, Viewport } from "next";
import { THEME_BOOT } from "@/lib/theme-boot";

export const metadata: Metadata = {
  title: "Roni Cardoso",
  description: "Plataforma de atendimento nutricional",
  applicationName: "Ntr. Roni Cardoso",
  // Salvo na tela de início: nome "Ntr. Roni Cardoso", ícone verde com o logo branco e tela cheia
  // (o conteúdo vai até o topo, atrás da barra de status, como em app nativo).
  appleWebApp: { capable: true, title: "Ntr. Roni Cardoso", statusBarStyle: "black-translucent" },
  icons: { apple: [{ url: "/app/apple-touch-icon.png", sizes: "180x180" }] },
  other: { "mobile-web-app-capable": "yes" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1B1C38" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
