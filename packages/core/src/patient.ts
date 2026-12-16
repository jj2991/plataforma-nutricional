/** Cadastro do paciente: validações de CPF, celular, e-mail e cálculo de idade. */
import { z } from "zod";

export const onlyDigits = (s: string) => (s ?? "").replace(/\D/g, "");

export function isValidCpf(input: string): boolean {
  const c = onlyDigits(input);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (len: number) => {
    let s = 0;
    for (let i = 0; i < len; i++) s += Number(c[i]) * (len + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function formatCpf(input: string): string {
  const c = onlyDigits(input);
  return c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

/** Exibição protegida: ***.456.789-** */
export function maskCpf(input: string | null | undefined): string {
  const c = onlyDigits(input ?? "");
  if (c.length !== 11) return "—";
  return `***.${c.slice(3, 6)}.${c.slice(6, 9)}-**`;
}

const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48,
  49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/** Aceita "+55 (11) 98765-4321", "11987654321", "011 98765 4321"… Retorna 11 dígitos ou null. */
export function normalizeMobile(input: string): string | null {
  let d = onlyDigits(input);
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 12 && d.startsWith("0")) d = d.slice(1);
  if (d.length !== 11) return null;
  if (!DDDS.has(Number(d.slice(0, 2)))) return null;
  if (d[2] !== "9") return null;
  return d;
}

export function formatMobile(d: string): string {
  if (d.startsWith("+")) return d; // número de outro país, guardado como +DDI…
  return d.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
}

/** Celular de outro país: "+351 912 345 678" → "+351912345678" (8 a 15 dígitos com o DDI). */
export function normalizeIntlMobile(input: string): string | null {
  if (!input.trim().startsWith("+")) return null;
  const d = onlyDigits(input);
  if (d.startsWith("55")) return null; // Brasil usa a validação com DDD
  return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
}

export function ageOn(birthDate: string, on: Date = new Date()): number {
  const [y, m, d] = birthDate.split("-").map(Number);
  let age = on.getFullYear() - y;
  const before = on.getMonth() + 1 < m || (on.getMonth() + 1 === m && on.getDate() < d);
  if (before) age--;
  return age;
}

/** Aceita "dd/mm/aaaa" ou "aaaa-mm-dd". */
export function parseBirthDate(input: string): string | null {
  const s = input.trim();
  let y: number, m: number, d: number;
  let mt = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (mt) [d, m, y] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else if ((mt = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [y, m, d] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (dt.getTime() > Date.now() || y < 1900) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export const patientSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, "Informe o nome completo")
    .refine((s) => s.split(/\s+/).length >= 2, "Informe nome e sobrenome"),
  birthDate: z.string().transform((s, ctx) => {
    const v = parseBirthDate(s);
    if (!v) ctx.addIssue({ code: "custom", message: "Data de nascimento inválida" });
    return v ?? "";
  }),
  // Só nome e nascimento são obrigatórios; o resto, se preenchido, é validado (vazio = não informado).
  email: z.string().optional().default("").transform((s, ctx) => {
    const v = s.trim().toLowerCase();
    if (v && !z.string().email().safeParse(v).success) ctx.addIssue({ code: "custom", message: "E-mail inválido" });
    return v || null;
  }),
  mobile: z.string().optional().default("").transform((s, ctx) => {
    if (!onlyDigits(s) || /^\+?\d{1,3}$/.test(s.trim())) return null; // só o DDI = vazio
    const v = normalizeIntlMobile(s) ?? normalizeMobile(s);
    if (!v) ctx.addIssue({ code: "custom", message: s.trim().startsWith("+") && !onlyDigits(s).startsWith("55") ? "Celular inválido para o país escolhido" : "Celular inválido: informe DDD + 9 dígitos" });
    return v ?? null;
  }),
  cpf: z.string().optional().default("").transform((s, ctx) => {
    const v = onlyDigits(s);
    if (!v) return null;
    if (!isValidCpf(v)) ctx.addIssue({ code: "custom", message: "CPF inválido" });
    return v;
  }),
  sex: z.preprocess((v) => (v === "" || v == null ? null : v), z.enum(["M", "F"]).nullable()),
  notes: z.string().trim().max(4000).optional().default(""),
  /** local de atendimento (opcional; vazio = sem local) */
  locationId: z.string().trim().optional().default(""),
});
export type PatientInput = z.input<typeof patientSchema>;

/** Roteiro de anamnese do nutricionista (ordem definida por ele). */
export const anamnesisSchema = z.object({
  objective: z.string().default(""),
  exercise: z
    .array(
      z.object({
        modality: z.string(),
        frequencyPerWeek: z.number().nullable().default(null),
        durationMin: z.number().nullable().default(null),
        notes: z.string().default(""),
      }),
    )
    .default([]),
  /** Texto livre embaixo das modalidades (pedido do Jorge, 16/12). */
  exerciseNotes: z.string().default(""),
  conditions: z.string().default(""),
  medications: z.string().default(""),
  bowel: z.object({ timesPerWeek: z.number().nullable().default(null), notes: z.string().default("") }).default({}),
  supplements: z.string().default(""),
  allergies: z.array(z.string()).default([]),
  intolerances: z.array(z.string()).default([]),
  aversions: z.array(z.string()).default([]),
  freeNotes: z.string().default(""),
});
export type Anamnesis = z.infer<typeof anamnesisSchema>;
