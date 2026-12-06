// Maintenance, repair, installation and inspection requests. Breakdowns have their own section (/admin/breakdowns).
import ServiceQueue from "@/components/admin/ServiceQueue";

export default function MaintenanceAndRepair() {
  return <ServiceQueue group="service" />;
}
