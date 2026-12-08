"use client";
export class ApiError extends Error {
  constructor(message: string, public status: number, public data?: unknown, public issues?: unknown) { super(message); }
}
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await fetch(`/api/v1${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? `Erro ${res.status}`, res.status, json.data, json.issues);
  return json as T;
}
export async function upload(file: File, patientId?: string, shared = false): Promise<{ id: string }> {
  const fd = new FormData();
  fd.append("file", file);
  if (patientId) fd.append("patientId", patientId);
  if (shared) fd.append("shared", "1");
  const res = await fetch("/api/v1/files", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok) throw new ApiError(json.error, res.status);
  return json;
}
