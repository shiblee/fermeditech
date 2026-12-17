"use client";
import { use } from "react";
import { CustomerJobEditor } from "@/components/admin/CustomerJobEditor";

export default function NewPersonalJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CustomerJobEditor accountId={id} />;
}
