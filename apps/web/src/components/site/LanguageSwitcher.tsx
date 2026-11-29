"use client";
// Keeps the visitor on the corresponding page and preserves the query string (spec §19.5).
import { useSearchParams } from "next/navigation";
import type { Alternate } from "@/lib/types";

export function LanguageSwitcher({
  current,
  languages,
  alternates,
  label,
}: {
  current: string;
  languages: { code: string; name: string }[];
  alternates: Alternate[];
  label: string;
}) {
  const params = useSearchParams();
  const qs = params.toString();
  return (
    <nav aria-label={label}>
      <div className="lang-switch">
        {languages.map((l) => {
          const alt = alternates.find((a) => a.locale === l.code);
          const href = `${alt?.path ?? `/${l.code}`}${alt && qs ? `?${qs}` : ""}`;
          const isCurrent = l.code === current;
          return (
            <a key={l.code} href={href} hrefLang={l.code} lang={l.code} aria-current={isCurrent ? "true" : undefined} title={l.name}>
              <span aria-hidden="true">{l.code.toUpperCase()}</span>
              <span className="visually-hidden">{l.name}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
