/**
 * IDENTIDADE VISUAL — ponto central.
 * Cores: azul-marinho #1B1C38 e verde #469D53 (tons em app/globals.css › @theme).
 * Logos em public/marca/ (branco para fundos escuros, verde/azul para fundos claros e PDF).
 * App Expo: apps/mobile/src/theme.ts. PDF: lib/pdf.ts usa BRAND abaixo.
 */
export const BRAND = {
  name: "Atendimento nutricional",
  colors: { navy: "#1B1C38", green: "#469D53", greenDark: "#34773F" },
  logo: { white: "/marca/logo-branco.png", green: "/marca/logo-verde.png", navy: "/marca/logo-azul.png" },
  logoAspect: 1072 / 611,
};
