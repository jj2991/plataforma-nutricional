import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, nutritionistSettings, users, services } from "@porcao/db";

export const dynamic = "force-dynamic";
/** Página pública do nutricionista: apresentação, CRN, especialidades, locais e serviços para agendamento. */
export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await db.query.nutritionistSettings.findFirst({ where: eq(nutritionistSettings.publicSlug, slug) });
  if (!s) notFound();
  const u = await db.query.users.findFirst({ where: eq(users.id, s.userId) });
  const svc = await db.select().from(services).where(eq(services.nutritionistId, s.userId));
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <header className="-mx-6 -mt-6 mb-4 rounded-b-[32px] bg-gradient-to-br from-navy-900 to-navy-800 px-6 py-8 text-white shadow-[0_16px_40px_-16px_rgba(27,28,56,0.6)]"><img src="/marca/logo-verde.png" alt="Logo" className="mb-3 h-14 w-auto" /><h1 className="text-2xl font-bold">{u?.name}</h1><p className="text-sm text-navy-100">{s.crn}</p></header>
      {s.bio && <p>{s.bio}</p>}
      <div className="flex flex-wrap gap-1">{s.specialties.map((x) => <span key={x} className="chip">{x}</span>)}</div>
      {s.locations.length > 0 && <section><h2 className="font-semibold">Locais</h2>{s.locations.map((l) => <p key={l.name} className="text-sm">{l.name} — {l.address}</p>)}</section>}
      <section className="card p-4"><h2 className="mb-2 font-semibold">Serviços</h2>{svc.filter((x) => x.active).map((x) => <div key={x.id} className="flex justify-between border-t border-navy-900/[0.06] py-1.5 text-sm"><span>{x.name} · {x.durationMin} min · {x.modality}</span><b>{(x.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</b></div>)}
        <p className="mt-2 text-xs text-slate-500">Agendamento online: solicite pelo contato do consultório. (Reserva automática pela página pública fica disponível ao configurar e-mail/WhatsApp.)</p></section>
    </main>
  );
}
