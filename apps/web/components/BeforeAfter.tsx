"use client";
/** Antes e depois: primeira e última foto enviadas, lado a lado, com peso e % de gordura. */
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";

export interface BeforeAfterData {
  before: Side; after: Side; days: number; totalPhotos: number;
  delta: { weightKg: number | null; fatPct: number | null };
}
interface Side { photoId: string; takenOn: string; position: string; url: string; weightKg: number | null; fatPct: number | null }

const dataBR = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "");
const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const sinal = (v: number) => (v > 0 ? `+${num(v)}` : num(v));
function periodo(days: number) {
  const m = Math.round(days / 30.4);
  return m >= 1 ? `${m} ${m === 1 ? "mês" : "meses"}` : `${days} dias`;
}

/** No painel do nutricionista: busca sozinho e some quando ainda não há duas fotos. */
export function BeforeAfterLoader({ patientId }: { patientId: string }) {
  const [d, setD] = useState<BeforeAfterData | null>(null);
  useEffect(() => { api<BeforeAfterData | null>(`/patients/${patientId}/before-after`).then(setD).catch(() => setD(null)); }, [patientId]);
  return d ? <BeforeAfter d={d} /> : null;
}

export function BeforeAfter({ d, compact = false }: { d: BeforeAfterData; compact?: boolean }) {
  return (
    <section className="card overflow-hidden p-0" data-testid="antes-depois">
      <div className={`flex items-center justify-between gap-2 ${compact ? "px-4 pt-3" : "px-5 pt-4"}`}>
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Antes e depois</div>
          <div className={compact ? "text-sm font-semibold" : "font-semibold"}>{periodo(d.days)} de acompanhamento</div>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {d.delta.weightKg != null && <span className={`chip ${d.delta.weightKg < 0 ? "!bg-brand-600/10 !text-brand-700" : ""}`} data-testid="delta-peso">{sinal(d.delta.weightKg)} kg</span>}
          {d.delta.fatPct != null && <span className={`chip ${d.delta.fatPct < 0 ? "!bg-brand-600/10 !text-brand-700" : ""}`} data-testid="delta-gordura">{sinal(d.delta.fatPct)} p.p. gordura</span>}
        </div>
      </div>
      <div className={`grid grid-cols-2 ${compact ? "gap-2 p-3" : "gap-3 p-4"}`}>
        {([["Antes", d.before], ["Depois", d.after]] as const).map(([rotulo, s]) => (
          <figure key={rotulo} className="relative overflow-hidden rounded-2xl bg-navy-900/[0.04]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.url} alt={`Foto de ${rotulo.toLowerCase()} (${s.position}), ${dataBR(s.takenOn)}`} className={`w-full ${compact ? "aspect-[3/4] object-cover" : "h-[340px] object-contain"}`} />
            <span className={`absolute left-2 top-2 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur ${rotulo === "Antes" ? "bg-navy-900/70" : "bg-brand-600/85"}`}>{rotulo}</span>
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-900/80 to-transparent px-2.5 pb-2 pt-6 text-white">
              <div className="text-[11px] font-medium text-white/80">{dataBR(s.takenOn)}</div>
              <div className="num text-sm font-semibold">{s.weightKg != null ? `${num(s.weightKg)} kg` : "—"}</div>
              {s.fatPct != null && <div className="num text-xs text-white/85">{num(s.fatPct)}% gordura</div>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
