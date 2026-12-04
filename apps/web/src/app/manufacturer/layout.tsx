import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { headers } from "next/headers";
import "@/styles/admin.css";
import "@/styles/portal.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap", weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: { default: "Manufacturer portal · Fermeditech", template: "%s · Manufacturer portal · Fermeditech" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0A2A3F", width: "device-width", initialScale: 1 };

export default async function ManufacturerRootLayout({ children }: { children: React.ReactNode }) {
  await headers(); // dynamic rendering for the per-request CSP nonce
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`}>
      <body className="portal">{children}</body>
    </html>
  );
}
