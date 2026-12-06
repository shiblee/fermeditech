// Manufacturer sign-in pages: /nl/fabrikant/inloggen, wachtwoord-vergeten, nieuw-wachtwoord (D54).
import { authMetadata, ManufacturerAuthPage, type AuthPageProps } from "@/components/manufacturer-auth/AuthPage";

export const generateMetadata = (props: AuthPageProps) => authMetadata("fabrikant", props);

export default function Page(props: AuthPageProps) {
  return <ManufacturerAuthPage base="fabrikant" {...props} />;
}
