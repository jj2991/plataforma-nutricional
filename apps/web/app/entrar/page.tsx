"use client";
import { useState } from "react";
import { api } from "@/lib/api-client";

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
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div>
          <div className="text-2xl font-bold text-brand-800">Porção</div>
          <p className="text-sm text-slate-500">Atendimento nutricional</p>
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
