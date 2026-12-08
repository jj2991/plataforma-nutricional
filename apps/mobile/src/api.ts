/** Cliente da mesma API JSON usada pelo painel web (/api/v1). Token guardado no SecureStore. */
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

export const API_URL: string = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "http://localhost:3000";
const KEY = "porcao_token";
let token: string | null = null;

export async function loadToken() { token = await SecureStore.getItemAsync(KEY); return token; }
export async function setToken(t: string | null) { token = t; if (t) await SecureStore.setItemAsync(KEY, t); else await SecureStore.deleteItemAsync(KEY); }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: { ...(opts.body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Erro ${res.status}`);
  return json as T;
}

export async function uploadPhoto(uri: string, patientId: string): Promise<{ id: string }> {
  const fd = new FormData();
  fd.append("file", { uri, name: "refeicao.jpg", type: "image/jpeg" } as unknown as Blob);
  fd.append("patientId", patientId);
  fd.append("shared", "1");
  const res = await fetch(`${API_URL}/api/v1/files`, { method: "POST", body: fd, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json;
}

/** URL assinada temporária para exibir foto privada. */
export async function fileUrl(fileId: string) {
  const { url } = await api<{ url: string }>(`/files/${fileId}/url`);
  return `${API_URL}${url}`;
}
