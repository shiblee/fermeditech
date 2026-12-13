import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { headers } from "next/headers";
import { DOM_GUARD_SCRIPT } from "@/lib/dom-guard";
import "@/styles/admin.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap", weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: { default: "Klantenportaal · Fermeditech", template: "%s · Klantenportaal · Fermeditech" },
  robots: { index: false, follow: false },
};

/** Customer portal: care organisations follow the repairs of their equipment per branch. */
export default async function CustomerRootLayout({ children }: { children: React.ReactNode }) {
  // Dynamic rendering is required so Next.js can attach the per-request CSP nonce to its scripts.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="nl" className={`${inter.variable} ${jakarta.variable}`}>
      <body>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: DOM_GUARD_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
