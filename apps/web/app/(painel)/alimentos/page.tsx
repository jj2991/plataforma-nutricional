import { AlimentosTabs } from "@/components/meals/AlimentosTabs";
import { ABAS, type Aba } from "@/components/meals/abas";

export default async function Alimentos({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = await searchParams;
  const initial = (ABAS.some(([k]) => k === aba) ? aba : "refeicoes") as Aba;
  return <AlimentosTabs initial={initial} />;
}
