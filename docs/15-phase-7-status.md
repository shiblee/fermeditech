# 15 — Phase 7 status: production readiness

Status date: 2026-12-04.

Phase 7 makes the platform ready to run in production. Phase 7 is **not yet signed off**: the audits and launch tasks in §5 are still open.

## 1. What is built

| Step | Delivered |
|---|---|
| 7a Data retention §32 | Retention policies per data type, each with a legal basis, a minimum period and an action (delete or anonymise). A daily job applies them; the admin page shows the policies, a dry run and the last results. `npm run retention` runs the job by hand. |
| 7b Storage and upload safety | Storage works through one interface with two drivers. The local driver keeps files on the server's disk. The S3 driver works with any S3-compatible service: public files are served from a CDN, and private files are streamed by the API after a signed-link check. Every upload is scanned by ClamAV. When ClamAV is configured but cannot be reached, uploads are refused, and infected files are rejected. Images get WebP and AVIF variants. `npm run media -- sync-to-s3` moves existing files to S3. |
| 7c Migration §38 | `npm run migrate:site` reads the old WordPress sitemap and maps every old address to its new one: pages from the audit table, uploads to imported media, plus archive and legacy pages. It checks each target against the new sitemap and lists pages that are not published yet. It is a dry run by default; `--apply` saves the 301 redirects and `--csv` writes the plan to a file. |
| 7d Deployment and CI | Docker images for the API and the website, and a one-server stack in `deploy/compose.yml` (see §3). Also nightly backup and restore-test scripts, and a GitHub Actions pipeline: tests, browser tests, Semgrep, dependency audit and image builds. |
| 7e Test, accessibility and performance audit | **Permission matrix:** generated from the router and the shared permission definition, it checks all 210 admin endpoints for every role. **Browser tests:** a Playwright suite (`apps/web/e2e`) covers every sitemap page in NL/EN, 37 admin screens and 12 portal screens on desktop and mobile. It checks axe WCAG 2.2 AA, HTTP status, one `<h1>`, canonical links, console errors and the skip link, and crawls every link. **Semgrep** static analysis and **Lighthouse** measurements. The problems these found are fixed (see below). Accessibility statement draft: [docs/16](16-accessibility-statement-draft.md). |

### Fixes made while preparing deployment

- **CDN images blocked.** With S3 storage, the website's Content Security Policy would have blocked every CDN image. The website now reads `MEDIA_ORIGIN` and adds it to the image sources.
- **Wrong sitemap address in `robots.txt`.** The file was rendered once at build time, so it pointed at the build machine's address. It is now rendered per request from `SITE_URL`.
- **API unreachable in a container.** The API only listened on 127.0.0.1. It now uses a `HOST` setting (container: 0.0.0.0).
- **Admin password in production.** In production the seed shows the first administrator's one-time password in its output instead of writing a file, because containers have no lasting place for one.
- **Packages needed at run time.** `tsx` and `prisma` are now runtime dependencies: the API image runs TypeScript directly and applies migrations.

### Fixes from the audit (7e)

