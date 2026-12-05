# The Virtual Circle apps (one repo, separate Workers)

Everything lives in this one repository, and each app is still deployed as its **own Cloudflare Worker**.
Pages load only their own small app, so keeping them in one repo does not slow anything down.

| Folder | Worker name | What it is | Portal link (`COURSE_DOMAIN`) |
|---|---|---|---|
| `/` (repo root) | `tvclms` | The Training Hub portal, paywall, payments | the portal itself |
| `apps/vault` | `tvc-vault` | 📚 VAult, the knowledge base | `https://tvc-vault.COURSE_DOMAIN/` |
| `apps/casevine` | `tvc-casevine` | 🗂️ CASEVINE, the training CMS | `https://tvc-casevine.COURSE_DOMAIN/` |
| `apps/ringcircle` | `tvc-ringcircle` | ☎️ RING CIRCLE, the training phone | `https://tvc-ringcircle.COURSE_DOMAIN/` |
| `programs/<name>` | one per program | the training programs (later phase) | listed in `functions/api/launch.js` |

The portal's static assets skip `apps/` and `programs/` (see `.assetsignore`).

## Connecting each Worker to this repo (Cloudflare dashboard)

For each app: **Workers & Pages → Create → Import a repository →** pick this repo, then set:

- **Root directory:** the app's folder, e.g. `apps/vault`
- **Build watch paths → Include:** the same folder, e.g. `apps/vault/*`. Then a change to one app rebuilds only that app.
- **Deploy command:** `npx wrangler deploy` (the default)

For the portal (repo root), set **watch paths → Exclude** `apps/*` and `programs/*`.

Each app's own `SETUP.md` lists the databases, buckets, KV, variables and secrets it needs. Shared secrets must match
across apps: `PORTAL_SSO_SECRET` (sign-on tickets) and `AI_GATEWAY_SECRET` (AI calls through the portal).
