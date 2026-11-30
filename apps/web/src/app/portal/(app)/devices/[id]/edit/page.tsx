"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { DeviceForm, toPayload, type DeviceValues } from "@/components/portal/DeviceForm";

export default function EditDevice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const router = useRouter();
  const [v, setV] = useState<DeviceValues | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`/portal/devices/${id}`).then((d) => {
      if (!d.canEdit) return router.replace(`/portal/devices/${id}`);
      const day = (x: string | null) => (x ? x.slice(0, 10) : "");
      setNote(d.history.find((h: { toValue: string; note: string | null }) => h.toValue === "CORRECTION_REQUESTED")?.note ?? null);
      setV({
        productId: d.productId, manufacturerName: d.manufacturerName, modelName: d.modelName, serialNumber: d.serialNumber, udi: d.udi ?? "", assetReference: d.assetReference ?? "",
        ownershipType: d.ownershipType, supplier: d.supplier ?? "", purchaseDate: day(d.purchaseDate), installationDate: day(d.installationDate), warrantyUntil: day(d.warrantyUntil),
        organizationId: d.organizationId ?? "", locationId: d.locationId ?? "", departmentId: d.departmentId ?? "", customerNotes: d.customerNotes ?? "",
      });
    }).catch((e) => setError(errorText(e)));
  }, [id, router]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!v) return <SkeletonRows rows={8} />;
  return (
    <>
      <div className="page-header"><div><p className="small"><a href={`/portal/devices/${id}`}>← {t("common.back")}</a></p><h1>{t("devices.editTitle")}</h1></div></div>
      {note ? <Alert tone="warning"><strong>{t("devices.correctionTitle")}:</strong> {note}</Alert> : null}
      <DeviceForm initial={v} submitLabel={t("devices.resubmit")} onSubmit={async (values) => {
        await api(`/portal/devices/${id}`, { method: "PUT", body: toPayload(values) });
        router.replace(`/portal/devices/${id}`);
      }} />
    </>
  );
}