| Found by | Problem | Fix |
|---|---|---|
| axe | Tech-blue text (maker names) was 4.33:1 on the page background; the green "in stock" badge was 4.46:1 | The text version of the brand's tech blue is now checked against white, the page background and light-blue sections (brand colours set in admin included). The success colour is darker (4.8:1). |
| axe | The logo link's spoken name left out the visible tagline, and said "home" in English on Dutch pages | The name is the visible text plus a hidden, translated "Home" |
| axe | Both homepages had two `<h1>` headings | The hero title is the only `<h1>` |
| axe | Phones: the portal's sign-out button had no name | Labelled |
| axe | Admin: menu-editor labels were not linked to their fields; chart bars used a label they may not carry; two scrolling tables could not be reached by keyboard | Fixed |
| Lighthouse | Phones: the sort menu in the catalogue had no name (its label was hidden with `display:none`) | The label is hidden visually only |
| Lighthouse | Service cards jumped from `<h1>` to `<h3>` when their section had no title | They use `<h2>` in that case |
| Link crawl | The address `…/airsep-intensity-8-l/-10-l` returned 404: `slugify` kept the "/" in "8 L / 10 L" | Generated slugs are flat; products, categories and articles accept flat slugs only |
| Lighthouse | Catalogue on phones: the filter panel collapsed after loading and pushed the results up (CLS 0.38) | It is collapsed from the first frame (a pre-paint script sets a `js` class); without JavaScript the filters stay visible |
| Lighthouse | New visitors: the cookie banner appeared only after JavaScript ran, which made it the largest content element (LCP 3.3 s) | The banner is in the server HTML. For visitors who already chose, the pre-paint script hides it before the first frame. |
| Semgrep | AES-GCM decryption did not fix the tag length | `authTagLength: 16` |

## 2. Verification

| Check | Result |
|---|---|
| API integration tests | 139 passed (20 files), including 19 permission-matrix tests |
| Shared package unit tests | 15 passed |
| Browser tests (Playwright + axe) on the production build | 17 passed (1 desktop-only skip): every sitemap page NL/EN, 37 admin screens, 12 portal screens, sign-in screens, link crawl, language switch, skip link, phone layout |
| Semgrep (TypeScript, React, Express, Next.js, secrets, Dockerfile rules) | 0 findings. One real issue fixed; four false positives marked with the reason (`nosemgrep`). |
| Type check (API, web, shared) | Passed; the web app was also checked without generated build types, as a fresh CI checkout sees it |
| Production build of the website (standalone) | Built and served. `/api/*` reaches the API through the rewrite. `MEDIA_ORIGIN` and `SITE_URL` take effect at run time. |
| API started the way the container starts it (`node --import tsx`, `HOST=0.0.0.0`) | `/health` returns `{"status":"ok"}` |
| Backup script, restore-test script | Shell syntax checked. The row-count query was run against the development database. |
| `npm audit --omit=dev` | 3 high, 0 critical. All three come from one advisory (see §4, S-14). |
| Docker images, compose stack, CI workflow | **Not run here: Docker is not installed on the development machine, and the workflow has not run on GitHub yet.** CI builds both images on every push. Start the stack on staging before go-live. |

### Performance (Lighthouse, mobile emulation, local production build)

Targets: LCP ≤ 2.5 s, CLS ≤ 0.1 (docs/08).

| Page | Perf. | Access. | Best pr. | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| `/nl` | 100 | 100 | 100 | 100 | 1.06 s | 0 | 11 ms |
| `/en` | 100 | 100 | 100 | 100 | 0.83 s | 0 | 9 ms |
| `/nl/producten` | 98 | 100 | 100 | 100 | 2.28 s | 0 | 3 ms |
| `/en/products` | 98 | 100 | 100 | 100 | 2.28 s | 0 | 3 ms |
| `/nl/producten/gce-zen-o` | 100 | 100 | 100 | 92 | 1.06 s | 0 | 5 ms |
| `/nl/diensten` | 100 | 100 | 100 | 92 | 0.78 s | 0 | 5 ms |
| `/nl/kennisbank` | 100 | 100 | 100 | 100 | 0.64 s | 0.004 | 15 ms |

Before the fixes, `/nl/producten` had CLS 0.38, and `/nl/diensten` and `/nl/kennisbank` had LCP 3.3 s. SEO 92 means the meta description is missing: those records have no SEO description, summary or short description yet (content task). These results come from the local machine. Repeat them on staging, where the network and the server are real.

### Migration dry run (`npm run migrate:site`, against the live fermeditech.nl)

The plan has 26 old addresses: 17 pages, 7 legacy test pages and 2 archives. Six cannot be redirected yet because their new pages are not published: `/privacy-policy`, `/advies-op-maat`, `/ondersteuning`, `/fit-to-fly`, `/mdr-regelgeving` and `/sport-en-welzijn`. Publish these (legal and medical review) and run the plan again on production with `--apply`.

