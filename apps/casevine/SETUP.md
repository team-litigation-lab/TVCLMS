# Setting up Virtual Circle CASEVINE

CASEVINE is a standalone Cloudflare Pages project (static files at the repository root, Pages Functions in `functions/`).
Nothing in this repository points at any existing Cloudflare account, database, bucket, Google project or other site:
every identifier below is created by you and filled in where shown. Names are suggestions, prefixed `tvc-casevine-`.

## 1. Cloudflare resources

| What | Suggested name | Where it goes |
|---|---|---|
| Pages project | `tvc-casevine` | `name` in `wrangler.toml` (already set) |
| D1 database | `tvc-casevine-db` | `wrangler.toml` → `[[d1_databases]]` `database_name`, and its id in `database_id` (now `SET-ME`). Binding name stays `DB`. |
| R2 bucket | `tvc-casevine-documents` | `wrangler.toml` → `[[r2_buckets]]` `bucket_name`. Binding name stays `DOCUMENTS`. |
| (optional) Gemini relay | a Worker of your own that exports the `GeminiRelay` Durable Object | uncomment `[[durable_objects.bindings]]` in `wrangler.toml` and set `script_name`. Without it Gemini is called directly. |

```bash
npx wrangler d1 create tvc-casevine-db                 # copy the id into wrangler.toml (database_id)
npx wrangler r2 bucket create tvc-casevine-documents
npx wrangler d1 execute tvc-casevine-db --remote --file=schema.sql
```

**Schema:** `schema.sql` creates the tables the code expects to exist (`users`, `case_repository`, `case_reviews`,
`heartbeats`, `activity_log`, `alerts`, `announcements`, `site_state`, `pings`) and seeds row 1 of `site_state` and
`announcements`. Every other table (calendar, time, drills, intake, live view, Drive, versions, counters, SSO
one-time use) is created by the code on first use.

The **Migrate D1** workflow (`.github/workflows/migrate-d1.yml`) reads the account from the repository variable
`CLOUDFLARE_ACCOUNT_ID` and the token from the secret `CLOUDFLARE_API_TOKEN`; set both in GitHub if you use it.

## 2. Variables (plain text: Settings → Variables and Secrets)

| Variable | Needed | What it does |
|---|---|---|
| `PORTAL_URL` | yes, for sign-in | The Virtual Circle Training Portal (the `tvclms` Worker), e.g. `https://tvclms.<your-subdomain>.workers.dev`. Tickets are checked at `<PORTAL_URL>/api/verify-ticket`; the 🎓 Training Hub button opens `<PORTAL_URL>/programs.html`; trainees are sent to `<PORTAL_URL>/api/launch?tool=cms` to sign in; the AI gateway and graded-call results go to `<PORTAL_URL>/api/ai-gateway` and `/api/call-results`. Blank: no Portal links, and tickets can only be checked with `PORTAL_SSO_SECRET`. |
| `COURSE_DOMAIN` | optional | The course sites, each at `https://<name>.<COURSE_DOMAIN>/` (as the Portal builds them): `foundational-training`, `ea-pa-training`, `case-management-training`, `propertydamageclaimstraining`, `medsumanddemandtraining`, `liennegotiatortraining`, `closingspecialisttraining`. Used for "↩ Back to the course" and to decide which framing course may talk to the CMS (`course-bridge.js`). Blank: off. |
| `PORTAL_REFRESH_SCRIPT` | optional | Path of the Portal's "refresh everyone" script on `PORTAL_URL` (default `/tvc-refresh.js`; `off` loads none). |
| `PORTAL_VERIFY_URL` | optional | Overrides `<PORTAL_URL>/api/verify-ticket`. |
| `PORTAL_ONLY` | optional | `off` turns the Portal-only sign-in lock off (tests use it). Leave unset in production. |
| `GOOGLE_CLIENT_ID` | optional | Google OAuth client (Web) for the Firm Calendar's Google sync and the Doc Hub's Drive backup. Add the project's address as an authorized JavaScript origin. |
| `GDRIVE_UPLOAD_FOLDER`, `GDRIVE_SA_EMAIL`, `GDRIVE_SA_SUBJECT` | optional | Document storage on Google Drive through a service account (`functions/_doc_store.js`). Without them documents go to R2. **Left blank on purpose: create your own Drive folder and service account.** |
| `LIVE_MODEL`, `LIVE_MAX_MINUTES`, `LIVE_DAILY_MINUTES`, `LIVE_CALLS_PER_KEY`, `CALL_AI_LIMIT`, `GEMINI_IMAGE_MODELS`, `CLAUDE_CHAT_MODEL`, `CLAUDE_GRADING_MODEL` | optional | Tuning for the practice calls and AI reviews; defaults are in the code. |

## 3. Secrets (encrypted: Settings → Variables and Secrets)

| Secret | Needed | What it does |
|---|---|---|
| `SESSION_SECRET` | yes | Signs the session cookie (`tvc_session`) and encrypts stored Google tokens. Any long random string. |
| `MASTER_ADMIN_PASSWORD` | yes | The admin password (Admin Portal). Setting it also locks trainee sign-in to the Portal. |
| `PORTAL_SSO_SECRET` | optional | The same value as the Portal's. With it, CASEVINE checks Portal tickets itself; without it, it asks `<PORTAL_URL>/api/verify-ticket`. The ticket format is unchanged (`base64url(JSON) + "." + HMAC-SHA256("portal-sso:" + secret)`). |
| `AI_GATEWAY_SECRET` | optional | The Portal's shared AI-gateway secret: AI calls and graded-call results go through the Portal. |
| `GEMINI_API_KEY`, `GEMINI_API_KEY2` … | optional | This site's own Gemini key pool (used when there is no gateway, or as its fallback). |
| `ANTHROPIC_API_KEY` | optional | Claude first for the caller's lines and reviews. |
| `GOOGLE_CLIENT_SECRET` | optional | With `GOOGLE_CLIENT_ID`. |
| `GDRIVE_SA_KEY` | optional | The Drive service account's private key (JSON), with the `GDRIVE_*` variables. |

## 4. Deploy

```bash
npx wrangler pages deploy        # or connect the repository in the Cloudflare dashboard (build output: ./)
```

The Portal must list this site as its CMS tool so its `/api/launch?tool=cms` sends trainees here with a ticket.

## 5. Checks

`node .github/scripts/check-site.mjs`, `check-data.mjs`, `call-ai.mjs`, `library-photos.mjs`, `session-renew.mjs`, and the
browser suites in `.github/workflows/checks.yml` (they need `playwright`, `jspdf` and `jspdf-autotable` on `NODE_PATH`).
