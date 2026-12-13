"use client";
import { use } from "react";
import { CustomerJobEditor } from "@/components/admin/CustomerJobEditor";

export default function EditCustomerJob({ params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = use(params);
  // /jobs/new can be matched by this route too (both have a parameter): it is the new-job form.
  return <CustomerJobEditor customerId={id} jobId={jobId === "new" ? undefined : jobId} />;
}
