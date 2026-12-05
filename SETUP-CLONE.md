# Training Portal — Blue / Gold / Light Purple / Light Yellow copy

This repository is a full copy of the Training Portal (every page, simulator, Pages Function, test and
report), with two changes:

1. **No LSH logo, no LSH seal or stamp.** The logo files (`lsh-logo-dark.png` / `.svg`) are gone, and so are
   the logo images in the top bars, sign-in cards, hero cards, the landing page, the LSH Academy Index and
   the dashboard sidebar seal (`#agency-seal`). Those spots show text only. The favicon is a plain
   mortarboard in the new colors.
2. **New theme.** The new colors replace the old ones throughout the CSS, HTML and JS:

   | Was | Now | Where it shows |
   |---|---|---|
   | Navy `#081226` / `#0f2148` / `#132a5c` / `#1d3f86` | **Blue** `#0b1f5e` / `#1e3a8a` / `#1e40af` / `#2563eb` | top bars, heroes, sidebars, headings |
   | Gold `#f5c451` / `#e0a43a` / `#fde7b0` | **Gold** (kept) | primary buttons, active nav pill, edge light |
   | Orange `#f97316` and its tints | **Light purple** `#7c3aed` / `#a78bfa` / `#c4b5fd` / `#ddd6fe` / `#f5f3ff` | accents, chips, glows, highlights |
   | Off-white page `#f8fafc` / `#faf8f4` | **Light yellow** `#fffdf0` / `#fefce8` / `#fef9c3` | page backgrounds, photo wash |

   The simulators' copies of Google screens (Mail, Calendar, Drive) keep their Google colors on purpose.

## Its own data, separate from the original portal

`wrangler.toml` points at this copy's own Cloudflare resources (created for TVCLMS), never the original portal's:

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
3. Settings → Variables and Secrets: add the secrets the original uses (see `README.md`, e.g. `GOOGLE_CLIENT_ID`,
   `MASTER_ADMIN_PASSWORD`, session secrets). Use **new** values, not the live portal's.

The pages' text says "The Virtual Circle" (e.g. "Virtual Circle Nexus", "Virtual Circle Academy Index") in place of
the old company name, and the sample case numbers start with `TVC-`. Internal code names (cookie, storage and CSS names
such as `lsh_session`) were left as they are, because renaming them changes nothing on screen and could break sign-in.
