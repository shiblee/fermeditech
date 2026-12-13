// The admin panel (/admin) and the manufacturer area (/manufacturer) without Next.js: the same React screens
// (apps/web/src/app/...), chosen by address from the generated route table. Laravel serves one HTML shell for
// every address under /admin and /manufacturer; each screen's code loads when it is opened.
import { createRoot } from "react-dom/client";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { routes } from "./generated/app-routes";

const path = location.pathname.replace(/\/+$/, "") || "/";

function match() {
  for (const r of routes) {
    const names: string[] = [];
    const re = new RegExp(`^${r.pattern.replace(/:(\w+)/g, (_, n: string) => { names.push(n); return "([^/]+)"; })}$`);
    const m = re.exec(path);
    if (m) return { route: r, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1]!)])) };
  }
  return null;
}

/** Next.js passes page params as a promise read with use(); an already-fulfilled thenable never suspends. */
const fulfilled = <T,>(value: T) => Object.assign(Promise.resolve(value), { status: "fulfilled", value });

const found = match();
const root = createRoot(document.getElementById("app")!);
if (!found) {
  root.render(
    <main className="content" style={{ padding: 48 }}>
      <h1>Page not found</h1>
      <p><a href={path.startsWith("/manufacturer") ? "/manufacturer" : path.startsWith("/customer") ? "/customer" : "/admin"}>Back to the start page</a></p>
    </main>,
  );
} else {
  const { route, params } = found;
  const Page = route.page;
  const page = <Page params={fulfilled(params)} />;
  root.render(<Suspense fallback={null}>{route.panel ? <AdminShell>{page}</AdminShell> : page}</Suspense>);
}
