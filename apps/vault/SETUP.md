# Setting up VAult (Cloudflare)

VAult is the Worker `tvc-vault`. Nothing below exists yet: create it once in the Cloudflare account that also runs the
Virtual Circle portal (`tvclms`), then deploy.

## 1. Create the resources

| Binding (keep the name) | Type | Create as | Command |
|---|---|---|---|
| `TRAINING_DB` | D1 | `tvc-vault-db` | `npx wrangler d1 create tvc-vault-db` |
| `FILES` | R2 | `tvc-vault-files` | `npx wrangler r2 bucket create tvc-vault-files` |
| `DB` | D1 (existing) | the portal's (`tvclms`) accounts database: **don't create it**, reuse the portal's | `npx wrangler d1 list` |

Then fill in `wrangler.jsonc`:

- `TRAINING_DB` → `database_id`: the id `d1 create` printed (replace `SET-ME`).
- `DB` → `database_name` and `database_id`: the portal's D1 name and id (replace `tvclms-portal-db` and `SET-ME`).
  VAult only reads it: `users` (admin sign-in, revoked or suspended accounts), `deleted_users` and `site_state` (the site lock).
  It's optional. Without it, delete that entry: tickets alone sign people in, and the site lock and revocation checks are off.
- The R2 bucket is bound by name (`tvc-vault-files`), so there's no id to fill in.

No custom domain or route is set. To add one, use `routes` in `wrangler.jsonc` or the dashboard.

## 2. Run the schema

The Worker creates its tables on the first request (`src/db.js`). To create them up front:

```
npx wrangler d1 execute tvc-vault-db --remote --file schema.sql
```

`schema.sql` is generated from `src/db.js` by `node scripts/write_schema.mjs`, and it's safe to run more than once.

## 3. Secrets and vars

Set these in **Workers & Pages → tvc-vault → Settings → Variables and Secrets**. `keep_vars` is on, so a deploy never blanks them.

| Name | Kind | Value |
|---|---|---|
| `SESSION_SECRET` | **secret** (required) | A long random string, e.g. `openssl rand -base64 48`. Set it with `npx wrangler secret put SESSION_SECRET`. |
| `PORTAL_URL` | var | The portal's address, e.g. `https://tvclms.<your-subdomain>.workers.dev` (no trailing slash). **Blank turns single sign-on off**: the sign-in page says so and the portal Home link is hidden. |
| `PORTAL_MASTER_USERNAME` | var (optional) | The portal's Master Account username. Default `MASTERLEI`. It must match the portal's `MASTER_USERNAME`. |
| `COURSE_HANDOUTS_BASE` | var (optional) | A raw-file base URL of the course repository whose handouts are synced hourly, e.g. `https://raw.githubusercontent.com/<org>/<repo>/main/`. Blank turns the sync off. |
| `KB_CODE_LOGIN` | var (optional) | `on` switches the old team-access-code sign-in back on. Use it for testing only; leave it blank in production. |

### Single sign-on: what the portal must provide

The mechanism is unchanged. The portal sends people to `https://<vault>/?ticket=<ticket>`, and VAult posts
`{ticket}` to `PORTAL_URL + /api/verify-ticket`. The portal checks the ticket with its own `PORTAL_SSO_SECRET` and answers
`{ok, first, last, batch, u?, admin?, name?, system?}`. VAult itself holds no SSO secret.

Admin password sign-in posts `{portalMode: 'Admin', username: PORTAL_MASTER_USERNAME, password}` to `PORTAL_URL + /api/login`.

The portal's **Home** link goes to `PORTAL_URL + /index.html?stay=1`, and the sign-in page's button goes to `PORTAL_URL + /programs.html`.

## 4. Deploy

```
npm ci
npx wrangler deploy --dry-run     # builds without deploying
npx wrangler deploy
```

Open the site, sign in on the **Admin Portal** tab (`/?admin=1`), and then, in **Admin**:

- import the bundled documents, training topics and Tettra pages, or let the 10-minute schedule add them;
- add reviewers and tenured VAs.
