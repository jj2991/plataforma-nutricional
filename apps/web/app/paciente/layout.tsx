import { requireActor } from "@/lib/server";
export default async function L({ children }: { children: React.ReactNode }) {
  await requireActor(["patient"]);
  return <div className="mx-auto min-h-screen max-w-md">{children}</div>;
}
