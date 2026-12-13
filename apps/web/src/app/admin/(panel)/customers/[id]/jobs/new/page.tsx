"use client";
import { use } from "react";
import { CustomerJobEditor } from "@/components/admin/CustomerJobEditor";

export default function NewCustomerJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CustomerJobEditor customerId={id} />;
}
