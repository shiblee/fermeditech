/**
 * The CSRF header for state-changing requests. When an admin is signed in
 * in the same browser, the API refuses a POST without it, even on public forms.
 */
export function csrfHeaders(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const m = document.cookie.match(/(?:^|;\s*)ft_csrf=([^;]+)/);
  return m ? { "x-csrf-token": decodeURIComponent(m[1]!) } : {};
}

// Posts a public form. A network error or a server error (5xx, e.g. while the server restarts) is retried
// once after a short pause, so a brief hiccup does not cost the visitor their message. Safe to retry: the
// server only stores a submission when it answers with success.
export async function postForm(url: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const send = () => fetch(url, { method: "POST", headers: { "content-type": "application/json", ...csrfHeaders(), ...headers }, body: JSON.stringify(body) });
  try {
    const res = await send();
    if (res.status < 500) return res;
  } catch { /* network error: retry below */ }
  await new Promise((r) => setTimeout(r, 1500));
  return send();
}

/** The server's own message for a refused submission (e.g. too many attempts), if it sent one. */
export async function refusalMessage(res: Response): Promise<string | null> {
  if (res.status !== 429) return null;
  try { return ((await res.json()) as { error?: { message?: string } }).error?.message ?? null; } catch { return null; }
}
