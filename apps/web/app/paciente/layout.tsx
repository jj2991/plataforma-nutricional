import type { Metadata } from "next";
import { requireActor } from "@/lib/server";
export const metadata: Metadata = { title: "Nutri Roni" };
export default async function L({ children }: { children: React.ReactNode }) {
  await requireActor(["patient"]);
  return <div className="mx-auto min-h-screen max-w-md">{children}</div>;
}
