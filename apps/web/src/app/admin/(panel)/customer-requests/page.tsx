"use client";
// Old address of the request list: requests are now part of Customers.
import { useEffect } from "react";
import { SkeletonRows } from "@/components/admin/ui";

export default function CustomerRequestsPage() {
  useEffect(() => { location.replace("/admin/customers?status=PENDING"); }, []);
  return <SkeletonRows />;
}
