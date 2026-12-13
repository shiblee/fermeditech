"use client";
// Customer portal → contact: Fermeditech's customer service and the customer's own branch contacts.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { CustomerShell, type Portal } from "@/components/customer/CustomerShell";
import type { Location } from "../jobs/[id]/page";

interface Contact { fermeditech: { phone: string; emergencyPhone: string; email: string; address: string } }
const tel = (s: string) => `tel:${s.replace(/[^\d+]/g, "")}`;

function ContactPage({ t }: Portal) {
  const [c, setC] = useState<Contact | null>(null);
  const [branches, setBranches] = useState<Location[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([api<Contact>("/customer/contact"), api<{ items: Location[] }>("/customer/locations")])
      .then(([a, b]) => { setC(a); setBranches(b.items); }).catch((e) => setError(errorText(e)));
  }, []);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!c || !branches) return <SkeletonRows rows={6} />;
  const f = c.fermeditech;

  return (
    <>
      <div className="page-header"><div><h1>{t("contactTitle")}</h1></div></div>
      <div className="split">
        <section className="card">
          <p>{t("contactIntro")}</p>
          <dl className="inquiry-facts">
            {f.phone ? <div><dt>{t("customerService")}</dt><dd><a href={tel(f.phone)}>{f.phone}</a></dd></div> : null}
            {f.email ? <div><dt>{t("email")}</dt><dd><a href={`mailto:${f.email}`}>{f.email}</a></dd></div> : null}
            {f.emergencyPhone ? <div><dt>{t("emergency")}</dt><dd><a href={tel(f.emergencyPhone)}>{f.emergencyPhone}</a></dd></div> : null}
            {f.address ? <div><dt>{t("address")}</dt><dd>{f.address}</dd></div> : null}
          </dl>
        </section>
        <aside className="card">
          <h2 style={{ fontSize: "1.0625rem", marginTop: 0 }}>{t("yourBranches")}</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
            {branches.map((l) => (
              <li key={l.id} className="small">
                <strong>{l.name}</strong>
                <div className="muted">{[l.contactName, l.facilityManager && `${t("facilityManager")}: ${l.facilityManager}`].filter(Boolean).join(" · ") || "—"}</div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}

export default function CustomerContact() {
  return <CustomerShell>{(p) => <ContactPage {...p} />}</CustomerShell>;
}
