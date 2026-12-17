/** Painel › Aniversariantes do mês (pedido do Jorge, 17/12). */
import Link from "next/link";
import { Cake } from "lucide-react";

interface B { id: string; fullName: string; day: number; turns: number; mobile: string | null }
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function Aniversariantes({ list, todayDay, month, canOpenPatient }: { list: B[]; todayDay: number; month: number; canOpenPatient: boolean }) {
  return (
    <section className="card min-w-0 p-4" data-testid="aniversariantes">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Cake size={16} className="text-brand-700" />Aniversariantes de {MESES[month - 1]}{list.length > 0 && <span className="chip">{list.length}</span>}</h2>
      {list.length ? (
        <ul className="aniv-lista grid max-h-96 grid-cols-1 gap-x-8 overflow-y-auto md:grid-flow-col md:grid-cols-2" style={{ "--aniv-linhas": Math.ceil(list.length / 2) } as React.CSSProperties}>
          {list.map((p) => {
            const hoje = p.day === todayDay, passou = p.day < todayDay;
            const tel = (p.mobile ?? "").replace(/\D/g, "");
            return (
              <li key={p.id} className={`flex items-center justify-between gap-2 border-b border-navy-900/[0.06] py-1.5 text-sm ${passou ? "opacity-55" : ""}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <b className={`num w-12 shrink-0 rounded-lg py-0.5 text-center text-xs ${hoje ? "bg-brand-600 text-white" : "bg-slate-100"}`}>{String(p.day).padStart(2, "0")}/{String(month).padStart(2, "0")}</b>
                  <span className="truncate">{p.fullName}</span>
                  {p.turns > 0 && p.turns < 120 && <span className="shrink-0 text-xs text-slate-500">· {p.turns} anos</span>}
                  {hoje && <span className="chip shrink-0 bg-green-50 text-ok">hoje 🎉</span>}
                </span>
                <span className="flex shrink-0 gap-1">
                  {tel && <a className="btn-ghost" href={`https://wa.me/${(p.mobile ?? "").startsWith("+") ? tel : `55${tel.replace(/^55/, "")}`}?text=${encodeURIComponent(`Feliz aniversário, ${p.fullName.split(" ")[0]}! 🎉`)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                  {canOpenPatient && <Link className="btn-ghost" href={`/pacientes/${p.id}`}>Abrir</Link>}
                </span>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-slate-500">Nenhum aniversariante este mês.</p>}
    </section>
  );
}
