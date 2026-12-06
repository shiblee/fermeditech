// Manufacturer sign-in pages: /en/manufacturer/login, forgot-password, new-password (D54).
import { authMetadata, ManufacturerAuthPage, type AuthPageProps } from "@/components/manufacturer-auth/AuthPage";

export const generateMetadata = (props: AuthPageProps) => authMetadata("manufacturer", props);

export default function Page(props: AuthPageProps) {
  return <ManufacturerAuthPage base="manufacturer" {...props} />;
}
