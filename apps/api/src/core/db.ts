import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client.js";
import { env } from "./env.js";

/**
 * MySQL 8 connection (DATABASE_URL = mysql://user:password@host:3306/fermeditech). Sessions run in UTC so that
 * database-side timestamps (CURRENT_TIMESTAMP, raw report queries) match the UTC values Prisma writes. MySQL 8 signs
 * passwords with caching_sha2_password: without TLS the driver must fetch the server's public key for that.
 */
export function mysqlUrl(url: string): string {
  const u = new URL(url);
  const set = (k: string, v: string) => { if (!u.searchParams.has(k)) u.searchParams.set(k, v); };
  set("timezone", "Z");
  set("allowPublicKeyRetrieval", "true");
  return u.toString();
}

export const prisma = new PrismaClient({ adapter: new PrismaMariaDb(mysqlUrl(env.DATABASE_URL)) });

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
