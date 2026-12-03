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

## It does not share data with the original portal

`wrangler.toml` no longer holds the original portal's D1 database and KV IDs. It has placeholders, so this
copy cannot read or write the live portal's accounts, activities or course progress. Before deploying:

1. Cloudflare → Storage & Databases → **D1**: create `training-portal-blue-logins` and
   `training-portal-blue-activities`. **KV**: create a namespace for `COURSE_KV`.
2. Paste their IDs into `wrangler.toml` in place of the `REPLACE-WITH-…` values.
3. Workers & Pages → **Create → Pages → Connect to Git** → this repository. Build command: none. Output
   directory: `/`. Add the same bindings (`DB`, `TRAINING_DB`, `COURSE_KV`) under Settings → Bindings.
4. Settings → Variables and Secrets: add the secrets the original uses (see `README.md`, e.g.
   `GOOGLE_CLIENT_ID`, `MASTER_ADMIN_PASSWORD`, session secrets). Use **new** values, not the live portal's.
5. Seed topics if wanted: `wrangler d1 execute training-portal-blue-activities --file topics_seed.sql --remote`.

The pages' text still says "Legal Support Help" / "LSH Nexus" / "LSH Academy Index". Only the logo and
seals were removed. Renaming the text is a separate change.
