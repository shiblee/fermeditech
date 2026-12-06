# Fermeditech Platform

Multilingual (NL/EN) medical-technology website, CMS and admin platform for Fermeditech B.V., developed by Mega Infomatix Software Solutions.

| Phase | Status |
|---|---|
| 1. Discovery & architecture | Done ([docs/](docs/README.md)) |
| 2. Website, CMS & multilingual system | Done ([status](docs/10-phase-2-status.md)) |
| 3. Product catalogue, documents & inventory | Done ([status](docs/11-phase-3-status.md)) |
| 4. Customer portal, devices & e-mail | Done ([status](docs/12-phase-4-status.md)); portal and devices removed later (D48) |
| 5. Service, sales, rental, holiday oxygen & training | Done ([status](docs/13-phase-5-status.md)); quotations and rentals removed later (D52) |
| 6. Knowledge centre, SEO, e-mail, analytics, privacy, staged edits, AI drafts | Done ([status](docs/14-phase-6-status.md)); knowledge centre and redirects removed later (D52) |
| 7. Production readiness: retention, S3 + virus scanning, migration, deployment | In progress: built; audits and launch tasks open ([status](docs/15-phase-7-status.md)) |

## Stack

Node.js 24 · Express 5 · Prisma 7 · MySQL 8.4 · Next.js 16 (App Router, server-rendered) · TypeScript · npm workspaces.

```
apps/api         REST API (auth, MFA, RBAC, CMS, menus, media, settings, i18n, audit)
apps/web         Next.js: public website (/nl, /en) and admin panel (/admin)
packages/shared  Permissions, workflows, page-builder schemas, contrast checker, i18n helpers
docs/            Architecture and project documentation
```

## Local development

Requirements: Node.js 24, MySQL 8.4.

```bash
# 1. Database (utf8mb4) and a user for the app
mysql -uroot -e "CREATE DATABASE fermeditech CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
  CREATE USER 'fermeditech'@'localhost' IDENTIFIED BY 'choose-a-password';
  GRANT ALL PRIVILEGES ON fermeditech.* TO 'fermeditech'@'localhost';"

# 2. Install
npm install

# 3. Configure
cp apps/api/.env.example apps/api/.env          # set DATABASE_URL and APP_ENCRYPTION_KEY
cp apps/web/.env.example apps/web/.env.local   # REVALIDATE_SECRET must match apps/api/.env

# 4. Database schema + initial content (+ optional: product photos/manuals from fermeditech.nl)
cd apps/api && npx prisma migrate deploy && npx prisma generate && npm run db:seed && npm run assets:import && cd ../..

# 5. Run (API on :4000, website on :3100)
npm run dev:api
npm run dev:web
```

- Website: http://localhost:3100 (redirects to `/nl`)
- E-mails: without `SMTP_URL` they go to `apps/api/storage/mail-outbox` and the links are printed in the API log. Customers have no accounts: they send requests through the website and get updates by e-mail.
- Admin: http://localhost:3100/admin. The seed writes the first Super Administrator login to `apps/api/.admin-credentials`. At first sign-in you set up two-factor authentication with an authenticator app. Delete that file afterwards.

## Production

Docker images and a one-server stack (Caddy, website, API, MySQL, ClamAV) are in [`deploy/`](deploy/). See [docs/15 §3](docs/15-phase-7-status.md#3-deployment) for installation, updates and backups. CI: [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## Tests

```bash
mysql -uroot -e "CREATE DATABASE fermeditech_test CHARACTER SET utf8mb4"   # once; tests use mysql://root@localhost:3306/fermeditech_test unless TEST_DATABASE_URL is set
npm test                             # shared unit tests + API integration tests
npm run typecheck
```

Integration tests run only against a database whose name ends in `_test`.
