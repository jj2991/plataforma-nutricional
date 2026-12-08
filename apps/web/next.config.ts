import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@porcao/core", "@porcao/db"],
  serverExternalPackages: ["pdfkit", "pg"],
  typedRoutes: false,
};
export default config;