## 3. Deployment

Target: one Linux server (2 vCPU, 4 GB RAM minimum; ClamAV alone needs about 1.5 GB) with Docker. Choose a host in the EU, because the platform handles health-related data.

```
Internet ──443──▶ caddy (HTTPS, Let's Encrypt) ──▶ web :3100 ──/api, /media──▶ api :4000 ──▶ db (MySQL 8.4)
                                                                               └──▶ clamav :3310
migrate: one-off container, applies database migrations before the API starts
```

### First installation

```bash
git clone <repo> /opt/fermeditech && cd /opt/fermeditech
cp deploy/.env.example deploy/.env        # fill in every value; secrets: openssl rand -hex 32
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build
docker compose -f deploy/compose.yml --env-file deploy/.env run --rm api node --import tsx prisma/seed/index.ts
```

The seed prints the first Super Administrator's one-time password. Sign in at `https://<domain>/admin`, set up two-factor authentication, and change the password. Then switch on Coming Soon mode (Admin → Settings) until content and redirects are ready.

ClamAV downloads its virus definitions at first start, which takes a few minutes. Until it is ready, uploads are refused.

### On a server that already runs Apache

When ports 80/443 already belong to Apache (other sites on the same server), leave Caddy out and let Apache forward the domain:

```bash
docker compose -f deploy/compose.yml -f deploy/compose.apache.yml --env-file deploy/.env up -d --build
sudo cp deploy/apache/fermeditech.conf /etc/apache2/sites-available/ && sudo a2enmod proxy proxy_http headers ssl
sudo a2ensite fermeditech && sudo systemctl reload apache2
sudo certbot --apache -d fermeditech.com -d www.fermeditech.com --redirect
```

Use the same two `-f` files for updates and in `backup.sh` runs (set `COMPOSE_FILE=compose.yml:compose.apache.yml` in `deploy/.env`).

### Updates

```bash
git pull
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build   # migrate runs before the new API starts
```

### Backups

- `deploy/backup.sh /var/backups/fermeditech` saves a database dump and an archive of uploaded files, and keeps 14 days. Run it nightly from cron. **Copy the folder off the server.**
- `deploy/restore-test.sh <dump>` restores a dump into a throwaway MySQL container and compares the row count of every table with the live database. Run it before go-live and then monthly (docs/08).
- Back up `deploy/.env` separately. It holds `APP_ENCRYPTION_KEY`: without that key, MFA secrets and stored SMTP passwords cannot be read.
- With `STORAGE_DRIVER=s3`, turn on versioning on both buckets; `backup.sh` then covers only the database.

### Settings that differ from development

| Setting | Where | Note |
|---|---|---|
| `HOST=0.0.0.0` | API | Set in the image |
| `CLAMAV_HOST` | API | Required in production. Without it, uploads are not scanned and the API logs a warning. |
| `SMTP_URL` | API | Required. Without it, e-mails go to a folder instead of being sent. |
| `API_INTERNAL_URL` | Website, **build time** | Next.js writes the `/api` and `/media` rewrites into the build. The image uses `http://api:4000`. |
| `SITE_URL`, `REVALIDATE_SECRET`, `MEDIA_ORIGIN` | Website, run time | `MEDIA_ORIGIN` = `S3_PUBLIC_URL` when S3 storage is used |

## 4. Security checklist

Target: OWASP ASVS level 2 (docs/07, §31). ✅ = in place and tested; ⏳ = still to do.

