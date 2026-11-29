import type { Metadata } from "next";
import "@/styles/site.css";

export const metadata: Metadata = { title: "404 · Fermeditech", robots: { index: false } };

/** Unmatched routes outside a language (e.g. /xx/...). Bilingual, no data dependencies. */
export default function GlobalNotFound() {
  return (
    <html lang="nl">
      <body>
        <main className="container notice-page" id="main">
          <h1>Pagina niet gevonden</h1>
          <p lang="en">Page not found</p>
          <div className="actions">
            <a className="btn btn-primary" href="/nl">Naar de homepage</a>
            <a className="btn btn-secondary" href="/en" lang="en">Go to the homepage</a>
          </div>
        </main>
      </body>
    </html>
  );
}
