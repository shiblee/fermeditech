"use client";
// Old address of the personal-account list: accounts are now part of Customers.
import { useEffect } from "react";
import { SkeletonRows } from "@/components/admin/ui";

export default function PersonalAccountsPage() {
  useEffect(() => { location.replace("/admin/customers"); }, []);
  return <SkeletonRows />;
}