| # | Control | Status |
|---|---|---|
| S-1 | Passwords hashed with Argon2; account lock after repeated failures | ✅ |
| S-2 | Two-factor authentication required for staff roles | ✅ |
| S-3 | Sessions in httpOnly, SameSite=Lax cookies, `Secure` in production; staff idle timeout of 30 minutes and a maximum session of 12 hours | ✅ |
| S-4 | CSRF token plus origin check on every request that changes data | ✅ |
| S-5 | Permission checked on every admin endpoint; customers cannot see other organisations' records (404) | ✅ (tests) |
| S-6 | Rate limits on login, registration and every public form | ✅ |
| S-7 | Content Security Policy with nonces and `strict-dynamic`; `frame-ancestors 'none'`; HSTS (API and Caddy) | ✅ |
| S-8 | Rich text cleaned on the server (scripts, `on*=` attributes and `javascript:` links removed) | ✅ (tests) |
| S-9 | Private files only through expiring signed links; public keys are random | ✅ (tests) |
| S-10 | Every upload scanned by ClamAV; uploads refused when the scanner is unreachable | ✅ (tests) |
| S-11 | Secrets (MFA, SMTP) encrypted with AES-256-GCM; `.env` files not in git | ✅ |
| S-12 | Audit log of privileged actions and of every view of health-related data | ✅ |
| S-13 | Containers run as a non-root user; only Caddy is reachable from outside | ✅ (configuration; to confirm on staging) |
| S-14 | Dependency audit in CI (fails on critical) | ✅ One **accepted** high advisory: GHSA-7589-6fvf-x4pw (ReDoS in `effect`, through `prisma` → `@prisma/config`). It is only reached when the Prisma CLI reads its configuration during migrations, never from visitor input. An npm override does not take effect with the current lockfile. Re-check when Prisma releases an update. |
| S-15 | OWASP ZAP baseline scan against staging | ⏳ Needs staging |
| S-16 | Permission review per role (docs/04 matrix) | ✅ Automated: `test/permission-matrix.test.ts` checks every admin endpoint against every role, customers and anonymous visitors. New endpoints must declare a permission or the test fails. 16 endpoints check inside the handler (per request type or workflow step); they are listed in the test and covered by the workflow tests. |
| S-17 | Semgrep static analysis in CI | ✅ 0 findings |
| S-18 | DPIA for holiday oxygen health data (recommended in docs/09) | ⏳ Client and privacy adviser |

## 5. Still open

Done in this phase, no longer open: the Playwright suite and link crawl, the automated accessibility audit, the performance measurement, Semgrep, the permission review, and the migration dry run.

These items need staging, the client, or a decision.

| Item | What is needed |
|---|---|
| Staging environment | A server and a domain. Run the compose stack there, then the restore test, OWASP ZAP (S-15) and Lighthouse again. |
| Manual accessibility checks | Screen readers (NVDA, VoiceOver), zoom to 400% and form error states: see [docs/16 §4](16-accessibility-statement-draft.md). Then publish the statement. |
| Legal pages (Q2) | The terms of sale and rental, the cookie policy and an updated privacy policy, all reviewed by the client's legal reviewer. |
| Product verification (Q7) | Product Managers check each product against the manufacturer's documentation before publishing it. |
| SEO descriptions | Several pages and products have no meta description (see the performance table). |
| Unpublished pages | 6 pages the old site redirects to (see the migration dry run). |
| DPIA (S-18) | The client and a privacy adviser. |
| Migration run | `npm run migrate:site -- --apply` on production after the pages above are live. Afterwards, Search Console monitoring for 8 weeks. |
| DNS switch-over | Point `fermeditech.nl` and `www.` at the server, then switch off Coming Soon mode. |
| Admin interface in Dutch | Carried over from phase 6: about 1,700 texts in 67 files, with no translation layer yet. |

### Running the browser tests

```bash
npm run e2e:users --workspace @fermeditech/api -- ../web/e2e/.users.json   # test accounts (not in production)
E2E_BASE_URL=http://localhost:3100 npm run e2e --workspace @fermeditech/web
npm run e2e:users --workspace @fermeditech/api -- --remove                 # remove them again
```

Run them against a production build (`next build` + `next start`): development mode is slow and adds overlays.
