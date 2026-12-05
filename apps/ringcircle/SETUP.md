# Setting up Virtual Circle RING CIRCLE

RING CIRCLE is a standalone platform of **The Virtual Circle VA Bootcamp**: a Cloudflare Worker (`src/worker.js`) with
static assets (`public/`) and two SQLite-backed Durable Objects (`Switchboard`, `Grader`). Nothing in this repository
points at another organisation's Workers, Pages sites, KV namespaces or accounts. This page lists everything to create
before the first `npx wrangler deploy`.

## 1. Cloudflare resources

| What | Name to create | Where it goes |
|---|---|---|
| Worker | `tvc-ringcircle` | `wrangler.json` → `name` (already set). Created by the first deploy. |
| KV namespace (recordings, grading copies) | `tvc-ringcircle-kv` | `npx wrangler kv namespace create tvc-ringcircle-kv`, then put the id in `wrangler.json` → `kv_namespaces[0].id` (binding **`TVC_KV`**, replaces `SET-ME`). |
| KV namespace for PR previews (optional) | `tvc-ringcircle-kv-preview` | Its id in `wrangler.json` → `previews.kv_namespaces[0].id`. Or reuse the production id. |
| Durable Objects | `Switchboard` (binding `SWITCHBOARD`), `Grader` (binding `GRADER`) | Created by the deploy from `migrations` `v1` and `v2`. Keep the class names: renaming one breaks its migration. |
| Custom domain / route (optional) | e.g. `ringcircle.<your domain>` | **Workers → tvc-ringcircle → Settings → Domains & Routes**. None is configured in `wrangler.json`; the `*.workers.dev` address works out of the box. |

There is **no D1 database and no R2 bucket**: call records, trainees, scenarios and settings live in the Switchboard
Durable Object's own SQLite storage (its schema is created on first use in `src/switchboard.js`), and the AI calls'
recordings live in KV under `voip:` (they expire after `RECORDING_DAYS`).

## 2. Variables (plain text, `wrangler.json` → `vars`, or the dashboard)

| Variable | Default | What it does |
|---|---|---|
| `PORTAL_URL` | *(blank)* | The Virtual Circle Portal: the **tvclms** Worker's address, e.g. `https://tvclms.<subdomain>.workers.dev`. Used for the sign-in ticket check (`/api/verify-ticket`), the "Go to the Portal" button (`/programs.html`), graded-call results (`/api/call-results`), and the AI gateway (`/api/ai-gateway`). Blank: no Portal is connected. |
| `COURSE_DOMAIN` | *(blank)* | The domain the sibling apps live under, as `https://<name>.<COURSE_DOMAIN>/`. RING CIRCLE uses `https://tvc-casevine.<COURSE_DOMAIN>/` for 🗂 CASEVINE (case files beside the call). Blank: the CASEVINE buttons say it isn't connected. |
| `RECORDING_DAYS` | `90` | How long an AI call's recording is kept. |
| `AI_MAX_MINUTES` | `8` | The longest an AI call may run. |
| `GEMINI_MODEL`, `LIVE_MODEL`, `ANTHROPIC_MODEL` | *(built in)* | Optional model overrides. |

Note: `wrangler deploy` replaces dashboard-set vars with those in `wrangler.json`, so set `PORTAL_URL` and
`COURSE_DOMAIN` in `wrangler.json` (or add `"keep_vars": true`).

## 3. Secrets (`npx wrangler secret put <NAME>`)

| Secret | Needed? | What it does |
|---|---|---|
| `ADMIN_PASSPHRASE` | **Required** | Signs sign-in tokens; the trainers' fallback sign-in when the Portal is down. |
| `SESSION_SECRET` | Optional | Signs tokens instead of `ADMIN_PASSPHRASE`. |
| `PORTAL_SSO_SECRET` | Recommended | The same value as the tvclms Portal's SSO secret. Tickets (`/api/auth/portal`, HMAC-SHA256 of `"portal-sso:" + secret`) are then checked here; without it they are checked by the Portal's `/api/verify-ticket`. Also lets RING CIRCLE open CASEVINE signed in. |
| `AI_GATEWAY_SECRET` | Recommended | The Portal's shared gateway secret: graded calls and threads are sent to the Portal's course, and the Portal's AI keys are the fallback. |
| `GEMINI_API_KEY5` … `GEMINI_API_KEY9` (and `GEMINI_API_KEY`, `_KEY1`, `_KEY2`) | Required for calls | The AI callers (Gemini Live voice and the typed caller) and the AI grading: without a key there are no calls. Each key ideally from its own Google Cloud project. |
| `ANTHROPIC_API_KEY` | Optional | Claude as the text grader / fallback (`src/claude.js`). |

## 4. Telephony and third-party accounts

RING CIRCLE needs **no phone numbers, Twilio/SIP trunks, TURN relay or Google client IDs**: every call is an AI call,
run in the trainee's browser against Gemini Live (or as typed text). There are no calls between people. The firm in the mock calls, *Harbor & Pine Injury Law* (attorney Mara Hale, Esq.), its
`(555) 01xx` numbers and every case file are fictional (`src/scenarios.js`, `src/cms/`).

## 5. Portal integration identifiers

The Portal opens this app with `/api/launch?tool=ringcircle` and RING CIRCLE reports results with `via: 'ringcircle'`,
AI-gateway calls with `module: 'ringcircle'`, and CASEVINE links with `from=ringcircle`. The tvclms Portal must accept
these names. The SSO ticket format and endpoints (`/api/auth/portal`, the Portal's `/api/verify-ticket`) are unchanged.

## 6. Mirrored call content (optional)

`src/cms/call-packs.js` and `src/cms/mock-cases.js` are copies of CASEVINE's call library. To refresh them, set the
repository variable **`CMS_REPO`** (`owner/name` of the CASEVINE repository) and run the *Sync CMS calls* workflow by hand,
or locally: `CMS_REPO=<owner>/<repo> node scripts/sync-cms-calls.mjs` (or `--from <checkout>`).

## 7. Deploy and check

```
npm ci
npx wrangler deploy --dry-run --outdir .wrangler/dry-run   # builds without deploying
npm test                                                    # local wrangler dev + Playwright
npx wrangler deploy                                         # once the ids and secrets above are in place
```

Then open RING CIRCLE from the Portal as an administrator and check **🛡 Admin → ⚙️ Setup**.
