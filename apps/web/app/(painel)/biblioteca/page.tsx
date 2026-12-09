import { redirect } from "next/navigation";

/** A biblioteca de refeições agora fica em Alimentos › Refeições. */
export default function Biblioteca() {
  redirect("/alimentos?aba=refeicoes");
}
