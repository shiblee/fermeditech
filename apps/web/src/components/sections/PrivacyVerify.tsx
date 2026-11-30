"use client";
import { useEffect, useRef, useState } from "react";

export function PrivacyVerify({ labels }: { labels: { verifying: string; verified: string; invalid: string } }) {
  const [msg, setMsg] = useState(labels.verifying);
  const [ok, setOk] = useState<boolean | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const token = new URLSearchParams(location.search).get("token");
    if (!token) { setOk(false); setMsg(labels.invalid); return; }
    fetch("/api/public/privacy-requests/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => { if (!r.ok) throw new Error(); const d = await r.json(); setOk(true); setMsg(labels.verified.replace("{ref}", d.reference)); })
      .catch(() => { setOk(false); setMsg(labels.invalid); });
  }, [labels]);
  return <div className={`form-card${ok ? " form-success" : ""}`} role="status"><p style={{ margin: 0 }}>{msg}</p></div>;
}
