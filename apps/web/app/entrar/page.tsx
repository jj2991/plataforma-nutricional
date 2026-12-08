"use client";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { BRAND } from "@/lib/brand";

export default function Entrar() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await api("/auth/login", { body: { email, password } });
      window.location.href = r.actor.role === "patient" ? "/paciente" : "/";
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-navy-900 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div className="-mx-6 -mt-6 mb-2 flex flex-col items-center gap-2 rounded-t-lg bg-navy-900 px-6 pb-5 pt-6">
          <img src={BRAND.logo.green} alt="Logo" className="h-16 w-auto" />
          <p className="text-sm text-navy-100">{BRAND.name}</p>
        </div>
        <div><label className="label" htmlFor="email">E-mail</label><input id="email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div><label className="label" htmlFor="senha">Senha</label><input id="senha" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        {err && <p className="text-sm text-red-700" role="alert">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>Entrar</button>
        <button type="button" className="btn-ghost w-full justify-center" onClick={async () => { await api("/auth/reset-request", { body: { email } }); setResetSent(true); }} disabled={!email}>
          Esqueci minha senha
        </button>
        {resetSent && <p className="text-xs text-slate-500">Se o e-mail estiver cadastrado, enviaremos um link de recuperação.</p>}
      </form>
    </main>
  );
}
