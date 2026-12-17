"use client";
// Jobs → one repair job, of a person or of an organisation.
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { CustomerJobEditor } from "@/components/admin/CustomerJobEditor";

export default function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = use(params);
  const [owner, setOwner] = useState<{ accountId?: string; customerId: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ organization: { id: string } | null; owner: { id: string } | null }>(`/admin/customer-jobs/${jobId}`)
      .then((j) => setOwner(j.owner ? { accountId: j.owner.id, customerId: "" } : { customerId: j.organization?.id ?? "" }))
      .catch((e) => setError(errorText(e)));
  }, [jobId]);
  if (error) return <><p><a href="/admin/jobs">← Jobs</a></p><Alert tone="danger">{error}</Alert></>;
  if (!owner) return <SkeletonRows rows={10} />;
  return <CustomerJobEditor jobId={jobId} accountId={owner.accountId} customerId={owner.customerId} />;
}
