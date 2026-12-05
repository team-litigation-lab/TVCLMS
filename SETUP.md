# The Virtual Circle VA Bootcamp (TVCLMS)

A standalone training platform: its own repository, Cloudflare Worker, databases and KV namespace. It shares nothing
with any other platform, and nothing else reads or writes its data.

- **Names.** The platform is **The Virtual Circle VA Bootcamp**; the company is **The Virtual Circle** (TVC). Internal
  code names (cookies, storage keys, CSS classes, file names) use `tvc`.
- **Theme.** Blue `#0b1f5e` / `#1e3a8a` / `#1e40af` / `#2563eb` (top bars, heroes, sidebars, headings), gold
  `#f5c451` / `#e0a43a` / `#fde7b0` (primary buttons, active nav pill), light purple `#7c3aed` / `#a78bfa` / `#c4b5fd` /
  `#ddd6fe` / `#f5f3ff` (accents, chips, highlights) and light yellow `#fffdf0` / `#fefce8` / `#fef9c3` (page
  backgrounds). The simulators' Google screens (Mail, Calendar, Drive) keep Google's colors on purpose.
- **Training decks.** `decks/` holds every training deck as data (`decks/data/*.json`), as PowerPoint files
  (`decks/pptx/`) and in the in-browser player (`decks/deck.html`), opened from each track card's slides button.

## Its own data

`wrangler.toml` points at its own Cloudflare resources, created for TVCLMS and used by nothing else:

| Binding | Resource | ID |
|---|---|---|
| `DB` | D1 `tvclms-logins` | `d28462cb-3d3b-4f98-998c-fa32dd4278d6` |
| `TRAINING_DB` | D1 `tvclms-activities` | `1f7ebde9-80e9-4795-8011-18dcccfc34f3` |
| `COURSE_KV` | KV `tvclms-course-kv` | `089de68560e34feb865c4467d2cb0ece` |

Both databases already have the core tables (`schema.sql`) and the training tracks (`topics_seed.sql`). Every other
table is created by the Pages Functions the first time it is needed. To set up a fresh database again:
`wrangler d1 execute <name> --file schema.sql --remote`, then the same with `topics_seed.sql`.

Deploying:

1. It deploys as a **Worker** (Workers & Pages → Create → Import a repository → `team-litigation-lab/TVCLMS`,
   branch `main`). Project name **`tvclms`** (it must match `name` in `wrangler.toml`).
   Build command: *(empty)*. Deploy command: `npx wrangler deploy`.
   `wrangler deploy` first runs the `[build]` step in `wrangler.toml`, which compiles `functions/` into
   `.wrangler/pages-functions/index.js` (the Worker); the site's files are served as static assets, and
   `.assetsignore` keeps `functions/`, `wrangler.toml`, the SQL files and similar out of them.
2. The bindings come from `wrangler.toml`, so nothing to add under Settings → Bindings.
3. Settings → Variables and Secrets: add the secrets (see `README.md`: `MASTER_ADMIN_PASSWORD`, `SESSION_SECRET`,
   `PORTAL_SSO_SECRET`, ...). Use **new** values.
4. **`COURSE_DOMAIN`** (a variable): where the training programs and shared tools live, e.g. `your-subdomain.workers.dev`.
   Each opens at `https://<name>.COURSE_DOMAIN/` (`foundational-training`, `ea-pa-training`, `case-management-training`,
   `ringchannel`, `knowledge-base`, `trainingcrm`, ... see `functions/api/launch.js`). Until it is set, the program
   buttons say "Not set up yet" instead of opening anything.
5. **Google sign-in** (optional): `GOOGLE_CLIENT_ID` turns it on, and `GOOGLE_ALLOWED_DOMAIN` is the company's Google
   Workspace domain (only its accounts may sign in). Set both, or neither.

## Pay on the website (PayMongo)

Subscribers can pay for a Suite on the website with GCash, Maya, a card or GrabPay. The Suite unlocks by itself, and the
payment shows in Financials → Ledger as Verified. PayMongo's page shows only the business name on your PayMongo
account, so use your business name there (e.g. TVC Learning Suite). Until the key below is added, checkout works as
before (QR and reference number). Online payment is in pesos; dollar payments stay on Wise and PayPal.

1. Sign up at paymongo.com and finish the business verification. Test keys work right away; live keys come after approval.
2. PayMongo dashboard → **Developers → API keys**: copy the **secret key** (`sk_test_…` to test, `sk_live_…` when live).
   Cloudflare → Workers & Pages → `tvclms` → Settings → Variables and Secrets → add the **secret** `PAYMONGO_SECRET_KEY`.
3. PayMongo dashboard → **Developers → Webhooks → Create**: URL `https://<your portal>/api/paymongo-webhook`, event
   `checkout_session.payment.paid`. Copy its **secret key** (`whsk_…`) into the Cloudflare secret `PAYMONGO_WEBHOOK_SECRET`.
   (Without the webhook, a payment is still recorded when the subscriber comes back to the site after paying; the
   webhook also covers someone who closes the tab.)
4. Optional variable `PAYMONGO_METHODS`: the ways to pay, default `gcash,paymaya,card,grab_pay`. Add `qrph` or `dob`
   (online banking) only once PayMongo has turned them on for your account.
5. Test with the `sk_test_` key and PayMongo's test GCash / card, then swap in the `sk_live_` key and a live webhook.
