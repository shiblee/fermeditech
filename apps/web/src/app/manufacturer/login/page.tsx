// The manufacturer sign-in page lives inside the website (D54): /nl/fabrikant/inloggen or /en/manufacturer/login,
// in the language the visitor last browsed in.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authPath } from "@/lib/manufacturer-auth";

export default async function ManufacturerLoginRedirect() {
  const lang = (await cookies()).get("ft_lang")?.value === "en" ? "en" : "nl";
  redirect(authPath(lang, "login"));
}
