"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert } from "@/components/admin/ui";
import { AuthFrame } from "@/components/portal/AuthFrame";

function Inner() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"busy" | "done" | "error">("busy");
  const [error, setError] = useState("");
  const once = useRef(false);
  useEffect(() => {
    if (!token || once.current) return;
    once.current = true;
    api("/auth/email/confirm", { body: { token } }).then(() => setState("done")).catch((e) => { setError(errorText(e)); setState("error"); });
  }, [token]);
  return (
    <AuthFrame>
      {(t, lang) => (
        <>
          <h1>{lang === "en" ? "New e-mail address" : "Nieuw e-mailadres"}</h1>
          {!token ? <Alert tone="danger">{t("auth.missingToken")}</Alert> : state === "busy" ? <p role="status">{t("common.loading")}</p> : state === "error" ? <Alert tone="danger">{error}</Alert> : (
            <Alert tone="success">{lang === "en" ? "Your e-mail address has been changed. Sign in with your new address." : "Uw e-mailadres is gewijzigd. Log in met uw nieuwe adres."}</Alert>
          )}
          <a className="btn btn-secondary" href="/portal/login">{t("auth.toLogin")}</a>
        </>
      )}
    </AuthFrame>
  );
}
export default function ConfirmEmail() {
  return <Suspense><Inner /></Suspense>;
}
