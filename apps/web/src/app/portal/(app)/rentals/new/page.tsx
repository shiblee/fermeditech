"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Alert, SelectField, TextField } from "@/components/admin/ui";

function Inner() {
  const t = useT();
  const sp = useSearchParams();
  const today = new Date().toISOString().slice(0, 10);
  const [products, setProducts] = useState<{ id: string; name: string; manufacturer: string }[] | null>(null);
  const [f, setF] = useState({ productId: sp.get("productId") ?? "", startsAt: today, endsAt: today, deliveryMethod: "DELIVERY", street: "", postalCode: "", city: "", phone: "", notes: "" });
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; reference: string } | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    fetch(`/api/public/rentals/products?locale=${t.lang}`).then((r) => r.json()).then((d) => { setProducts(d.items); setF((x) => ({ ...x, productId: x.productId || d.items[0]?.id || "" })); });
    api("/portal/profile").then((p) => set({ phone: p.phone ?? "", street: p.address.street ?? "", postalCode: p.address.postalCode ?? "", city: p.address.city ?? "" }));
  }, [t.lang]);
  useEffect(() => {
    if (!f.productId || f.endsAt < f.startsAt) return setAvailable(null);
    const h = setTimeout(() => fetch(`/api/public/rentals/availability?productId=${f.productId}&from=${f.startsAt}&to=${f.endsAt}`).then((r) => (r.ok ? r.json() : null)).then((d) => setAvailable(d ? d.available : null)), 250);
    return () => clearTimeout(h);
  }, [f.productId, f.startsAt, f.endsAt]);
  if (done) return <div className="card"><Alert tone="success">{t("rnt.submitted", { ref: done.reference })}</Alert><a className="btn btn-primary" href={`/portal/rentals/${done.id}`}>{t("devices.details")}</a></div>;
  if (products && !products.length) return <><h1>{t("rnt.new")}</h1><Alert tone="info">{t("rnt.noProducts")}</Alert></>;
  return (
    <>
      <div className="page-header"><div><p className="small"><a href="/portal/rentals">← {t("rnt.title")}</a></p><h1>{t("rnt.new")}</h1><p>{t("rnt.newIntro")}</p></div></div>
      <form className="card" onSubmit={async (e) => {
        e.preventDefault(); setError("");
        try { setDone(await api("/portal/rentals", { body: f })); }
        catch (err) { setError(err instanceof ApiError && err.code === "FEATURE_DISABLED" ? t("rnt.disabled") : errorText(err)); }
      }}>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <SelectField label={t("rnt.product")} value={f.productId} onChange={(productId) => set({ productId })} options={(products ?? []).map((p) => ({ value: p.id, label: `${p.name} (${p.manufacturer})` }))} />
        <div className="grid grid-2" style={{ gap: "0 20px" }}>
          <div className="field"><label htmlFor="rs">{t("rnt.from")}</label><input id="rs" type="date" min={today} value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value, endsAt: e.target.value > f.endsAt ? e.target.value : f.endsAt })} /></div>
          <div className="field"><label htmlFor="re">{t("rnt.to")}</label><input id="re" type="date" min={f.startsAt} value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></div>
        </div>
        {available !== null ? <Alert tone={available ? "success" : "warning"}>{available ? t("rnt.available") : t("rnt.unavailable")}</Alert> : null}
        <SelectField label={t("svc.where")} value={f.deliveryMethod} onChange={(deliveryMethod) => set({ deliveryMethod })} options={[{ value: "DELIVERY", label: t("rnt.delivery") }, { value: "PICKUP", label: t("rnt.pickup") }]} />
        {f.deliveryMethod === "DELIVERY" ? (
          <div className="grid grid-2" style={{ gap: "0 20px" }}>
            <TextField label={t("org.street")} value={f.street} onChange={(street) => set({ street })} required />
            <TextField label={t("svc.phone")} type="tel" value={f.phone} onChange={(phone) => set({ phone })} />
            <TextField label={t("org.postalCode")} value={f.postalCode} onChange={(postalCode) => set({ postalCode })} required />
            <TextField label={t("org.city")} value={f.city} onChange={(city) => set({ city })} required />
          </div>
        ) : null}
        <TextField label={`${t("rnt.notes")} (${t("common.optional")})`} value={f.notes} onChange={(notes) => set({ notes })} multiline rows={3} max={2000} />
        <button className="btn btn-primary" disabled={!f.productId}>{t("rnt.new")}</button>
      </form>
    </>
  );
}
export default function NewPortalRental() {
  return <Suspense><Inner /></Suspense>;
}
