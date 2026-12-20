/** Requête HTTP avec délai maximal (la 4G est souvent faible au pied des pistes). */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<unknown> {
  const res = await fetchWithTimeout(url, { ...init, headers: { Accept: 'application/json', ...(init.headers ?? {}) } }, timeoutMs);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
