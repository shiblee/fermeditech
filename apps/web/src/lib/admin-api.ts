"use client";
// Browser-side API client for the admin panel and the manufacturer pages. Same-origin (/api is rewritten to the API),
// sends the CSRF token on state-changing requests and normalises errors.
import { loginPathForBrowser } from "./manufacturer-auth";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)ft_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : "";
}


export async function api<T = any>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const method = init.method ?? (init.body !== undefined || init.form ? "POST" : "GET");
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["x-csrf-token"] = csrfToken();
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    credentials: "same-origin",
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data.error ?? {};
    const err = new ApiError(res.status, e.code ?? "ERROR", e.message ?? `Request failed (${res.status})`, e.details);
    // An expired admin session goes back to the admin sign-in page.
    if (typeof window !== "undefined" && location.pathname.startsWith("/admin") && (err.code === "UNAUTHENTICATED" || err.code === "MFA_REQUIRED" || err.code === "MFA_SETUP_REQUIRED")) {
      if (!location.pathname.startsWith("/admin/login") && !location.pathname.startsWith("/admin/reset-password") && !location.pathname.startsWith("/admin/confirm-email")) location.href = `/admin/login?next=${encodeURIComponent(location.pathname)}`;
    }
    // Customer portal: without a customer session, back to the customer sign-in page on the website.
    if (typeof window !== "undefined" && location.pathname.startsWith("/customer") && (err.code === "UNAUTHENTICATED" || err.code === "FORBIDDEN")) {
      location.href = loginPathForBrowser("customer");
    }
    // Manufacturer area: without a manufacturer session, back to the sign-in page on the website.
    if (typeof window !== "undefined" && location.pathname.startsWith("/manufacturer") && (err.code === "UNAUTHENTICATED" || err.code === "FORBIDDEN")) {
      location.href = loginPathForBrowser();
    }
    throw err;
  }
  return data as T;
}

/** Human-readable message including field-level validation details. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const details = Array.isArray(e.details) ? (e.details as { path: string; message: string }[]) : [];
    return details.length ? `${e.message}: ${details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join("; ")}` : e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}

export interface Me {
  user: { id: string; email: string; type: string; name: string; locale: string; emailVerified: boolean } | null;
  permissions: string[];
  mfa: { required: boolean; enabled: boolean; passed: boolean };
}
