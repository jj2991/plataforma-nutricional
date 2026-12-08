"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";

interface Entry { id: string; date: string; time: string; slotLabel: string | null; offPlan: boolean; text: string; photoFileId: string | null; planVersionId: string | null; hunger: number | null; satiety: number | null; symptoms: string | null; comments: { id: string; text: string; authorId: string; createdAt: string }[] }

/** Diário com foto; comentário do profissional aparece junto ao registro. Mostra a versão da dieta vinculada. */
export function Diario({ patientId, canComment }: { patientId: string; canComment: boolean }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [versions, setVersions] = useState<Record<string, number>>({});
  const load = async () => {
    const e: Entry[] = await api(`/patients/${patientId}/diary`);
    setEntries(e);
    const vs = await api(`/patients/${patientId}/versions`).catch(() => []);
    setVersions(Object.fromEntries(vs.map((v: { id: string; versionNumber: number }) => [v.id, v.versionNumber])));
    const u: Record<string, string> = {};
    for (const x of e) if (x.photoFileId) u[x.photoFileId] = (await api(`/files/${x.photoFileId}/url`)).url;
    setUrls(u);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3" data-testid="diario">
      {entries.map((e) => (
        <div key={e.id} className="card p-3" data-testid="diary-entry">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <b>{new Date(e.date + "T12:00").toLocaleDateString("pt-BR")} {e.time} · {e.slotLabel ?? "Fora do plano"}</b>
            <span className="chip" data-testid="diary-version">{e.planVersionId ? `dieta v${versions[e.planVersionId] ?? "?"}` : "sem dieta publicada"}</span>
          </div>
          {e.photoFileId && urls[e.photoFileId] && <img src={urls[e.photoFileId]} alt="Foto da refeição" className="mt-2 max-h-60 rounded" />}
          {e.text && <p className="mt-1 text-sm">{e.text}</p>}
          {(e.hunger || e.satiety || e.symptoms) && <p className="text-xs text-slate-500">{e.hunger ? `Fome ${e.hunger}/5 ` : ""}{e.satiety ? `Saciedade ${e.satiety}/5 ` : ""}{e.symptoms ? `Sintomas: ${e.symptoms}` : ""}</p>}
          <div className="mt-2 space-y-1 border-l-2 border-brand-200 pl-2">
            {e.comments.map((c) => <div key={c.id} className="text-sm" data-testid="diary-comment"><span className="text-xs font-semibold text-brand-800">Nutricionista:</span> {c.text}</div>)}
          </div>
          {canComment && <CommentBox onSend={async (t) => { await api(`/diary/${e.id}/comments`, { body: { text: t } }); load(); }} />}
        </div>
      ))}
      {!entries.length && <p className="text-sm text-slate-500">Nenhum registro no diário.</p>}
    </div>
  );
}

function CommentBox({ onSend }: { onSend: (t: string) => Promise<void> }) {
  const [t, setT] = useState("");
  return (
    <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (t.trim()) { await onSend(t); setT(""); } }}>
      <input className="input" placeholder="Responder ao registro" aria-label="Responder ao registro" value={t} onChange={(e) => setT(e.target.value)} /><button className="btn">Responder</button>
    </form>
  );
}
