import { ManufacturerShell } from "@/components/manufacturer/ManufacturerShell";

export default function ManufacturerAppLayout({ children }: { children: React.ReactNode }) {
  return <ManufacturerShell>{children}</ManufacturerShell>;
}
