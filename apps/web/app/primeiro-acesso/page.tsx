"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api-client";

function Form() {
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setErr("As senhas não conferem");
    try { await api("/auth/first-access", { body: { token, password: pw } }); setDone(true); } catch (e) { setErr((e as Error).message); }
  }
  if (done) return <div className="card max-w-sm p-6">Senha criada. <a className="text-brand-700 underline" href="/entrar">Entrar</a></div>;
  return (
    <form onSubmit={submit} className="card w-full max-w-sm space-y-3 p-6">
      <h1 className="text-lg font-semibold">Crie sua senha</h1>
      <div><label className="label" htmlFor="pw">Nova senha</label><input id="pw" className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required /></div>
      <div><label className="label" htmlFor="pw2">Repita a senha</label><input id="pw2" className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <button className="btn-primary w-full">Salvar senha</button>
    </form>
  );
}
export default function Page() {
  return <main className="flex min-h-screen items-center justify-center p-4"><Suspense><Form /></Suspense></main>;
}
