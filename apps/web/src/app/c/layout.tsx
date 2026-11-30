import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { headers } from "next/headers";
import "@/styles/admin.css";
import "@/styles/portal.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap", weight: ["600", "700", "800"] });
export const metadata: Metadata = { title: "Certificaat · Fermeditech", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const viewport: Viewport = { themeColor: "#0A2A3F", width: "device-width", initialScale: 1 };

export default async function CertLayout({ children }: { children: React.ReactNode }) {
  const lang = (await headers()).get("cookie")?.match(/(?:^|;\s*)ft_lang=(nl|en)/)?.[1] ?? "nl";
  return <html lang={lang} className={`${inter.variable} ${jakarta.variable}`}><body className="portal">{children}</body></html>;
}
