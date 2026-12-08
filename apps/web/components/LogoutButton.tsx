"use client";
import { api } from "@/lib/api-client";
export function LogoutButton() {
  return <button className="whitespace-nowrap rounded-md px-3 py-1.5 text-left text-sm text-navy-100/70 hover:bg-navy-800 hover:text-white" onClick={async () => { await api("/auth/logout", { method: "POST" }); window.location.href = "/entrar"; }}>Sair</button>;
}
