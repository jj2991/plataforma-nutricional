/** Máscaras de digitação (o que o Roni digita já aparece formatado). */
const digits = (s: string) => s.replace(/\D/g, "");

/** 01021990 → 01/02/1990 */
export function maskDate(s: string): string {
  const d = digits(s).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** 12345678901 → 123.456.789-01 */
export function maskCpf(s: string): string {
  const d = digits(s).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Celular do Brasil: 11987654321 → (11) 98765-4321. Outros países: só dígitos agrupados. */
export function maskPhone(s: string, ddi: string): string {
  let d = digits(s);
  if (ddi !== "55") return d.slice(0, 13).replace(/(\d{3})(?=\d)/g, "$1 ").trim();
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const COUNTRIES: { ddi: string; name: string; flag: string }[] = [
  { ddi: "55", name: "Brasil", flag: "🇧🇷" },
  { ddi: "351", name: "Portugal", flag: "🇵🇹" },
  { ddi: "1", name: "Estados Unidos / Canadá", flag: "🇺🇸" },
  { ddi: "54", name: "Argentina", flag: "🇦🇷" },
  { ddi: "598", name: "Uruguai", flag: "🇺🇾" },
  { ddi: "595", name: "Paraguai", flag: "🇵🇾" },
  { ddi: "56", name: "Chile", flag: "🇨🇱" },
  { ddi: "591", name: "Bolívia", flag: "🇧🇴" },
  { ddi: "51", name: "Peru", flag: "🇵🇪" },
  { ddi: "57", name: "Colômbia", flag: "🇨🇴" },
  { ddi: "34", name: "Espanha", flag: "🇪🇸" },
  { ddi: "39", name: "Itália", flag: "🇮🇹" },
  { ddi: "33", name: "França", flag: "🇫🇷" },
  { ddi: "49", name: "Alemanha", flag: "🇩🇪" },
  { ddi: "44", name: "Reino Unido", flag: "🇬🇧" },
  { ddi: "353", name: "Irlanda", flag: "🇮🇪" },
  { ddi: "41", name: "Suíça", flag: "🇨🇭" },
  { ddi: "81", name: "Japão", flag: "🇯🇵" },
  { ddi: "61", name: "Austrália", flag: "🇦🇺" },
];
