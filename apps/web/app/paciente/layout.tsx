import type { Metadata } from "next";
import { requireActor } from "@/lib/server";
export const metadata: Metadata = { title: "Ntr. Roni Cardoso" };
export default async function L({ children }: { children: React.ReactNode }) {
  await requireActor(["patient"]);
  return <div className="mx-auto min-h-screen max-w-md">{children}</div>;
}
