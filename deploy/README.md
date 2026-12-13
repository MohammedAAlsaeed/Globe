# Domains and environments

Two copies of Al-Idrisi Atelier run on the internet, each built from its own branch:

| | develop (the team's copy) | production (customers) |
|---|---|---|
| Branch | `develop` | `master` |
| Web app | `https://idrisi.win` | `https://example.sa` (`www.` redirects to it) |
| API | `https://api.idrisi.win` | `https://api.example.sa` |
| Database | its own | its own |
| Files (R2 bucket) | `idrisi-dev` | `idrisi-prod` |
| Google sign-in | its own OAuth client | its own OAuth client |
| Search engines | closed (`noindex`, robots.txt disallows all) | open |
| Web app on | Cloudflare Worker `idrisi-app-develop` | Cloudflare Worker `idrisi-app` |
| Settings | [`env/*.develop.env.example`](env) | [`env/*.production.env.example`](env) |

**Our domains:** the develop copy is on **`idrisi.win`** (filled in under `env/*.develop.env.example`). The production domain, a `.sa` one, is still to be bought: `example.sa` stands for it in `env/*.production.env.example` (`example.com.sa` works the same). In the rest of this guide, `example.com` means whichever domain you are setting up.

**Each copy on its own domain.** The API and the web app share one domain so the sign-in cookies reach both (the cookie is set on `.example.com`). Never put one copy on a subdomain of the other (e.g. develop on `dev.example.sa`): its session and `XSRF-TOKEN` cookies would collide with the other's for anyone who uses both, causing sudden sign-outs and "page expired" errors. Separate domains also keep search results and email reputation apart.

## 1. The domain

- **Registrar:** Cloudflare Registrar (sold at cost, no renewal mark-up, DNS included). Otherwise any registrar, with the DNS moved to Cloudflare (change the nameservers).
- **Lock it down:** turn on two-factor sign-in for the registrar account, auto-renew, the registrar lock, and WHOIS privacy (Cloudflare does both by default). Use an email address you will always control for the account, not one on the new domain.
- **One canonical address:** the site lives on the bare domain (`example.com`); `www.example.com` redirects to it (Cloudflare → Rules → Redirect Rules, 301).

## 2. Cloudflare settings (both domains)

- SSL/TLS → mode **Full (strict)**; **Always Use HTTPS** on; minimum TLS 1.2.
- Turn on **HSTS** only once everything works over https (the web app sends it itself on production).
- DNS records for the site and the API: as your hosts tell you when you add the custom domain (usually a `CNAME`; the apex uses Cloudflare's CNAME flattening). Proxy (orange cloud) on, unless the host asks for DNS only.
- The API then sees Cloudflare, not the visitor: `TRUSTED_PROXIES=*` in its settings (already in the templates).

| Name | Type | Points to |
|---|---|---|
| `example.com` | Worker custom domain | the web app's Worker (created by Cloudflare when you add the domain to it) |
| `www` | Worker custom domain | the same Worker (redirected by the rule above) |
| `api` | CNAME | API host (production) |
| `assets` *(later)* | R2 custom domain | bucket `idrisi-prod`, for public stamp files |

The develop domain gets the same records pointing at the develop deployments.

## 3. Email on the domain

Two different things:

1. **Mailboxes for people** (`hello@`, `support@`): Google Workspace or Zoho Mail. Their setup screen gives the `MX` records and a TXT record to add in Cloudflare.
2. **Emails the API sends** (verification, password reset): a transactional sender, e.g. Resend, Postmark or Amazon SES. Add the domain there; it gives `SPF` and `DKIM` records to add. The API sends with SMTP (see `MAIL_*` in the templates); the from address is `no-reply@example.com`.

Then add DMARC, starting in report-only mode:

| Name | Type | Value |
|---|---|---|
| `_dmarc` | TXT | `v=DMARC1; p=none; rua=mailto:dmarc@example.com` |

After a few weeks of clean reports, change `p=none` to `p=quarantine`.

**Only one SPF record per domain:** if both the mailbox provider and the sender need SPF, combine them into one `TXT` (`v=spf1 include:_spf.google.com include:… ~all`).

## 4. Google sign-in

In Google Cloud Console → APIs & Services → Credentials, one OAuth client per environment:

- Authorized redirect URIs: `https://api.example.com/auth/google/callback`.
- OAuth consent screen: app name, the support email, the home page, privacy policy and terms links on the domain, and the domain under "Authorized domains".

## 5. Settings and the check

1. Web app: on Cloudflare Workers (see [The web app on Cloudflare Workers](#the-web-app-on-cloudflare-workers) below), with the variables from `env/app.develop.env.example` for develop (branch `develop`) and `env/app.production.env.example` for production (branch `master`).
2. API host: the variables from `env/api.*.env.example`, secrets filled in.
3. On each API server:

   ```sh
   php artisan migrate --force
   php artisan db:seed --class=PlanSeeder --force
   php artisan idrisi:check-deploy
   ```

   `idrisi:check-deploy` checks what must agree for sign-in to work: the site and the API on one domain, the cookie domain covering both, Sanctum and CORS knowing the site, and the Google callback. It also checks https, debug mode, email and storage. It must end with **Ready**; it exits with an error otherwise, so a deploy script can stop there.
4. The first owner: sign up on the site, then `php artisan idrisi:make-admin you@example.com --role=owner`, and set up two-factor sign-in in the admin panel.

### The web app on Cloudflare Workers

The web app (`app/`) runs on Cloudflare Workers, built with OpenNext: on the same account as the domain, its DNS and the R2 buckets. Settings: `app/wrangler.jsonc` (the Worker's name, one per environment) and `app/open-next.config.ts` (pages are built once at deploy time and served from the Worker's static files).

**Connect the repository** (once per environment). Cloudflare → Workers & Pages → Create → Import a repository → `Globe`:

| | develop | production |
|---|---|---|
| Project name | `idrisi-app-develop` | `idrisi-app` |
| Production branch | `develop` | `master` |
| Root directory | `app` | `app` |
| Build command | `npx opennextjs-cloudflare build` | `npx opennextjs-cloudflare build` |
| Deploy command | `npx opennextjs-cloudflare deploy` | `npx opennextjs-cloudflare deploy -- --env production` |

The project name must match the Worker's name in `wrangler.jsonc`. Under **Settings → Build → Variables and secrets**, add the variables from `env/app.*.env.example`. They are needed at build time: the `NEXT_PUBLIC_` values are built into the site, so rebuild after changing them (Deployments → Retry). Then **Settings → Domains & Routes → Add → Custom domain**: `idrisi.win` (and `www.idrisi.win`, redirected by the rule in section 1). Cloudflare creates the DNS record and the certificate itself.

Every push to the branch then builds and publishes the site; a push to another branch builds a preview version with its own address.

**By hand**, from `app/`: `npm run preview` runs the built site locally in the Workers runtime; `npm run deploy` publishes the develop Worker (`npx wrangler login` once first).

**Size:** the Workers free plan takes a server bundle of up to 3 MiB compressed (10 MiB on the paid plan); the build shows it (`gzip:` in the deploy output). The site is about 1.8 MiB today: most of its code runs in the browser and doesn't count.

### The site's Arabic font (thmanyah)

thmanyah's licence (`app/assets/fonts/thmanyah/LICENSE.pdf`) forbids uploading or hosting its font files anywhere, GitHub included, so they are not in the repository (`app/.gitignore`). `app/scripts/brand-fonts.mjs` runs before every install, dev server and build: when the files are missing and `THMANYAH_FONTS_URL` is set, it fetches them and checks each against `app/assets/fonts/thmanyah/checksums.json`. Without them the site still builds: Arabic pages use the open fonts named after thmanyah in `app/app/fonts.css` (IBM Plex Sans Arabic, Amiri). CI builds that way.

**The private copy**, once per Cloudflare account:

1. R2 → Create bucket `idrisi-fonts`. Leave public access off.
2. Upload the five `.woff2` files from the official download (https://thmanyah.com), unchanged, at the bucket's top level.
3. Bucket → Settings → Custom Domains → `fonts.idrisi.win`.
4. Zero Trust → Access → Applications → Add a self-hosted application for `fonts.idrisi.win`, with a policy whose action is **Service Auth**. Then Access → Service credentials → Create a service token (`idrisi-builds`) and allow it in that policy. Without the token the address answers 403 to everyone.

**The build's settings** (the Worker → Settings → Build → Variables and secrets, for each environment that should carry the font):

| Name | Value |
|---|---|
| `THMANYAH_FONTS_URL` | `https://fonts.idrisi.win` |
| `THMANYAH_FONTS_ACCESS_ID` | the service token's Client ID (secret) |
| `THMANYAH_FONTS_ACCESS_SECRET` | the service token's Client Secret (secret) |

When `THMANYAH_FONTS_URL` is set, a file that can't be fetched or doesn't match its checksum stops the build. A deploy meant to carry the font never goes out quietly without it. Another private store works too: any address that serves the files as `<url>/<file name>`, with either the Access headers above or a bearer token in `THMANYAH_FONTS_TOKEN`.

**Locally**, copy the five files into `app/assets/fonts/thmanyah/` (Git ignores them), or set the same variables, then `npm run fonts:brand`.

This keeps the files out of the repository. It does not settle whether serving them to visitors as a web font is allowed: ask thmanyah (ask@thmanyah.com) in writing.

### The API on Laravel Cloud

The API (`api/`) runs on Laravel Cloud (plan Starter), region EU Central (Frankfurt). The develop copy is the application `idrisi-api`, environment `develop` (branch `develop`, pushes deploy it):

- **Compute:** Flex 512 MiB, scales to zero after 5 minutes; the scheduler on (`maps:purge-trashed` daily). No queue worker: nothing is queued yet.
- **Database:** Laravel MySQL 8.4, Dev size (sleeps when idle), attached to the environment: it injects `DB_*`, `SESSION_DRIVER` and `QUEUE_CONNECTION`.
- **Variables:** Settings → General → Custom environment variables: everything in `env/api.develop.env.example` except `DB_*`, with the secrets filled in (`APP_KEY` is generated by Cloud). The R2 keys are the bucket's own token (`idrisi-dev-api`: Object Read & Write on `idrisi-dev` only).
- **Build command:** `composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader` (the API has no front-end assets).
- **Deploy commands:** `php artisan migrate --force`, `php artisan db:seed --class=PlanSeeder --force`, `php artisan idrisi:check-deploy` (a deploy stops there if a setting is wrong).
- **Domain:** Settings → Network → Custom domains → `api.idrisi.win` ("managed by Cloudflare"); in Cloudflare DNS a `CNAME api → to.laravel.cloud`, **DNS only** (grey cloud).

## CI/CD

**CI** (`.github/workflows/ci.yml`, GitHub Actions) runs on every pull request and every push to `develop` and `master`:

| Check | What it runs |
|---|---|
| **Web app** | `npm ci`, lint, typecheck, tests, the Cloudflare Workers build, and the Worker's size (fails above 2,900 KiB gzip, before the free plan's 3 MiB limit) |
| **API (sqlite / mysql / pgsql)** | `composer validate`, the tests on each database (MySQL 8.4 as on Laravel Cloud, PostgreSQL 17), and Pint (code style) once |
| **Dependency audit** | On what ships: `npm audit` (high severity and up) and `composer audit` (any advisory) |

**CD** is done by the hosts, on push: Cloudflare Workers Builds deploys the web app and Laravel Cloud the API, from `develop` (and later `master`). Workers Builds also builds every other branch as a preview version with its own address. CI doesn't deploy: what keeps a broken change from reaching them is **branch protection**.

**Branch protection** (GitHub → the repo → Settings → Branches → Add rule, once for `develop` and once for `master`):

- Require a pull request before merging.
- Require status checks to pass: `Web app`, `API (sqlite)`, `API (mysql)`, `API (pgsql)`, `Dependency audit`; and require branches to be up to date before merging.
- Do not allow bypassing the above settings; block force pushes and deletions.

So every change reaches `develop` and `master` by a pull request that passed CI, and only then do the hosts deploy it. A failed deploy check (`idrisi:check-deploy` on Laravel Cloud) still stops a deploy there.

**Dependabot** (`.github/dependabot.yml`) opens update pull requests into `develop` every Sunday (npm, Composer; GitHub Actions monthly), minor and patch updates grouped, plus security fixes as they are published. They go through the same checks.

**Locally**, before pushing: `npm run lint && npm run typecheck && npm test` in `app/`, and `vendor/bin/pint --test && php artisan test` in `api/`.

## Maintenance and errors

**Maintenance.** From the API's console (Laravel Cloud → the environment → Commands → Open console):

```sh
php artisan down --retry=600   # expected back in about 10 minutes
php artisan up                 # back
```

Every API request then answers `503` with the code `maintenance` (and `retry_after`). The web app shows its maintenance screen on the pages that need the server (sign-in, My maps, the library, settings, admin) and a notice elsewhere. The editor and the print studio keep working on the device. It checks again by itself and comes back when the API does. This needs `APP_MAINTENANCE_DRIVER=cache` (in the templates), so `down` reaches every server running the API; `idrisi:check-deploy` warns otherwise.

**Errors people see** (all in English and Arabic):

| | When | Where |
|---|---|---|
| Not found (404) | An address that matches no page | `app/not-found.tsx` |
| Error page | A page fails while rendering: try again, reload, a reference to quote | `app/error.tsx` (the editor's own: `app/editor/error.tsx`, which says the map is safe on the device) |
| Last-resort page | The site's frame itself fails; its own document and styles | `app/global-error.tsx` |
| Loading | A page streaming in | `app/loading.tsx` |
| Notices | Offline, maintenance, server unreachable, then "connected again" | `features/system/ServiceStatus.tsx` |

**Finding an error.** Laravel Cloud → Monitoring → Logs:

- **Server errors:** the API answers `500` with the code `server_error` and a `reference` (e.g. `7K2M9QX4PA`), which the web app shows. The log entry of that error carries the same `reference`.
- **Errors in visitors' browsers:** those not caught by a page, and pages that failed, are sent to `POST /api/v1/client-errors` and logged as `Web app error: …`. Each entry has the page path (never its query string), the stack and Next's `digest`. They are rate-limited per address, and the same error is sent once per page load.

## Performance and cost

**Saving maps.** A save uploads the whole map. The editor makes it smaller on the way:

- coordinates are sent to six decimals (a hundredth of a pixel on a 20 000 px map) instead of 17 digits;
- the body is gzipped in the browser (`Content-Encoding: gzip`) once the API has said it accepts that: every API response carries `Accept-Encoding: gzip` (RFC 7694), so a web app deployed ahead of its API never sends what the API can't read. If the API refuses a compressed body anyway (`415`, or `400 bad_encoding`), the web app sends it again uncompressed and stops compressing.

A drawn map of about 1.7 MB goes up as about 0.27 MB. The API expands it in `App\Http\Middleware\DecompressRequest`, with a ceiling (`MAP_MAX_DOCUMENT_BYTES` + 1 MiB) so a small upload can't expand into a huge one. Documents are still stored gzipped in R2. Sending only the changes (deltas) is a later step, and only worth doing if saves of very large maps become a problem.

**Thumbnails and uploaded stamps.** They are private files in R2, shown through signed URLs. URLs are signed **once per 12-hour window** (a fixed start time), so the same file has the same URL all window long and the browser keeps it in its cache instead of downloading it on every page. Each URL stays valid for at least 12 hours and at most 24 (`FILE_URL_WINDOW_MINUTES`, `FILE_URL_GRACE_MINUTES`). A stored path never changes content (a new thumbnail or stamp gets a new path), so a cached copy is never stale. Files are stored with `Cache-Control: private, max-age=86400, immutable`, and the URL asks R2 for the same header for files uploaded before that. The official stamps are part of the site (`app/public`) and are served by Cloudflare's CDN.

**Servers that sleep.** On develop, sleeping keeps the cost near zero. On production, people would wait:

| | develop | production |
|---|---|---|
| Compute | Flex 512 MiB, scales to zero after 5 min (the first request after that waits a few seconds) | At least 1 replica always on (no scale to zero); 1 GiB if large maps are slow to save |
| Database | Dev size, sleeps when idle | A size that doesn't sleep, with longer backups |
| HTTP timeout | 60 s (a large first save after waking can take more than 20 s) | 60 s |

**Region and data protection (PDPL).** The API, its database and R2 (`idrisi-dev`, Eastern Europe) are in Europe today; the web app runs on Cloudflare's edge. Saudi Arabia's PDPL doesn't require general personal data to stay in the Kingdom, but sending it abroad needs a permitted purpose and either an adequate destination or safeguards such as SDAIA's standard contractual clauses, with a risk assessment. Before production on the `.sa` domain:

- choose the region with legal advice: Laravel Cloud offers `me-central-1` (UAE) besides Frankfurt; R2 can use a location hint, or a jurisdiction where one fits;
- the API already supports one storage disk per data region (`config/regions.php`), so new accounts can be kept in the chosen region without changing code;
- say where data is kept and processed in the privacy policy.

## 6. After it is live

- Sign up, verify the email (check it isn't in spam), reset the password, sign in with Google: on both copies.
- `https://example.com/robots.txt` allows indexing; `https://example-dev.com/robots.txt` disallows everything.
- In Google Search Console, add the domain (DNS TXT verification) and submit `https://example.com/sitemap.xml`.
