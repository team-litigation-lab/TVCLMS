# The Virtual Circle VA Bootcamp: setting it up in a new repository

A step-by-step guide to move this project into a new GitHub repository and a new Cloudflare account, and get it live.
Follow the steps in order. Steps marked *(optional)* can wait until after launch.

> **What you need:** a GitHub account, a Cloudflare account (free plan is enough to start), a computer with
> [Node.js 22](https://nodejs.org) and [Git](https://git-scm.com). About 1–2 hours for the core site.

---

## 0. What is in this repository

| Folder | What it is | Needed to launch? |
|---|---|---|
| `/` (root) | **The Training Hub**: landing page, sign-up, Suites, checkout, simulators, decks, admin, Financials, promo, funnel, app | **Yes** |
| `apps/casevine` | 🗂️ **CASEVINE**, the training case-management system (CMS) trainees practise in | Recommended |
| `apps/ringcircle` | ☎️ **RING CIRCLE**, the AI training phone (practice calls) | Optional |
| `apps/vault` | 📚 **VAult**, the knowledge base | Optional |
| `apps/android` | The Android app (a wrapper that opens the Training Hub full screen) | Optional |

Each part is its own Cloudflare project. They share one sign-in: the Training Hub hands out sign-in tickets that the
other apps trust (the shared secret `PORTAL_SSO_SECRET`).

---

## 1. Create the new GitHub repository (fresh, without old history)

Starting from the zip gives you a clean repository with **no old commit history**.

1. On GitHub: **+ → New repository**. Give it a name (e.g. `va-bootcamp`), choose **Private**, and **don't** add a
   README, .gitignore or license (the zip has them). Click **Create repository**.
2. On your computer, unzip the project and open a terminal in the unzipped folder (the one with `index.html` in it):

   ```bash
   git init -b main
   git add -A
   git commit -m "The Virtual Circle VA Bootcamp"
   git remote add origin https://github.com/<your-account>/<your-repo>.git
   git push -u origin main
   ```

   (Prefer clicking? GitHub Desktop → **File → Add local repository** → choose the folder → **Publish repository**.
   The browser upload on github.com can't take this many files.)
3. Check on GitHub that you see `index.html`, `functions/`, `apps/` and `.github/` at the top level.

---

## 2. Install the Cloudflare tool and sign in

In the same terminal:

```bash
npx wrangler login
```

A browser window opens: sign in to your **new** Cloudflare account and click **Allow**.

Find your account's free web address: Cloudflare dashboard → **Workers & Pages** → the right-hand side shows
**Subdomain: `<something>.workers.dev`**. Write it down; this guide calls it `YOUR-SUBDOMAIN`.
The Training Hub will live at `https://tvclms.YOUR-SUBDOMAIN.workers.dev` (or your own domain later, step 10).

---

## 3. Create the Training Hub's databases and storage

Run these one at a time. **Each one prints an `id`: copy it.**

```bash
npx wrangler d1 create tvclms-logins
npx wrangler d1 create tvclms-activities
npx wrangler kv namespace create tvclms-course-kv
```

Open `wrangler.toml` (repo root) and replace the ids:

| In `wrangler.toml` | Replace with |
|---|---|
| `[[d1_databases]]` binding `DB` → `database_id` | the id from `tvclms-logins` |
| `[[d1_databases]]` binding `TRAINING_DB` → `database_id` | the id from `tvclms-activities` |
| `[[kv_namespaces]]` binding `COURSE_KV` → `id` | the id from `tvclms-course-kv` |

Then **delete the whole `[[previews.…]]` blocks** at the bottom of `wrangler.toml` (they point at the old account's
preview copies; you can add your own later). Keep the binding names (`DB`, `TRAINING_DB`, `COURSE_KV`) exactly as they are.

Load the starting tables and the training tracks into **both** databases:

```bash
npx wrangler d1 execute tvclms-logins     --remote --file schema.sql
npx wrangler d1 execute tvclms-activities --remote --file schema.sql
npx wrangler d1 execute tvclms-logins     --remote --file topics_seed.sql
npx wrangler d1 execute tvclms-activities --remote --file topics_seed.sql
```

Every other table (payments, promo, referrals, funnel, simulators…) is created automatically the first time it's used.

Save and push the change:

```bash
git add wrangler.toml && git commit -m "Point to the new Cloudflare account" && git push
```

---

## 4. Create the Training Hub Worker from the repository

1. Cloudflare dashboard → **Workers & Pages → Create → Import a repository** (Workers tab).
2. Connect GitHub if asked, and pick your new repository, branch `main`.
3. **Project name: `tvclms`** (it must match `name = "tvclms"` in `wrangler.toml`).
4. **Build command:** leave empty. **Deploy command:** `npx wrangler deploy`.
5. **Advanced → Build watch paths:** *Exclude* `apps/*` (so app changes don't rebuild the Hub).
6. Click **Create and deploy**. The first deploy takes a few minutes. When it's done, open
   `https://tvclms.YOUR-SUBDOMAIN.workers.dev`; you should see the landing page.

The databases connect by themselves (they come from `wrangler.toml`); nothing to add under *Bindings*.

---

## 5. Add the secrets and settings

Cloudflare → **Workers & Pages → tvclms → Settings → Variables and Secrets → Add**. Choose **Secret** for the 🔒 ones.
Make every secret a **new long random value** (for example from `openssl rand -base64 48`, or a password manager).
Keep a copy of them somewhere safe (a password manager).

**Required**

| Name | Type | Value |
|---|---|---|
| `SESSION_SECRET` | 🔒 Secret | A long random string. Signs everyone's sign-in. |
| `MASTER_ADMIN_PASSWORD` | 🔒 Secret | The password for the **Master Account** (username `MASTERLEI`, set in `functions/_utils.js` → `MASTER_USERNAME`). |
| `PORTAL_SSO_SECRET` | 🔒 Secret | A long random string. **The same value** goes on CASEVINE, RING CIRCLE and VAult. |
| `AI_GATEWAY_SECRET` | 🔒 Secret | A long random string. **The same value** goes on CASEVINE and RING CIRCLE. |
| `ANTHROPIC_API_KEY` | 🔒 Secret | Your Claude API key (console.anthropic.com). Powers the automatic AI feedback. |
| `COURSE_DOMAIN` | Text | `YOUR-SUBDOMAIN.workers.dev` (or your domain): where the apps live (`tvc-casevine.COURSE_DOMAIN`, …). |

**Payments (to take money)**: see *"Pay on the website (PayMongo)"* in `SETUP.md` for the full walk-through.

| Name | Type | Value |
|---|---|---|
| `PAYMONGO_SECRET_KEY` | 🔒 Secret | From PayMongo → Developers → API keys (`sk_test_…` first, `sk_live_…` when approved). |
| `PAYMONGO_WEBHOOK_SECRET` | 🔒 Secret | PayMongo → Developers → Webhooks → create one for `https://<your hub>/api/paymongo-webhook`, event `checkout_session.payment.paid`; copy its `whsk_…`. |

**Optional** (add when you need them; full list with defaults in `README.md` → *⚙ Settings*):
`GEMINI_API_KEY`, `GEMINI_API_KEY1`… (backup AI), `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_ALLOWED_DOMAIN`
(Google sign-in), `POSTMARK_SERVER_TOKEN` / `EMAIL_FROM` / `EMAIL_INBOUND_*` (practice email), `GDRIVE_*` (Drive
archives), `APP_SHA256` (Android app on Google Play, step 11).

After adding secrets, click **Deploy** (or push any commit) so they take effect.

---

## 6. First sign-in and the money settings

1. Open `https://<your hub>/admin-login.html`, sign in with username **`MASTERLEI`** and your `MASTER_ADMIN_PASSWORD`.
2. **Financials → Suite prices:** set each Suite's price and its "was" price (today: ₱299 was ₱499; Full Suite ₱2,999 was ₱4,999).
3. **Financials → Payment methods:** fill in GCash / bank / Wise / PayPal details shown at checkout.
4. **Financials → 🎁 Promo:** when you're ready to launch, set the free slots (default **50**) and days (default 5) and
   press **Start**. The banner appears on the landing page.
5. Register a test trainee in a private window (`/registration.html`), approve them, and walk through a Suite and checkout.

---

## 7. The sales funnel

- **Ad / social link:** `https://<your hub>/start.html?utm_source=facebook` (change `facebook` to `tiktok`, `instagram`,
  … per channel). It opens a 3-question quiz that recommends a Suite and sends people to sign up.
- A member's referral link (`/?ref=CODE`) keeps working through the funnel.
- **Results:** Financials → **📈 Funnel**: visitors → quiz → registered → checkout → paid, by day and by source.
  No names or emails are stored for this; each browser is an anonymous id.

---

## 8. CASEVINE (the training CMS)

Full details: `apps/casevine/SETUP.md`. In short:

```bash
cd apps/casevine
npx wrangler d1 create tvc-casevine-db                 # copy the id into apps/casevine/wrangler.toml → database_id
npx wrangler r2 bucket create tvc-casevine-documents
npx wrangler d1 execute tvc-casevine-db --remote --file=schema.sql
```

1. Cloudflare → **Workers & Pages → Create → Pages → Connect to Git** → your repository.
   Project name **`tvc-casevine`**, **Root directory:** `apps/casevine`, build command empty, output directory `./`,
   watch paths *Include* `apps/casevine/*`.
2. Its **Settings → Variables and Secrets**: `PORTAL_URL` = `https://<your hub>` (no trailing slash), `COURSE_DOMAIN`
   (same as the Hub's), 🔒 `SESSION_SECRET` (its own random value), 🔒 `MASTER_ADMIN_PASSWORD`, 🔒 `PORTAL_SSO_SECRET`
   (same as the Hub's), 🔒 `AI_GATEWAY_SECRET` (same as the Hub's).
3. Redeploy, then open CASEVINE from the Hub as an admin to check you arrive signed in.

## 9. RING CIRCLE and VAult *(optional)*

- **RING CIRCLE** (`apps/ringcircle/SETUP.md`): create the KV namespace `tvc-ringcircle-kv`, put its id in
  `apps/ringcircle/wrangler.json`, set `PORTAL_URL` and `COURSE_DOMAIN` in that file's `vars`, add secrets
  `ADMIN_PASSPHRASE`, `PORTAL_SSO_SECRET`, `AI_GATEWAY_SECRET` and at least one `GEMINI_API_KEY…`. Create the Worker
  from the repo with **Root directory** `apps/ringcircle`.
- **VAult** (`apps/vault/SETUP.md`): create `tvc-vault-db` (D1) and `tvc-vault-files` (R2), fill the `SET-ME` ids in
  `apps/vault/wrangler.jsonc` (its `DB` entry is the Hub's `tvclms-logins`), add `SESSION_SECRET` and `PORTAL_URL`.
  Root directory `apps/vault`.

For each app, set **Build watch paths → Include** to its own folder (e.g. `apps/ringcircle/*`).

---

## 10. Your own domain *(optional)*

Cloudflare → your domain must be on Cloudflare (Websites → Add a site). Then **Workers & Pages → tvclms → Settings →
Domains & Routes → Add → Custom domain** (e.g. `bootcamp.yourdomain.com`). Do the same for each app if you like, then update
`PORTAL_URL` on the apps and `COURSE_DOMAIN` everywhere, and the PayMongo webhook address.

---

## 11. The phone app

- **Installable website (works now, iPhone + Android):** visitors see an **Install / Add to Home Screen** prompt. Nothing to set up.
- **Android APK / Google Play *(optional)*:** needs Android Studio or the Android command-line tools on a computer.
  1. Make a signing key once (keep the file and passwords safe forever; you need them for every update):
     `keytool -genkeypair -v -keystore tvc-upload.jks -alias tvc -keyalg RSA -keysize 2048 -validity 10000`
  2. Put its SHA-256 (`keytool -list -v -keystore tvc-upload.jks`) into `functions/.well-known/assetlinks.json.js`
     → `UPLOAD_KEY`, commit and push.
  3. Build (from `apps/android`, with your hub's host name, no `https://`):
     ```bash
     TVC_APP_HOST=tvclms.YOUR-SUBDOMAIN.workers.dev \
     TVC_KEYSTORE=/path/tvc-upload.jks TVC_KEYSTORE_PASSWORD=… TVC_KEY_ALIAS=tvc TVC_KEY_PASSWORD=… \
     gradle assembleRelease bundleRelease
     ```
     The APK is in `app/build/outputs/apk/release/`, the Play bundle (`.aab`) in `app/build/outputs/bundle/release/`.
  4. Direct download: copy the APK to `downloads/VA-Bootcamp.apk`, commit, push. The site then offers it to Android visitors.
  5. Google Play: US$25 one-time developer account; upload the `.aab`; new personal accounts must run a closed test
     (12 testers, 14 days) first. After Play signs the app, copy Play Console → **App signing → SHA-256** into the Hub's
     variable `APP_SHA256` (otherwise the Play version shows a browser bar).

---

## 12. Automatic checks and the crawler

- **Checks** (`.github/workflows/checks.yml`) run on every push and pull request: syntax, every local file, the build,
  and ~60 behaviour tests. A red ✗ on a commit means something broke; open it to see what.
- **Crawler** (`.github/workflows/crawl.yml`): opens every page at desktop and phone size, follows every link and
  (on the live site) calls every API signed out, and reports anything broken.
  - Run it now: GitHub → **Actions → Crawl → Run workflow**, paste your hub's address (or leave blank to check the files).
  - Weekly: GitHub → **Settings → Secrets and variables → Actions → Variables → New variable** `SITE_URL` = your hub's
    address. It then runs every Monday; the report is on each run's page.
  - On your computer: `npm i playwright && npx playwright install chromium`, then
    `node .github/scripts/crawl.mjs https://<your hub>` → `crawl-report/crawl-report.md`.

---

## 13. Launch checklist

- [ ] Landing page opens; **Log In**, **Enrol now**, **Get the app** work on a phone.
- [ ] Master Account signs in at `/admin-login.html`.
- [ ] A test trainee can register, be approved, open a Suite and its lessons.
- [ ] Prices and payment methods show at checkout; a PayMongo **test** payment unlocks the Suite by itself.
- [ ] A simulator activity gives automatic AI feedback (needs `ANTHROPIC_API_KEY`).
- [ ] `/start.html` quiz works; Financials → 📈 Funnel shows the visit.
- [ ] CASEVINE opens signed in from the Hub (if set up).
- [ ] The crawler reports **0 errors** against the live address.
- [ ] Swap PayMongo to `sk_live_…` + a live webhook, then press **Start** on the promo.

## Troubleshooting

| You see | Do this |
|---|---|
| Deploy fails: "name doesn't match" | The Cloudflare project must be named `tvclms` (Hub), `tvc-casevine`, `tvc-ringcircle`, `tvc-vault`. |
| Deploy fails: database not found | An id in `wrangler.toml` is still the old one or `SET-ME` (step 3), or the `[[previews…]]` blocks are still there. |
| Nobody can sign in | `SESSION_SECRET` missing; add it and redeploy. |
| Master can't sign in | `MASTER_ADMIN_PASSWORD` missing, or you typed the password in the username box (username is `MASTERLEI`). |
| Apps say "Not available yet" / not signed in | `PORTAL_SSO_SECRET` differs between the Hub and the app, or `COURSE_DOMAIN` / `PORTAL_URL` isn't set. |
| AI feedback says it's unavailable | `ANTHROPIC_API_KEY` (or a `GEMINI_API_KEY`) missing on the Hub. |
| Online payment button missing | `PAYMONGO_SECRET_KEY` not set; checkout falls back to QR + reference number. |
| Paid but Suite didn't unlock | The PayMongo webhook isn't set or its secret differs; the payment still records when the buyer returns to the site. |
