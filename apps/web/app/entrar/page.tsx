"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { useInstallApp } from "@/lib/install-app";
import { api } from "@/lib/api-client";
import { BRAND } from "@/lib/brand";

export default function Entrar() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const install = useInstallApp();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await api("/auth/login", { body: { email, password } });
      window.location.href = r.actor.role === "patient" ? "/paciente" : "/";
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <main className="fixed inset-0 flex items-center justify-center overflow-y-auto overflow-x-hidden overscroll-none bg-navy-900 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      {/* Manchas de cor desfocadas atrás do vidro */}
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/50 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 h-[28rem] w-[28rem] rounded-full bg-indigo-500/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute left-1/3 top-1/2 h-64 w-64 rounded-full bg-brand-300/20 blur-3xl" />
      <form onSubmit={submit} className="relative w-full max-w-sm space-y-4 rounded-[32px] border border-white/15 bg-white/10 p-6 text-white shadow-2xl shadow-black/30 backdrop-blur-2xl backdrop-saturate-150 [&_.input]:border-white/20 [&_.input]:bg-white/90 [&_.label]:text-white/70">
        <div className="mb-2 flex flex-col items-center gap-3 pb-2 pt-2">
          <img src={BRAND.logo.green} alt="Logo" className="h-16 w-auto drop-shadow-[0_6px_20px_rgba(70,157,83,0.45)]" />
          <div className="text-center leading-tight">
            <p className="text-[15px] font-semibold text-white/90" data-testid="nome-nutri">{BRAND.name}</p>
            <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-white/60" data-testid="cargo-nutri">Nutricionista</p>
          </div>
        </div>
        <div><label className="label" htmlFor="email">Paciente</label><input id="email" className="input" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div><label className="label" htmlFor="senha">Senha</label><input id="senha" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        <p className="text-center text-xs text-white/70" data-testid="dica-paciente">Paciente: entre com o e-mail do seu cadastro. A senha é o seu CPF (só os números).</p>
        {err && <p className="rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-100" role="alert">{err}</p>}
        <button className="btn-primary w-full py-3 text-[15px]" disabled={busy}>Entrar</button>
        {!install.installed && (
          <button type="button" className="btn-ghost w-full justify-center text-white/80 hover:bg-white/10" onClick={install.run} data-testid="baixar-app">
            <Download size={16} aria-hidden /> Baixar aplicativo
          </button>
        )}
        {install.hint && <p className="whitespace-pre-line rounded-xl bg-white/10 px-3 py-2 text-center text-xs text-white/80" data-testid="baixar-app-dica">{install.hint}</p>}
      </form>
    </main>
  );
}
