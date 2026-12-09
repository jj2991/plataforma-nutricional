"use client";
export class ApiError extends Error {
  constructor(message: string, public status: number, public data?: unknown, public issues?: unknown) { super(message); }
}
/**
 * Leituras (GET) ficam guardadas por alguns segundos: voltar a uma aba ou tela já visitada abre na hora.
 * Qualquer gravação (POST/PUT/DELETE/upload) limpa tudo, então nunca se vê dado velho depois de salvar.
 */
const TTL_MS = 20_000;
const cache = new Map<string, { at: number; p: Promise<unknown> }>();
export function clearApiCache() { cache.clear(); }

async function request<T>(path: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? `Erro ${res.status}`, res.status, json.data, json.issues);
  return json as T;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const method = opts.method ?? (opts.body ? "POST" : "GET");
  if (method !== "GET") {
    cache.clear();
    try { return await request<T>(path, method, opts.body); } finally { cache.clear(); }
  }
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return structuredClone(await hit.p) as T;
  const p = request<T>(path, "GET", undefined);
  cache.set(path, { at: Date.now(), p });
  p.catch(() => { if (cache.get(path)?.p === p) cache.delete(path); });
  return structuredClone(await p) as T;
}

/** Busca em segundo plano o que a próxima tela vai pedir (só quando o navegador está ocioso). */
export function prefetch(paths: string[]) {
  const run = () => { for (const p of paths) api(p).catch(() => {}); };
  if (typeof window === "undefined") return;
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run); else setTimeout(run, 300);
}

export async function upload(file: File, patientId?: string, shared = false): Promise<{ id: string }> {
  const fd = new FormData();
  fd.append("file", file);
  if (patientId) fd.append("patientId", patientId);
  if (shared) fd.append("shared", "1");
  cache.clear();
  const res = await fetch("/api/v1/files", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new ApiError(json.error, res.status);
  return json;
}
