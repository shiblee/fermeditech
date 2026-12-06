# Fermeditech backend (Laravel 12)

The PHP version of the Fermeditech platform, for hosting on PHP + MySQL/MariaDB (cPanel). It replaces the
Node.js apps (`apps/api`, `apps/web`) step by step; until it is complete, those stay the working version.

- **Database:** the same 55 tables as the Node.js version (`database/schema/fermeditech.sql`, loaded by the
  first migration), so existing data imports unchanged. Target: MariaDB 10.11 (GoDaddy cPanel) or MySQL 8.
- **Compatible with existing data:** sessions (`ft_sid`/`ft_csrf` cookies, hashed ids), Argon2id passwords,
  AES-256-GCM secrets with the same `APP_ENCRYPTION_KEY`, the captcha token format and the API's JSON
  error format `{"error": {"code", "message", "details"}}`.
- **PHP:** 8.2 or newer (dependencies are locked for 8.2). Argon2 support in PHP (or libsodium) is needed.

## Status

| Step | Part | Status |
|---|---|---|
| 1 | Foundation: schema, sessions, CSRF/origin checks, sign-in with captcha and lock-out, two-factor, password change, audit log | done |
| 2 | The complete API: public site data and forms, catalogue, pages, menus, settings, translations, requests (contact, advice, service, breakdowns, holiday), units and assignments, manufacturer area, media, e-mail queue and templates, dashboard, reports, retention, account self-service | done |
| 3 | Public website in Blade (NL/EN): every page renders the same HTML as the Next.js version; forms are the same React components (public/build/islands.js) | done |
| 4 | Admin panel and manufacturer area: the same React screens, without Next.js (public/build/app.js, one HTML shell for /admin/* and /manufacturer/*) | done |
| 5 | Tests and browser check | to do |
| 6 | Going live on cPanel | to do |

## Checking it against the Node.js version

- `apps/api/test/contract.sh` runs the Node.js API's own test suite against this Laravel API (on MariaDB):
  101 tests pass; 4 are Node-only (they change settings or fake the AI inside the Node.js process).
- `php artisan test` runs the PHP tests (sign-in compatibility, media uploads).

## Website (Blade)

- Pages: `resources/views/site` (layout, header/footer, sections, catalogue, manufacturer sign-in pages), controllers in
  `app/Http/Controllers/Site`. Data comes from the same code as the public API (`App\Services\SiteData`).
- Styles: `public/css/site.css` and `tokens.css` (copied from apps/web), fonts self-hosted in `public/fonts`.
- `public/js/site.js`: menu, slides, map, filters, compare, gallery (plain JavaScript).
- `public/build/islands.js`: the contact, service, holiday and manufacturer sign-in forms (React, built from apps/web).

## Admin panel and manufacturer area

The React screens from `apps/web/src/app/{admin,manufacturer}` run without Next.js: `tools/build-js.mjs` turns each
`page.tsx` into a route (`[id]` folders become parameters, `(panel)` screens get the admin shell) and bundles them into
`public/build/app.js` plus one chunk per screen. Laravel serves `resources/views/app-shell.blade.php` for every address
under `/admin` and `/manufacturer`. Styles: `public/css/admin.css` (copied from apps/web).

Rebuild after changing any React component: `node apps/backend/tools/build-js.mjs` (from the repository root). The
build output (`public/build`) is not in Git; build it before uploading.

## Background jobs

`routes/console.php`: the e-mail queue and scheduled page publication every minute, retention hourly. On cPanel
add one cron job: `* * * * * cd ~/fermeditech && php artisan schedule:run >> /dev/null 2>&1`.

## Local development

```bash
# MariaDB 10.11 on port 3307 (separate from any MySQL on 3306)
brew install mariadb@10.11
D=~/.local/mariadb-10.11; mkdir -p $D/data $D/run
/opt/homebrew/opt/mariadb@10.11/bin/mariadb-install-db --no-defaults --datadir=$D/data --auth-root-authentication-method=normal --skip-test-db
/opt/homebrew/opt/mariadb@10.11/bin/mariadbd --no-defaults --datadir=$D/data --port=3307 --bind-address=127.0.0.1 \
  --socket=$D/run/mariadb.sock --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci &
# databases fermeditech and fermeditech_test (utf8mb4_unicode_ci), then:
composer install
cp .env.example .env && php artisan key:generate   # set DB_* (port 3307), WEB_ORIGIN, APP_ENCRYPTION_KEY
php artisan migrate
php artisan serve --port=8000
php artisan test
```
