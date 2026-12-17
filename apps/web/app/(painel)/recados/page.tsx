import { redirect } from "next/navigation";
import { requireActor } from "@/lib/server";
import { NoticeConfig } from "@/components/config/NoticeConfig";

export const dynamic = "force-dynamic";

/** Menu › Recado do nutri (Jorge, 17/12: fica no menu, antes de Configurações). Só o nutricionista envia. */
export default async function Recados() {
  const actor = await requireActor(["nutritionist", "secretary"]);
  if (actor.role !== "nutritionist") redirect("/");
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 lg:p-6">
      <h1 className="large-title">Recado do nutri</h1>
      <NoticeConfig />
    </div>
  );
}
