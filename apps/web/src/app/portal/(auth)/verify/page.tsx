"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert } from "@/components/admin/ui";
import { AuthFrame } from "@/components/portal/AuthFrame";

function Inner() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [error, setError] = useState("");
  const once = useRef(false);
  useEffect(() => {
    if (!token || once.current) return;
    once.current = true;
    api("/auth/verify-email", { body: { token } })
      .then(() => router.replace("/portal/login?verified=1"))
      .catch((e) => setError(errorText(e)));
  }, [token, router]);
  return (
    <AuthFrame>
      {(t) => (
        <>
          <h1>{t("auth.verifyPendingTitle")}</h1>
          {!token ? <Alert tone="danger">{t("auth.missingToken")}</Alert> : error ? <Alert tone="danger">{error}</Alert> : <p role="status">{t("auth.verifying")}</p>}
          {error || !token ? <a className="btn btn-secondary" href="/portal/login">{t("auth.toLogin")}</a> : null}
        </>
      )}
    </AuthFrame>
  );
}
export default function Verify() {
  return <Suspense><Inner /></Suspense>;
}
