"use client";
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { QuotationView, type CustomerQuotation } from "@/components/quote/QuotationView";

export default function PortalQuotation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const [q, setQ] = useState<CustomerQuotation | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<CustomerQuotation>(`/portal/quotations/${id}`).then(setQ).catch((e) => setError(errorText(e))); }, [id]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!q) return <SkeletonRows rows={8} />;
  return (
    <>
      <p className="small"><a href="/portal/quotations">← {t("quo.title")}</a></p>
      <QuotationView q={q} pdfHref={`/api/portal/quotations/${id}/pdf`} onDecide={async (body) => {
        try { await api(`/portal/quotations/${id}/decision`, { body }); } catch (e) { throw new Error(errorText(e)); }
      }} />
    </>
  );
}
