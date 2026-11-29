import { createApp } from "./app.js";
import { env } from "./core/env.js";
import { prisma } from "./core/db.js";

const server = createApp().listen(env.PORT, "127.0.0.1", () => {
  console.log(`[api] listening on http://127.0.0.1:${env.PORT}`);
});

server.on("error", (err: NodeJS.ErrnoException) => {
  console.error(err.code === "EADDRINUSE" ? `[api] port ${env.PORT} is already in use; set PORT in .env` : err);
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => void prisma.$disconnect().finally(() => process.exit(0)));
  });
}
