"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";

export function Chat({ patientId, myId }: { patientId: string; myId?: string }) {
  const [msgs, setMsgs] = useState<{ id: string; authorId: string; text: string; createdAt: string }[]>([]);
  const [me, setMe] = useState(myId ?? "");
  const [t, setT] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const load = () => api(`/patients/${patientId}/messages`).then(setMsgs);
  useEffect(() => { load(); if (!me) api("/me").then((a) => setMe(a.id)); const i = setInterval(load, 8000); return () => clearInterval(i); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => end.current?.scrollIntoView({ block: "nearest" }), [msgs]);
  return (
    <div className="card flex h-[60vh] flex-col p-3">
      <div className="flex-1 space-y-1 overflow-y-auto">
        {msgs.map((m) => <div key={m.id} className={`max-w-[80%] rounded-lg px-3 py-1.5 text-sm ${m.authorId === me ? "ml-auto bg-brand-700 text-white" : "bg-slate-100"}`}>{m.text}<div className="text-[10px] opacity-70">{new Date(m.createdAt).toLocaleString("pt-BR")}</div></div>)}
        <div ref={end} />
      </div>
      <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!t.trim()) return; await api(`/patients/${patientId}/messages`, { body: { text: t } }); setT(""); load(); }}>
        <input className="input" placeholder="Mensagem" aria-label="Mensagem" value={t} onChange={(e) => setT(e.target.value)} /><button className="btn-primary">Enviar</button>
      </form>
    </div>
  );
}
