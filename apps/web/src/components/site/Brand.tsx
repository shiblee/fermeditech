import Link from "next/link";
import { Icon } from "../Icon";

export function Brand({ locale, name, tagline, logoUrl }: { locale: string; name: string; tagline?: string; logoUrl?: string }) {
  return (
    <Link href={`/${locale}`} className="brand" aria-label={`${name}, home`}>
      {logoUrl ? (
        <img src={logoUrl} alt="" width={40} height={40} />
      ) : (
        <span className="brand-mark" aria-hidden="true">
          <Icon name="pulse" />
        </span>
      )}
      <span>
        {name}
        {tagline ? <small>{tagline}</small> : null}
      </span>
    </Link>
  );
}
