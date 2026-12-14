import type { MetadataRoute } from "next";

/** Ícone e nome ao salvar na tela de início do celular (pedido do Jorge, 14/12): fundo verde, logo branco, "Ntr. Roni Cardoso". */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ntr. Roni Cardoso",
    short_name: "Ntr. Roni Cardoso",
    description: "Seu acompanhamento nutricional",
    start_url: "/paciente",
    scope: "/",
    display: "standalone",
    background_color: "#1B1C38",
    theme_color: "#1B1C38",
    lang: "pt-BR",
    icons: [
      { src: "/app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
