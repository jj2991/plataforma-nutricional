import { config } from "dotenv";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(here, "../../../.env"), quiet: true });

/**
 * Hospedagem de DEMONSTRAÇÃO (Vercel, só dados fictícios): se as chaves não foram
 * cadastradas, derivamos chaves a partir da URL do banco (que já é secreta) e
 * gravamos anexos em /tmp. Para uso real com pacientes, cadastre DATA_ENCRYPTION_KEY
 * e FILE_URL_SECRET próprias e um armazenamento de arquivos persistente.
 */
// A integração Neon da Vercel também pode expor POSTGRES_URL.
process.env.DATABASE_URL ||= process.env.POSTGRES_URL;
if (process.env.VERCEL && process.env.DATABASE_URL) {
  const derive = (label: string) => createHash("sha256").update(`${label}:${process.env.DATABASE_URL}`).digest("base64");
  process.env.DATA_ENCRYPTION_KEY ||= derive("porcao-data-key");
  process.env.FILE_URL_SECRET ||= derive("porcao-file-url");
  process.env.STORAGE_DIR ||= "/tmp/porcao-storage";
}
