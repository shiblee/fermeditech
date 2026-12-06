// Builds the website's browser scripts into public/build (run on a developer machine; the server needs no Node.js):
//   node tools/build-js.mjs
// islands.js: the React forms (from apps/web/src, the same components as the Next.js website).
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const web = path.resolve(root, "../web/src");
await build({
  entryPoints: [path.join(root, "resources/js/islands.tsx")],
  bundle: true, minify: true, format: "esm", target: "es2020", jsx: "automatic", legalComments: "none",
  outfile: path.join(root, "public/build/islands.js"),
  alias: {
    "@": web,
    "next/navigation": path.join(root, "resources/js/next-navigation.ts"),
    // The forms only need the password rules; the full shared package would pull in zod.
    "@fermeditech/shared": path.resolve(root, "../../packages/shared/src/password.ts"),
  },
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [path.resolve(root, "../../node_modules")],
  logLevel: "info",
});
