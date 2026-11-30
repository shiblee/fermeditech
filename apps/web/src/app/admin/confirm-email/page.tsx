"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Wordmark } from "@/components/site/Brand";
import { Alert } from "@/components/admin/ui";

function Inner() {
  const token = useSearchParams().get("token");
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (!token || once.current) return;
    once.current = true;
    api("/auth/email/confirm", { body: { token } }).then(() => setMsg({ tone: "success", text: "Your e-mail address has been changed. Sign in with the new address." })).catch((e) => setMsg({ tone: "danger", text: errorText(e) }));
  }, [token]);
  return (
    <main className="auth-page" id="main"><div className="auth-card">
      <div className="brand"><Wordmark /></div>
      <h1>New e-mail address</h1>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : <p>{token ? "Confirming…" : "This link is incomplete."}</p>}
      <a className="btn btn-secondary" href="/admin/login">Sign in</a>
    </div></main>
  );
}
export default function AdminConfirmEmail() {
  return <Suspense><Inner /></Suspense>;
}
