import "./globals.css";
import type { Metadata, Viewport } from "next";
import { THEME_BOOT } from "@/lib/theme-boot";

export const metadata: Metadata = {
  title: "Roni Cardoso",
  // Cartão do link no WhatsApp (pedido do Jorge, 16/12): "Nutri. Roni Cardoso App".
  description: "Nutri. Roni Cardoso App",
  openGraph: { title: "Nutri. Roni Cardoso App", description: "Nutri. Roni Cardoso App", siteName: "Nutri. Roni Cardoso App", type: "website", locale: "pt_BR", images: [{ url: "/app/icon-512.png", width: 512, height: 512, alt: "Nutri. Roni Cardoso" }] },
  applicationName: "Ntr. Roni Cardoso",
  // Salvo na tela de início: nome "Ntr. Roni Cardoso", ícone verde com o logo branco e tela cheia
  // (o conteúdo vai até o topo, atrás da barra de status, como em app nativo).
  // 16/12: barra de status SÓLIDA ("black"). Com "black-translucent" o iOS 26 desenha o app por baixo do relógio
  // e aplica o desfoque do sistema no topo (o "embaçado" que o Jorge viu). Sólida, nada passa por baixo dela.
  appleWebApp: { capable: true, title: "Ntr. Roni Cardoso", statusBarStyle: "black" },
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
