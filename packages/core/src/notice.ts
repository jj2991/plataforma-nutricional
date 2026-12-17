/**
 * Recado do nutri: popup que aparece uma vez no app do paciente, nas 24 h seguintes ao envio.
 * Um parágrafo só. Quanto mais curto o texto, maior a letra no popup (pedido do Jorge, 17/12).
 */
export const NOTICE_MAX_CHARS = 280;
export const NOTICE_HOURS = 24;

/** Um parágrafo: quebras de linha viram espaço e espaços repetidos somem. */
export function cleanNoticeText(raw: string): string {
  return raw.replace(/\s*[\r\n]+\s*/g, " ").replace(/[ \t]{2,}/g, " ");
}

/** Tamanho da letra (px) e altura da linha conforme o tamanho do recado. */
export function noticeFontSize(text: string): { fontSize: number; lineHeight: number } {
  const n = text.trim().length;
  const fontSize = n <= 40 ? 28 : n <= 80 ? 24 : n <= 140 ? 21 : n <= 210 ? 18.5 : 17;
  return { fontSize, lineHeight: fontSize >= 24 ? 1.2 : fontSize >= 20 ? 1.3 : 1.4 };
}
