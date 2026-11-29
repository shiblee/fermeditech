# Fermeditech

Multilingual (NL/EN) medical-technology website, customer portal and admin platform for Fermeditech B.V., developed by Mega Infomatix Software Solutions.

**Status: Phase 1 (Discovery & Architecture) complete.** See [docs/](docs/README.md).

## Repository layout

| Path | What |
|---|---|
| `docs/` | Architecture, database, RBAC, i18n, design system, roadmap, open questions |
| `apps/api/` | API (Node.js + Express + Prisma). Phase 1 contains the database schema and migrations. |
| `server/`, `client/` | Initial Express + React "Coming Soon" scaffold. It is replaced by `apps/api` and `apps/web` in Phase 2. |

## Local database (PostgreSQL 17)

```bash
brew install postgresql@17          # runs on port 5434 on this machine (5432/5433 are in use)
createdb -p 5434 fermeditech
cd apps/api
cp .env.example .env                # set DATABASE_URL
npm install
npx prisma migrate deploy
```
