"use client";
// Password field on the manufacturer sign-in pages: a show/hide button, and for new passwords a live checklist of
// the rules plus a strength bar. The rules come from @fermeditech/shared, the same ones the API enforces.
import { useId, useState } from "react";
import { PASSWORD_RULES, passwordChecks, passwordStrength, type PasswordRule } from "@fermeditech/shared";
import { tr, type AuthKey, type AuthLang } from "@/lib/manufacturer-auth";
import { Icon } from "../Icon";

const RULE_TEXT: Record<PasswordRule, AuthKey> = { length: "pwLength", lower: "pwLower", upper: "pwUpper", number: "pwNumber", symbol: "pwSymbol" };
const STRENGTH_TEXT: AuthKey[] = ["pwStrength0", "pwStrength1", "pwStrength2", "pwStrength3", "pwStrength4"];

export function PasswordInput({ lang, label, value, onChange, autoComplete, error, rules, autoFocus }: {
  lang: AuthLang; label: string; value: string; onChange: (v: string) => void; autoComplete: "current-password" | "new-password";
  error?: string; rules?: boolean; autoFocus?: boolean;
}) {
  const t = (k: AuthKey) => tr(lang, k);
  const id = useId();
  const [shown, setShown] = useState(false);
  const checks = passwordChecks(value);
  const strength = passwordStrength(value);
  const describedBy = [rules ? `${id}-rules ${id}-strength` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}<span className="form-req-star" aria-hidden="true"> *</span></label>
      <div className="password-wrap">
        <input id={id} type={shown ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required
          autoFocus={autoFocus} aria-invalid={error ? true : undefined} aria-describedby={describedBy} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
        <button type="button" className="password-toggle" onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-controls={id}
          title={shown ? t("hidePassword") : t("showPassword")}>
          <Icon name={shown ? "eyeOff" : "eye"} />
          <span className="visually-hidden">{shown ? t("hidePassword") : t("showPassword")}</span>
        </button>
      </div>
      {rules ? (
        <>
          <div className="password-strength" data-level={strength} id={`${id}-strength`}>
            <span className="password-strength-bar" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="password-strength-text" aria-live="polite">{value ? `${t("pwStrength")}: ${t(STRENGTH_TEXT[strength]!)}` : t("pwStrength0")}</span>
          </div>
          <ul className="password-rules" id={`${id}-rules`}>
            {PASSWORD_RULES.map((r) => (
              <li key={r} data-ok={checks[r]}>
                <Icon name={checks[r] ? "check" : "info"} />{t(RULE_TEXT[r])}
                <span className="visually-hidden">{checks[r] ? ` — ${t("pwMet")}` : ` — ${t("pwNotMet")}`}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {error ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{error}</p> : null}
    </div>
  );
}
