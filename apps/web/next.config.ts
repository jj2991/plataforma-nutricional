import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@porcao/core", "@porcao/db"],
  serverExternalPackages: ["pdfkit", "pg", "exceljs"],
  typedRoutes: false,
  // Logos e imagens fixas: o navegador guarda por 1 dia e revalida depois (sem baixar de novo a cada tela).
  async headers() {
    return [{ source: "/(marca|demo)/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] }];
  },
};
export default config;
