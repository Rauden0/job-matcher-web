# job-matcher-web

Web app for [job-matcher](https://github.com/Rauden0/job-matcher): read a CV, set what kind of
job you want, browse matching open listings and ask the assistant about them.

React 19 · TypeScript · Vite · React Router · plain CSS (CSS Modules + design tokens) · nginx

## Develop

Node 24 (`.nvmrc`; at least 22.22 or 24.15).

```bash
npm ci
npm run dev          # http://localhost:5173, /api proxied to http://localhost:8100
npm run lint         # oxlint, with the jsx-a11y plugin
npm run typecheck    # tsc -b: app, tests, e2e and config
npm test             # unit and component tests (Vitest, Testing Library, MSW)
npm run build
```

Point the proxy at another API with `JOBMATCHER_API=http://127.0.0.1:8000 npm run dev`. The
browser only ever talks to the dev server's origin, so the API's session cookie and its CSRF
check (`Sec-Fetch-Site: same-origin`, JSON bodies) work as behind nginx. Browsers keep the API's
`Secure` `__Host-jm_session` cookie on `http://localhost` and `http://127.0.0.1`; run the API
with `SESSION_COOKIE_SECURE=false` (plain `jm_session`) if yours does not. The captcha's site key
comes from the API (`GET /api/auth/captcha`, set with its `TURNSTILE_SECRET`/`TURNSTILE_SITE_KEY`);
`VITE_TURNSTILE_SITE_KEY` stands in while the API publishes none or cannot be reached.

`src/api/contract.test.ts` checks the zod schemas, the test fixtures and `LIMITS` against the
API's OpenAPI document, kept in `src/api/openapi.json`. `npm run contract:snapshot` writes it
again from the API's code in `../job-matcher` (or `JOB_MATCHER_DIR`), using that repository's
`.venv`; nothing needs to run.

### End-to-end tests

```bash
npx playwright install chromium   # once
npm run test:e2e
```

Playwright builds the app, serves it with `vite preview` on `127.0.0.1:4317` and drives Chromium
through the profile → matches → job → assistant journey, a CV file picked and dropped, sign-in and
sign-out, the keyboard paths, the 404 page and an axe WCAG A/AA scan of each page (also signed in,
and anonymous with the sign-in buttons). Every `/api` request is answered in the browser by route
interception; no API needs to run. `E2E_BASE_URL=http://127.0.0.1:<port> npm run test:e2e` runs
the same suite against a server that is already up, such as the built image (CI does this, so
nginx's CSP and headers meet the real pages). `e2e/turnstile.spec.ts` runs only with
`E2E_TURNSTILE=1`: the mocked API publishes Cloudflare's always-pass test site key
(`1x00000000000000000000AA`), and the real widget then has to load under the image's CSP and hand
over its token.

## Layout

```
src/
  api/          client for /cv, /cv/file, /auth/*, /jobs/search, /jobs/{id} and the streamed /chat; zod schemas
                mirroring the API's models, typed ApiError, the event-stream parser
  app/          routes (data router; matches and assistant in chunks of their own, fetched once the first
                page is up), layout with skip link, error boundaries (per route, and one above the
                providers for what the router cannot catch), 404 page
  components/   ui/ (Button, Chip, PillGroup, TagInput, form styles), ErrorNotice, page styles
  features/
    auth/       sign-in session (AuthProvider), account panel in the sidebar, login error texts
    profile/    profile page, model, versioned localStorage, CV upload (file or text), account CVs
    matches/    matches page, job panel, search and listing rules (matching.ts)
    assistant/  assistant page, useChat (streaming, stop, history), event reducer
    theme/      the colour theme switch and the script that applies a picked theme before the first paint
  hooks/        useAsync (abortable, stale-safe, retry), useDocumentTitle
  styles/       tokens.css (colors, radii, spacing, fonts) and base.css (reset, focus ring)
  test/         MSW server and handlers, fixtures, SSE helpers, renderApp
e2e/            Playwright specs and the in-browser API mock
```

Styling is plain CSS: every component has a `*.module.css` next to it and reads the shared
variables from `styles/tokens.css`. No CSS framework. Conventions are in
[CODING_GUIDELINES.md](CODING_GUIDELINES.md).

## How it talks to the API

- Same origin only: `/api` is proxied, every request goes with `credentials: 'same-origin'`, so
  the API's anonymous session cookie comes along. That cookie owns the uploaded CV; the `cv_id`
  kept in `localStorage` is useless without it (another session gets 404), so it is not a secret.
- Every response is validated against a zod schema; a mismatch is an error the page shows, not a
  crash deeper down. Errors are `ApiError`s with the API's `code` and a readable message: 401,
  403 (`csrf_rejected`, `captcha_failed`), 413, 422 details, 429 and 503 `server_busy` with
  `Retry-After` (seconds or a date), an unreachable API behind nginx. 5xx details never reach
  the page.
- CVs: the API deletes them a fixed time after upload (its `CV_RETENTION_DAYS`) and says when
  in `expires_at`; the profile shows that date (an API without it gets "deleted after a while"),
  and offers "Delete CV" (`DELETE /cv/{id}`). A new upload deletes the CV it replaces, also when the page
  was left while it was being read (the upload is not aborted, so its id is not lost). When the assistant gets a 404 for the CV (expired, or another
  browser's), the app forgets the id and asks for the CV again.
- The CV goes up as the file itself: `POST /cv/file`, multipart field `file`, PDF, DOCX, .txt or
  .md up to 5 MiB (checked in the browser by extension and size; the API decides by the bytes).
  It can be dropped on the card or picked; pasting the text (`POST /cv`) is the fallback, and it
  opens by itself when the API finds no text in the file (`422 cv_unreadable`, e.g. a scan).
  413 and 415 get their own messages.
- With a Turnstile site key configured, the profile page shows Cloudflare's check once a CV file
  is picked or the paste box opens (no visit sends Cloudflare anything before that) and sends its
  single-use token as `X-Turnstile-Token` with `POST /cv` and `POST /cv/file`.
- Sign-in (Google, GitHub) is run by the API: the sidebar lists `GET /auth/providers` (nothing
  when empty) as links to `/api/auth/login/<id>?next=<current path>`, a plain navigation; the API
  redirects to the provider and back, sets its session cookie and returns to `next`, or to
  `/?login_error=<code>`, which the sidebar explains. `GET /auth/me` says who is signed in;
  "Sign out" is `POST /auth/logout`, "Delete account" (after a confirmation) `DELETE /auth/me`.
  Deleting the account also clears the profile stored in this browser; signing out does so too
  unless the user unticks "Při odhlášení smazat profil z tohoto prohlížeče" (ticked by default).
  Signed in, the profile takes its CV from `GET /cv` (the account's CVs, on any device) and keeps
  the stored `cvId` only when the account has it; anonymous, the stored `cvId` is all there is.
  A sign-out on any device ends every session of the account, so `/auth/me` and `GET /cv` are read
  again whenever the tab comes back into view (at most every 10 s), a sign-out reaches the other
  tabs at once (`BroadcastChannel`), and a 404 for the CV while signed in re-reads both before the
  CV counts as gone. An API without sign-in, or one that is down, leaves the app anonymous. Profile pictures are
  shown only from Google's and GitHub's image hosts (the CSP allows just those).
  The providers' callback URLs go through this site's nginx: register
  `https://<host>/api/auth/callback/google` and `https://<host>/api/auth/callback/github`. The API
  builds them from its own `PUBLIC_BASE_URL`, so that must be this site's address; nginx sends it
  no prefix header.
- Loads are aborted when their input changes or the page closes, and a late response never
  replaces a newer one. Failed loads can be retried.
- The assistant's answer is a server-sent event stream over `POST /chat`. The parser copes with
  any chunking, CRLF and comments; unknown or malformed events are skipped; a stream that ends
  without an answer is reported. Answers can be stopped (the stream is cancelled, freeing the
  API's per-client stream slot), and the history sent back stays within the API's 40 turns and
  24 000 characters (the oldest question-and-answer pairs are dropped first). Every question
  also carries the profile's skills, must-haves and deal-breakers as they are when it is sent
  (`profile`, trimmed, without repeats and within the API's 60, 20 and 20 items of 60
  characters), which the agent reads as data next to the CV.
  Tool steps are shown in plain words while the answer is worked out and folded into a summary
  afterwards; links the agent could not verify are marked in the text and never clickable, and
  answers replayed from the API's cache (`cached: true`) are marked. A bare link to a job the
  API names in the answer's `cited_jobs` reads as the job's title and company, cut to one line
  with the whole name as its tooltip; any other bare link reads as its site ("jobs.cz ·
  nabídka"). The conversation lives above the router, so looking at a job and coming back
  keeps the thread, and an answer still streaming keeps going; "Nová konverzace" starts over.
  A new question scrolls into view; an answer that comes while the user reads farther up leaves
  the page where it is and offers "↓ Nová odpověď" instead (how near the bottom still counts as
  reading the latest: `config.answerScrollThresholdPx`, `VITE_ANSWER_SCROLL_THRESHOLD_PX`).
  Scrolling is instant for users who prefer reduced motion.
- Listings render as text. Answers render through a small Markdown parser (paragraphs, lists
  with one nested level, fenced code, bold, italics, code, links) into React elements, so HTML in them stays text; links are used
  only when they are absolute http(s) URLs.
- The UI is Czech (`src/i18n/cs.ts`); error messages come from the API's error codes, never
  from its English `detail`. Light and dark follow the system (`prefers-color-scheme`) unless
  the account picks one ("Vzhled": Systém / Světlý / Tmavý, in the sidebar and in the phone's
  account sheet, which is there even with sign-in off). A picked theme is `data-theme` on
  `<html>`, which the dark-mode rules key off as well as the media query; a classic script at
  the top of `<head>` (`features/theme/applyStoredTheme.ts`, built into `assets/` with a hashed
  name, since the CSP allows no inline script) sets it from storage before the stylesheet loads
  and the app starts, so the page never shows the other colours first. Below
  720 px the app has a top bar with the account and a bottom tab bar; a job opens on its own
  screen (`/matches/:id`), which is also a link to share; the profile's sections after the CV
  fold (an accordion: one with nothing filled in starts open, a filled one closed, and what the
  user opens or closes stays so for the tab's session, in `sessionStorage`).

## The stored profile

The profile is kept in `localStorage` under `jobmatcher.profile` as `{ version, profile }`.
Older shapes are upgraded on load (v1 → v2 renamed `mustUse` to `mustHave`), each field falls
back to its default on its own when invalid, and edits in another tab are picked up (and not
written back). A tab of an older release never writes over a profile saved by a newer version
(it reads what fits and keeps its own edits until it closes); at the same version it keeps the
fields it does not know, so a field added without a version bump survives it.

The colour theme is kept under `jobmatcher.theme` as `{ version, theme }` (`system`, `light` or
`dark`); anything else, or a newer version, follows the system.

## Which preferences do what

The app is for any job (care, cleaning, driving, trades, office, software…), so the profile
speaks of skills and qualifications rather than a tech stack.

| Preference | Used by |
|---|---|
| CV skills and qualifications, must-haves | search query (ranking) |
| the uploaded CV (`cv_id`) | sent with the search; the API adds each hit's fit (missing required skills, years short) for the cards; a 404 forgets the CV and searches without it |
| "Only show listings that name one of them" | sends must-haves as the API's `tech` hard filter; it matches only the tools and technologies picked out of each listing, so it is off by default. The API takes at most 10 values of 50 characters each, so the input stops there (and a city at 100) |
| first city (or "Based in" when none is picked), work mode, level | search filters (levels map to the API's junior / medior / senior / staff; all four, like none, send no level filter, since any level also drops internship and graduate titles) |
| years of experience | search filter: leaves out listings that ask for more years (rounded up, at most 30); listings stating none pass. A CV fills it only when it states years (the API says `null` when it finds no dates; CVs it stored before that read 0, also taken as unknown), and an empty field filters nothing |
| deal-breakers ("Never") | sent as the API's `exclude`: it leaves out every listing whose title, company or text has one of them as whole words, ignoring case and accents. The API takes at most 20 terms of 50 characters each, so the input stops there. The job panel still marks any mention it finds in the listing |
| hours, shift / night / weekend work, driving licence | not a filter: the job panel scans the listing text for them and marks what clashes |
| salary floor | flags listed salaries below it on the job detail |

## Deploy

Same pipeline as the services: `check` (lint, typecheck, unit tests, build), `e2e` (Playwright)
and `image-check` → `image` (ghcr.io, on pushes) → a deploy chosen by the branch and, for
`main`, the repository variable `PRODUCTION_TARGET`:

| Branch | `PRODUCTION_TARGET` | Job | GitHub environment | Where |
|---|---|---|---|---|
| `release/*` | any | `deploy-local` | `staging` | the machine with the self-hosted runner labelled `jobs-local`, in `<LOCAL_DEPLOY_ROOT>\job-matcher-web\staging` |
| `main` | unset or empty | none | | nothing is deployed |
| `main` | `local` | `deploy-local` | `production` | the `jobs-local` machine, in `<LOCAL_DEPLOY_ROOT>\job-matcher-web\production` |
| `main` | `vps` | `deploy` | `production` | the VPS over SSH, in `/opt/job-matcher-web/production` |

`PRODUCTION_TARGET` does not exist yet: for now only staging is deployed. Any value other than
`local` or `vps` deploys nothing either; `dev` and pull requests never deploy. The variable
`LOCAL_DEPLOY` is not read any more and can be deleted; `LOCAL_DEPLOY_ROOT` stays. The gate
before production is the merge to `main` plus that variable. Required reviewers on the
`production` environment, which would hold each deploy until someone approves it, are not
available on a private repository without GitHub Enterprise.

A deploy job first checks its settings and stops with the names of what is missing: the
secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` for `deploy`,
the variable `LOCAL_DEPLOY_ROOT` and the `.env` in the deploy directory for `deploy-local`.
Each environment has one deploy at a time (concurrency groups `deploy-production` and
`deploy-staging`): a newer one waits for the running one and never cancels it. The pull and
restart step stops after 15 minutes, the whole job after 20; a push waits in the queue while the
`jobs-local` runner is offline, and GitHub cancels it after 24 hours. "Switching production on"
below says what each target needs.

The image is unprivileged nginx (uid 101, port 8080; base images pinned by digest) serving the
build and proxying the API paths the app uses (`/api/auth/*`, `/api/cv`, `/api/cv/*`,
`/api/chat`, `/api/jobs/*`, and `/api/readyz` for an uptime monitor) to `job-matcher-api:8000`
on the shared `jobs-<env>` network; any other `/api/` path (the API's docs, OpenAPI schema,
ingest and metrics) is a 404. The chat streams with buffering off, `/api/cv/file` takes up to
6 MiB (512 KiB elsewhere) and streams it to the API rather than into `/tmp`, with at most three
uploads open per client and 15 s allowed between two reads of the body, and `/api/auth/*` is
passed through untouched (302s, `Set-Cookie`)
with `Cache-Control: no-store`.
`nginx/` holds the config: CSP (`'self'` plus `challenges.cloudflare.com` for Turnstile and the
Google/GitHub avatar hosts in `img-src`), `frame-ancestors 'none'`, nosniff, `no-referrer`,
HSTS and friends on every app response (`security-headers.conf`, included per location because
nginx does not inherit `add_header`), `index.html` revalidated on every load, hashed assets
cached for good (a missing one is a plain 404), root files for an hour, gzip with `Vary`, an
access log without query strings (they carry CV-derived search text, the CV id and the OAuth
callback's code and state) that ends with nginx's request id, which the API gets as
`X-Request-ID`, logs as its own and answers with (nginx adds it to its own errors too), so an
error in the app shows it as a code to quote. Nothing about a deployment is built into the image:
the Turnstile site key comes from the API (`/api/auth/captcha`, the one `/api/auth/` answer that
keeps the API's `Cache-Control`), so one image serves every environment. The API gets the path
as the browser sent it (from `$request_uri`, still encoded), and the container refuses to start
with an `API_UPSTREAM` or `EDGE_PROXY_IP` that would break the config (`nginx/05-check-env.sh`). In compose it runs read-only (tmpfs for `/tmp` and the
rendered config) with memory and pid limits and its log capped at three 10 MB files. Base image tags and digests are bumped together (`docker buildx imagetools
inspect <image>:<tag>` gives the digest); Dependabot opens weekly pull requests for them, the npm
packages and the pinned actions (`.github/dependabot.yml`).

`deploy/docker-compose.yml` is the staging/production stack: CI copies it to
`<root>/job-matcher-web/<env>/` and runs `deploy/deploy.sh` there (`deploy/deploy.cmd` on the
local runner). That records the image in `docker-compose.override.yml`, which compose reads by
itself, so `docker compose ps`, `logs` or `restart` work in that directory and the file says
which image runs and which ran before. It then pulls and starts with `up -d --wait`; when the
new container does not turn healthy, it puts the previous image back (from that file, or, on
the first deploy that writes it, the running container's) and fails the deploy. The `.env` next to it, made from
[`deploy/.env.example`](deploy/.env.example), sets `DEPLOY_ENV`, `WEB_PROXY_IP`, `WEB_PORT`
(default 8080, bound to 127.0.0.1) and `EDGE_PROXY_IP`.

The client's address crosses two proxies, and the API keys its per-client limits on it (chat
streams and tokens, CV uploads, the invalid-credential lockout):

1. The TLS edge (Caddy, or a Cloudflare tunnel; not in this repository) puts the client it saw
   last in `X-Forwarded-For`. Caddy does by default; with Cloudflare in front of Caddy, Caddy
   must trust Cloudflare's ranges, or it sends Cloudflare's address.
2. nginx takes the client from that header only on connections from `EDGE_PROXY_IP`
   (`set_real_ip_from`, `real_ip_recursive on`, so entries a client wrote further left are
   skipped); any other connection keeps its own address. A proxy on the host reaches `WEB_PORT`
   through Docker from the gateway of `jobs-<env>` (staging `172.31.10.1`, production
   `172.31.20.1`); a proxy container on that network has its own address. The compose file
   refuses to start without it. The image's default, `127.0.0.1`, trusts no proxy.
3. Every `/api` location replaces `X-Forwarded-For` with that one address and sets `X-Real-IP`
   to it, passes `X-Forwarded-Proto` and `X-Forwarded-Host`, and drops a client's
   `X-Client-Id` (`nginx/proxy-headers.conf`).
4. The API (uvicorn `--proxy-headers`) trusts those headers from one address only, this
   container's fixed `WEB_PROXY_IP` on `jobs-<env>` (staging `172.31.10.10`, production
   `172.31.20.10`), the same value as job-matcher's `FORWARDED_ALLOW_IPS`.

`nginx/test/smoke.sh` checks steps 2 and 3 in CI. To check a deployment by hand: on the server,
`curl -H 'X-Forwarded-For: 203.0.113.7' http://127.0.0.1:$WEB_PORT/api/readyz` must show up as
`203.0.113.7` in the web and API logs (the host is the gateway, so `EDGE_PROXY_IP` is right);
the same request from outside through the edge must show the caller's public address there,
never `203.0.113.7`, the gateway or `WEB_PROXY_IP`.

The compose file refuses to start without `WEB_PROXY_IP`. For that address to be free, the
shared network is created with a fixed subnet whose dynamic range leaves out the low addresses
(once per server; skip what job-matcher or job-ingestor already created):

```bash
docker network create --subnet 172.31.10.0/24 --ip-range 172.31.10.128/25 jobs-staging
docker network create --subnet 172.31.20.0/24 --ip-range 172.31.20.128/25 jobs-production
```

A network created earlier without `--subnet` has to be recreated once, with every stack on it
stopped (job-matcher, job-ingestor, job-matcher-web):

```bash
cd <LOCAL_DEPLOY_ROOT>/job-matcher-web/staging && docker compose down   # likewise the other two stacks
docker network rm jobs-staging
docker network create --subnet 172.31.10.0/24 --ip-range 172.31.10.128/25 jobs-staging
# add WEB_PROXY_IP to each .env, then start job-matcher first (it owns RabbitMQ), then the
# ingestor and this stack: docker compose up -d --wait
```

| Env | Default | |
|---|---|---|
| `API_UPSTREAM` | `http://job-matcher-api:8000` | where `/api` goes |
| `WEB_PROXY_IP` | none (compose only) | fixed address on `jobs-<env>`, trusted by the API |
| `EDGE_PROXY_IP` | `127.0.0.1` (none in compose) | address or subnet the TLS edge connects from |

Run the image locally: `docker build -t job-matcher-web . && docker network create jm-local &&
docker run --rm --network jm-local -p 127.0.0.1:8080:8080 -e API_UPSTREAM=http://<api>:8000
job-matcher-web` (the API must be on the same Docker network: nginx resolves it through
Docker's DNS).

### Switching production on

1. Prepare the target, as below.
2. Set the repository variable `PRODUCTION_TARGET` (**Settings → Secrets and variables →
   Actions → Variables**) to `local` or `vps`, the same value as in job-matcher and
   job-ingestor: the web proxies to `job-matcher-api` on the `jobs-production` network, so the
   three production stacks run on the same host.
3. Merge into `main` and push. To stop deploying production, delete the variable.

`local`: on the `jobs-local` machine, create `<LOCAL_DEPLOY_ROOT>\job-matcher-web\production`
with its `.env` (production's `WEB_PROXY_IP`, `WEB_PORT` and `EDGE_PROXY_IP`, see above) and the
`jobs-production` network. Nothing else on GitHub: `LOCAL_DEPLOY_ROOT` is read for both
environments, and GitHub creates the `production` environment on the first deploy.

`vps`: on the VPS, create `/opt/job-matcher-web/production` (owned by the `deploy` user, as in
job-ingestor's `deploy/README.md`) with its `.env` and the `jobs-production` network. Add the
four `DEPLOY_*` secrets to the `production` environment, with the deployment branch rule
`main`, as in job-ingestor's `deploy/README.md`. On GitHub Free a private repository has
neither: put the secrets in the repository secrets instead, which the job reads as well.
