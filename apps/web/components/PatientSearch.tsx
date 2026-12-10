"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { api } from "@/lib/api-client";

interface Row { id: string; fullName: string; age: number | null; mobile: string | null; hasAccount: boolean; lastConsultation: string | null; locationName: string | null }
type Sort = "ultima" | "nome" | "nome-desc" | "criacao";
// [chave, rótulo, rótulo curto para celular]
const SORTS: [Sort, string, string][] = [["ultima", "Última consulta", "Última consulta"], ["nome", "Nome A–Z", "A–Z"], ["nome-desc", "Nome Z–A", "Z–A"], ["criacao", "Data de criação", "Criação"]];
const SORT_KEY = "porcao:pacientes-ordem";
const LOCAL_KEY = "porcao:pacientes-local";
const brDate = (d: string) => d.split("-").reverse().join("/");

/**
 * Lista de pacientes com busca.
 * - modo "lista" (menu Pacientes): ordenação (última consulta, nome A–Z/Z–A, data de criação), filtro por local e arquivados.
 * - modo "recentes" (Painel): só a busca; sem texto mostra os 5 pacientes das consultas mais recentes.
 */
export function PatientSearch({ mode = "lista" }: { mode?: "lista" | "recentes" }) {
  const lista = mode === "lista";
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [sort, setSort] = useState<Sort>("ultima");
  const [local, setLocal] = useState("");
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    if (!lista) return;
    const s = localStorage.getItem(SORT_KEY) as Sort | null;
    if (s && SORTS.some(([k]) => k === s)) setSort(s);
    setLocal(localStorage.getItem(LOCAL_KEY) ?? "");
    api<{ id: string; name: string }[]>("/settings/locations").then(setLocations).catch(() => setLocations([]));
  }, [lista]);

  const recent = !lista && !q.trim();
  useEffect(() => {
    const p = new URLSearchParams({ q, ordem: lista ? sort : "ultima" });
    if (lista && archived) p.set("archived", "1");
    if (lista && local) p.set("local", local);
    if (recent) { p.set("limite", "5"); p.set("comConsulta", "1"); }
    const t = setTimeout(() => api<Row[]>(`/patients?${p}`).then(setRows), 150);
    return () => clearTimeout(t);
  }, [q, archived, sort, local, lista, recent]);

  const chooseSort = (s: Sort) => { setSort(s); localStorage.setItem(SORT_KEY, s); };
  const chooseLocal = (l: string) => { setLocal(l); localStorage.setItem(LOCAL_KEY, l); };
  // filtro guardado de um local que foi excluído
  const localValid = !local || local === "sem" || locations.some((l) => l.id === local);
  useEffect(() => { if (locations.length && !localValid) chooseLocal(""); }, [locations, localValid]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card p-3" data-testid="lista-pacientes">
      <input className="input" placeholder="Buscar paciente por nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar paciente" />
      {lista && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="segmented" role="tablist" aria-label="Ordenar pacientes">
            {SORTS.map(([k, l, c]) => <button key={k} type="button" role="tab" aria-selected={sort === k} aria-label={l} className={`${sort === k ? "tab-active" : "tab"} px-2.5 sm:px-3.5`} onClick={() => chooseSort(k)}><span className="sm:hidden">{c}</span><span className="hidden sm:inline">{l}</span></button>)}
          </div>
          <select className="input w-auto max-w-full py-1.5 text-sm" aria-label="Local de atendimento" value={localValid ? local : ""} onChange={(e) => chooseLocal(e.target.value)}>
            <option value="">Todos os locais</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value="sem">Sem local definido</option>
          </select>
          <label className="flex items-center gap-1 whitespace-nowrap text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Arquivados</label>
        </div>
      )}
      {recent && <h2 className="mt-3 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Últimas consultas</h2>}
      <ul className="mt-2 divide-y divide-navy-900/[0.06]">
        {rows?.map((p) => (
          <li key={p.id}>
            <Link href={`/pacientes/${p.id}`} className="flex flex-col gap-0.5 px-1 py-2 text-sm hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <span className="font-medium">{p.fullName}</span>
              <span className="flex shrink-0 flex-wrap items-center gap-x-2 text-xs text-slate-500">
                {p.lastConsultation && <span>Última consulta {brDate(p.lastConsultation)}</span>}
                {p.locationName && <span className="inline-flex items-center gap-0.5"><MapPin size={11} />{p.locationName}</span>}
                <span>{[p.age != null ? `${p.age} anos` : null, p.mobile, p.hasAccount ? "app ativo" : null].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          </li>
        ))}
        {rows && !rows.length && <li className="py-2 text-sm text-slate-500">{recent ? "Nenhuma consulta registrada ainda." : "Nenhum paciente."}</li>}
        {!rows && <li className="py-2 text-sm text-slate-500">Carregando…</li>}
      </ul>
      {lista && rows && rows.length > 0 && <p className="mt-1 px-1 text-xs text-slate-500">{rows.length === 1 ? "1 paciente" : `${rows.length} pacientes`}</p>}
    </div>
  );
}
