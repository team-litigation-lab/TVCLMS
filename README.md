# The Virtual Circle VA Bootcamp (TVCLMS)

## 🔐 Only @example.com Google accounts

Every program and tool opens only from the Portal (`/api/launch`, below), so the Portal's sign-in is where the rule is kept. With it on, signing in takes **Step 1 · Sign in with your @example.com Google account** (Google's own button, which offers the account the Chrome profile is signed in to) and then the username and password as before.

- **A personal account is refused, with what to do.** Signing in with any other Google account (a personal Chrome profile's Gmail, a look-alike domain, an address not in the example.com Workspace) is refused before the password is looked at: the page names the account and tells the person to switch to their @example.com Chrome profile (or sign in to Google with that account) and try again. The server checks the same thing again (`verifyGoogleCredential` in `functions/_utils.js`, against Google: this site's client, not expired, a verified address, the Workspace domain).
- **Every session carries the account.** The verified address is in the session (`gEmail`), and `requireSession`, the page guard (`functions/_middleware.js`) and `/api/me` refuse a session without one: a session from before the rule was turned on is sent to sign in again, once. A course's ticket (`?ticket=` on a simulator) no longer signs anyone in to the Portal: they sign in here with Google and keep that session. The Master Account needs it too.
- **Turning it on:** in Google Cloud (the example.com Workspace's project) → APIs & Services → Credentials → **Create credentials → OAuth client ID → Web application**; under **Authorized JavaScript origins** add this site's address (e.g. `https://<your-portal-address>`, and any custom domain). Copy its **Client ID** into the Portal's Pages → Settings → Variables and Secrets as `GOOGLE_CLIENT_ID`, and redeploy. (The OAuth consent screen can be **Internal**, so only Workspace accounts can use it at all.) `GOOGLE_ALLOWED_DOMAIN` changes the domain (default `example.com`).
- **Turning it off:** remove `GOOGLE_CLIENT_ID` and redeploy: the sign-in is as before. Without it nothing is asked.
- **Programs signed in to directly:** the programs' own trainer password sign-in (each program's `MASTER_ADMIN_PASSWORD`) doesn't go through the Portal; this rule covers everything opened from the Portal.
- Test: `google-only.mjs`.

## 🚫 Revoking reaches every program

**Users → Revoke** wipes the trainee from every training program, and **Program Access → Revoke / Suspend** takes them off that program's sheets and records (and Grant / Restore puts them back). Every program in `functions/_programs.js` is covered. **A new program:** follow `COURSE-PROGRAMS.md` (the program list, the key layout, and the block-list code its Worker copies) before it goes live.

## Trainee sign-in on the Main Portal (single sign-in)

Trainees log in once, here, and open each training program from Virtual Circle Training Hub. They aren't asked to sign in again inside the program.

- **Register:** `/registration.html` (Trainee is the default type). There is **no batch to pick**: the bootcamp is self-paced, so registration asks only for the person's details, and an admin approves the account. **The batch value is internal plumbing, never shown or asked for.** The server fills it in on approval (`update-status.js` → `nextBatchId`, `functions/_utils.js`): `B` + MMDDYY of the trainee's sign-up date (`register.js` stores the sign-up date as `training_start_date`; `create-user.js` uses today unless a valid date is sent), e.g. `B100526`; an admin's is the day the account was made. It stays in the `batch_id` column and in the sign-in ticket (`b`) because the programs make a trainee's record id from first name, last name and that value. Older values with a trainee number (`B30092026-TVCTRAINEE-004`) are kept as stored. Admin create-user and edit-user forms no longer ask for it. **Log in:** `/trainee-login.html` with the username and password they registered with (`/api/login`, `portalMode: "Trainee"`). A name alone no longer works. Admins still use `/admin-login.html`; an admin account used on the trainee form is told to use the Admin Portal.
- **Open a program:** `/programs.html`. For a trainee whose access to the program is approved, the card's **Enter Program** goes to `/api/launch?program=<topic key>` (`functions/api/launch.js`), which checks the portal session and the approved access, then redirects to the program with a signed ticket (`?ticket=…`). The ticket carries the account's first name, last name and internal batch value, and is good for 5 minutes. Visitors who aren't logged in see **Log in to open** on those cards. Admins go through the same launch step, but a ticket only signs them in on RING CIRCLE (`ADMIN_TICKET_TOOLS` in `functions/api/launch.js`); on every other platform the launch lands them on that platform's own admin password prompt (`?admin=1`), by design.
- **Which programs:** `SSO_PROGRAMS` in `programs.html` and `SSO_PROGRAMS` in `functions/api/launch.js` (keep them the same). Today **every program** (Standard Foundational Training, EA / PA, CM, PD Claims, Medsum & Demand, Lien Negotiator and Closing Specialist) accepts tickets; the other programs still open directly and keep their own sign-in until they get the same change (`js/portal-gate.js` and the Worker endpoints in the Foundational-Training repo).
- **Sign-in check (admins):** `/api/sso-check` (no longer in the admin menus; open the address directly) signs a test ticket and tries it on every program, listing each as **OK**, **MISMATCH** (its `PORTAL_SSO_SECRET` differs from the Portal's), or **NOT LOCKED YET**. Reload it after changing a secret and redeploying the Portal. Nothing is stored.
- **Secret:** `PORTAL_SSO_SECRET` (Pages → Settings → Variables and Secrets, as a secret) must be the same value as the program's. Without it `/api/launch` answers "Not available yet". The ticket is `base64url(JSON {first, last, b, exp})` + `.` + `base64url(HMAC-SHA256(key = "portal-sso:" + secret, message = that text))`.
- **REALeX opens signed in from a course.** A course (Foundational, CM) adds a fresh ticket to its links to the Portal's simulator pages (`?ticket=`, its `js/tvc-tool-links.js`, signed by the course Worker with the same `PORTAL_SSO_SECRET`). `functions/_middleware.js` signs the trainee in from it before the page is sent (`ticketSession` in `functions/api/ticket-login.js`: their Approved Portal account with that first and last name and batch value; the same session as `/api/login`) and reloads the address without the ticket, so they never see the sign-in page. A bad, expired, revoked or admin ticket doesn't sign anyone in, and a signed-in admin keeps their session. `/api/ticket-login` is the same step as an API. Test: `front-door.mjs`.
- **Whose results:** on the simulators, a signed-in trainee always practices as their account (*Practicing as <name>*, not editable): a name typed earlier in that browser, or passed by a link (`?name=&batch=`), no longer replaces it (results were being saved under that other name). A course's link still passes `?program=`. This holds **on every simulator page, from the first paint**: a course's link opens the page in a new tab (with `noopener`), which carries the signed cookie but no copy of the person until `/api/me` answers, so `sim.js` asks once at load (`Sim.ready`) and the top bar and `Sim.saveResult` both wait for it. A page that rendered before then used to show a signed-in trainee the editable *Practicing as … ✎*, start no heartbeat and record their score under that other name. Everyone now reaches the simulators signed in through the Portal, so **no simulator asks "Who's practicing?" any more**: the box and the "just practice (don't save)" choice are gone, and a visitor is named only by the link that opened the page. Test: `sim-identity.cjs`. **Results reach the course:** a signed-in trainee's result from a simulator a course opened (`program` FT, CM, PD or EA) is also written to that course's store, `<prefix>simresults:<the course's trainee id>` (`{traineeId, updatedAt, results (latest 60), best: {<simulator>: {score, count, at}}}`), which the course shows on its progress page. Test: `sim-results.mjs`.
- **Names must match the program's records.** The program makes a trainee's record id from the first name, last name and the internal batch value in the ticket, so a trainee already registered in a program keeps their progress only if their portal account has the same first and last name and batch value they used there. (M.I. and suffix aren't sent.) Check this when creating accounts for existing trainees.

## ⏳ New registration popup (trainers approve from any page)

While a trainer is signed in (any Admin account, the Master Account included), every registration waiting for approval opens a popup on **every Portal page**: Virtual Circle Training Hub, Master Control, progress, referrals, the simulators and the rest. **Not on the landing page** (`index.html`, which trainees see) and **not in 👁 Trainee view** (a trainer may be presenting it). Each registration shows the name, email, when they registered and the training start date, with **✓ Approve** and **✕ Decline** (`POST /api/update-status`, the same as Master Control → Registrations; approving issues the Batch ID). **Open Registrations →** opens that tab with the popup still showing.

- It can't be closed: no ✕, and Esc or a click outside do nothing. It stays until every registration in it is approved or declined.
- A registration decided elsewhere (Master Control, another trainer) leaves it; someone who registers meanwhile is added.
- An Admin / Trainer registration is the Master Account's to decide, so only the Master Account sees those (tagged *Admin / Trainer*).
- It rides on the `/api/live` poll every page already makes (`?pending=1`, sent only for a signed-in trainer), so it costs no extra request: `functions/api/pending-registrations.js`, the popup in `portal.js` (`ApprovalPopup`). Test: `.github/scripts/pending-registrations.mjs`.
- It sits above the page and its dialogs, below the alert, pause and lock screens.

## Email Replies: inbox delivery setup

`/simulators/email-replies.html` works right away in **Answer here** mode. To also send practice emails to trainees' own inboxes and score the replies they send from there, connect [Postmark](https://postmarkapp.com), which handles both sending and receiving. No change to your domain's mail (MX) records is needed.

1. In Postmark, create a Server. Under **Sender Signatures**, verify the address the emails come from, e.g. `training@example.com`, or verify the whole domain.
2. In that server's **Default Inbound Stream**, copy the inbound address (`…@inbound.postmarkapp.com`). Set its **Webhook URL** to
   `https://<your-portal-address>/api/email-inbound?key=<EMAIL_INBOUND_SECRET>`.
3. In Cloudflare Pages → this project → **Settings → Variables and Secrets** (Production), add:
   - `POSTMARK_SERVER_TOKEN`: the server's API token (as a secret)
   - `EMAIL_FROM`: e.g. `The Virtual Circle VA Bootcamp <training@example.com>` (must be verified in step 1)
   - `EMAIL_INBOUND_ADDRESS`: the inbound address from step 2
   - `EMAIL_INBOUND_SECRET`: a long random string, the same one used in the webhook URL (as a secret)
   - `EMAIL_DAILY_PER_ADDRESS` (optional): practice emails per address per day, default 5
4. Redeploy. **Send to my inbox** turns on automatically once all four required settings are present.

The portal only sends the fixed scenarios in `simulators/reply-packs/emails.json`. Sends are limited per connection (`SIM_RATE_LIMIT`) and per recipient address. Replies are matched to their practice email by a random token in the Reply-To address; only the first reply to each practice email is scored.


## Legal-work simulators: Docket, Medical Records, Court E-Filing

Three simulators on the REALeX hub (`/simulators.html`) train the paperwork side of case management. All three run in the browser (progress is saved in that browser) and send scores to the trainer like the other simulators (`Sim.saveResult`). Each shows a reference number (`DKT-…`, `MRR-…`, `ECF-…` / `ENV-…`) that trainees log in the CM course's tool steps.

**⚖️ Docket System** (`/simulators/docket.html`), built from the Virtual Circle docket registry prototype:
- **Docketing Inbox**: notices of electronic filing, mail and emails for one case. For each item, the trainee decides whether it belongs on the court docket (discovery and internal emails don't), then calendars every deadline it triggers with a responsible person and reminders. **Check My Docketing** grades each item and shows the computation for anything wrong.
  - *Harlow v. Tri-County Transit* (federal): answer due after service, opposition to a motion, a hearing, RFAs served by mail, an order counted from its entry date, and a scheduling order.
  - *John Doe v. Apex* (CM course): SOL, the arbitration scheduling order, the amended complaint's service window, RFAs by mail and a motion to compel. These use the course's state method.
- **Court Records**: a federal-style docket report per case (court, case number, judge, nature of suit, parties and counsel, numbered entries), with filters, search, CSV export, new cases and entries. It includes the five cases from the prototype.
- **Firm Calendar**: every deadline, with Verified and Done checks and an `.ics` export.
- **Deadline Calculator**: `simulators/legal-rules.js` (`LR.compute`), a rules library (answer 21 days, opposition 14, discovery 30, FRCP 4(m) 90, appeal 30, expert disclosures 90 days before trial, SOL 2 years, and more) with federal court holidays for 2026–2027.
  - **Federal (FRCP 6):** roll a weekend or holiday forward, then add 3 days for mail service only.
  - **State method (CM course):** add the service days first, then roll once.
  - It unlocks for an assignment after the trainee checks it, so trainees count by hand first.

**🗂 Medical Records Requests** (`/simulators/records.html`): collecting John Doe's records and bills for the demand. The collection opens on today's date, the attorney's date is 29 business days out from it, and the case file moves with the clock so the accident always sits about five months behind today (`?anchor=authored` pins it to the dates on the course's printed documents instead); **same-day receipt** (on by default) brings back what the providers and the client send the same day, so a whole collection can be worked through in one live session.
- **Authorization:** the HIPAA authorization is unsigned and undated; review it against 45 CFR 164.508 and send it for e-signature.
- **Requests:** go to the right department (hospital records vs. billing) for the right dates of service.
- **Business-day clock:** providers respond with acknowledgments, rejections (bad authorization, no records for those dates, psychotherapy notes without a separate authorization), invoices, and silence until someone follows up.
- **Fees:** the training fee cap is $25 + $0.25 per page. The EMS flat fee is over it, so dispute it.
- **Delivered records** reveal new providers (independent anesthesia, post-op radiology) and planted problems: the MRI's wrong DOB, the brain-MRI charge, and a partial chiropractic ledger.
- **Scoring (100 points):** authorization, 21 required record sets logged (including the 2018 and 2021 prior-history records), on time, psychotherapy notes, no unrelated providers, fees, follow-ups, and problems flagged. Data: `simulators/records-data.js`.

**🏛 Court E-Filing** (`/simulators/efiling.html`):
- **Federal, electronic-case-filing style:** event → case → filer → the entry it responds to → main document and typed, described attachments → docket text → a Notice of Electronic Filing.
- **State, e-filing-provider style:** existing or new case → filing code or case type and jurisdiction → parties → lead document and attachments → service contacts → fees and payment account → envelope → clerk accepts or rejects.
- **Filing folder:** the trainee inspects each file and fixes it (OCR, /s/ signature, certificate of service, FRCP 5.2 redaction, splitting a file over 35 MB, removing a password). The system blocks non-PDF, oversized and password-protected uploads.
- **Traps:** a privileged memo, the attorney-only case summary, a superseded complaint and private intake notes must never be filed.
- **Scenarios:** the Harlow opposition (federal), John Doe's First Amended Complaint (state), and opening Santos v. Brightway Grocers (civil cover sheet, summons, $435 unlimited-civil fee, personal service). Data: `simulators/efiling-data.js`.

## 🤝 Got a referral?

The **Got a referral?** button on the home page (a pill in the top navigation) opens a pop-up card. Anyone can use it to refer someone to The Virtual Circle.

**What the form collects**
- The person's full name, email and phone. Optional: location, the role they're interested in, LinkedIn, and why they'd be a good fit.
- Their CV: PDF, DOC or DOCX, up to 10 MB.
- The referrer's name, plus an optional email.
- A consent box: the person agreed to share their details and CV.

**Admins: 🤝 Referrals** (`/referrals.html`, linked from Master Control and the Directory's admin bar) lists every referral. From there you can:
- download the CV;
- set a status (New, Contacted, Interviewing, Hired, Not a fit) and keep a note;
- filter, search and download a CSV;
- delete a referral, which removes its CV too.

**How it's stored and protected**
- Endpoint: `functions/api/referrals.js`.
- Sending is public, protected like the simulators: it only accepts requests from the portal's own pages, it's closed while the site is locked, it has a hidden anti-bot field, and each connection can send `REFERRAL_RATE_LIMIT` referrals per hour (default 5).
- The file's type is checked from its content, not just its name.
- Listing, downloading, updating and deleting are admin-only.
- Data is in D1 `TRAINING_DB`, created on first use: `referrals` holds the details, `referral_files` holds the CV in 1 MB parts (the portal has no file bucket, and a D1 value is capped at 2 MB), and `referral_rate` holds the rate limit.

## 🧭 Blueprint

**`/blueprint.html`** is the Platform Blueprint (formerly the Platform Orientation; `/orientation.html` forwards here): a slide deck made for screen sharing in Google Meet. It shows nothing private: no passwords, access codes or trainee data.

The deck is drawn by **`tvc-blueprint.js`**, the Blueprint engine every Virtual Circle platform shares — the same navy cover band with the numbered contents, the same points / where to find it / tip slide, and the same real-text PDF as every program's blueprint, so they all read as one deck. The page itself is the front door: the standard portal header, the track, and **🧭 Open the blueprint**, which opens the deck over the page. Nothing here opens a deck inside a program or a tool.

It has two tracks, switched at the top of the page:
- **Trainees** (9 slides): what the portal is, registering and the one log in, Virtual Circle Training Hub (Tracks, Request Access, Enter Program, certificates), what's inside a program, REALeX, daily practice (Flash Cards, CASEVINE, My Evaluations), VAult, good habits, and first steps.
- **Trainers & Admins** (9 slides, signed-in admins only: trainees never see this track or its tab): the admin bar, Virtual Circle Training Hub's admin view (topic requests, Switch view), System Management, Trainee Monitoring, program admin, VAult review / referrals / Trainee Evaluations, the Master Control Dashboard & Directory, and a daily checklist.

How to use it:
- In the deck: **← →** (or Page Up / Page Down) change slides, the contents strip jumps to one, and **Esc** closes it.
- **⬇ Download PDF** (signed-in admins only) saves the current track as a PDF, one page per slide. The cover and each page carry the deployed version (the page's ETag) and the date, so it's always made from what's live: nothing to rebuild by hand after a deploy. **Trainees and visitors read the blueprint on screen and have no download** — the PDF is a trainer's, for sharing the deck outside the portal.
- **Numbering:** the cover is the Cover, then the pages are `1 / 8` to `8 / 8` (headed "1 of 8" to "8 of 8"), the same as the page's numbered contents. The cover isn't counted, so nothing says 9.
- Deep links: `?track=admin&slide=3` opens the deck straight on that slide.
- Links to it: **Blueprint** in the main page header and in the admin bar on every main page. Signed-in admins get the admin track.

To change the content, edit `SLIDES` in `blueprint.html` — each slide is the engine's own `{ icon, title, points, where, tip }`, and the page, the deck and the PDF are all made from it. `.github/scripts/blueprint.cjs` checks it in CI: trainees get the Trainees track only, an admin gets both, and each track downloads as a PDF with every slide and the deploy stamp.

### 🔑 Admin accounts and Master Control

One sign-in opens everything: a trainer registers on the Portal as **Admin / Trainer**, the **Master Account** approves it (only it can — `update-status.js`), and they sign in at **Admin Login** with their own username and password. **A trainer is given no Batch ID**: a batch is a group of trainees going through the course together, so approving a trainer leaves it empty and a Batch ID cannot be set on one afterwards either (`update-user.js`). Approving a *trainee* still issues theirs, dated from their start of training. That session opens Virtual Circle Training Hub, every program's admin, REALeX, VAult, RING CIRCLE, Trainee Monitoring, Attendance, Referrals and **Master Control** (users, registrations, program access, logs, Broadcast & Ping) — no second password anywhere.

The one exception is the **site-wide Lock**, which belongs to the master account (username `MASTERLEI`), whose password is the `MASTER_ADMIN_PASSWORD` secret in Cloudflare (it has no row in the users table). Only a session belonging to it may LOCK, and UNLOCK takes that password since a lock leaves nobody with a valid session. A site with no `MASTER_ADMIN_PASSWORD` says so (`503 MASTER_NOT_SET`) at the Admin Login instead of "incorrect password". `.github/scripts/master-control.mjs` checks this in CI.

### 📝 Log-in Approvals, 🙋 Access Requests and Program Access

- **📝 Log-in Approvals** (Master Control's Registrations tab, `core.html#registrations`) lists every registration waiting as a table, oldest first: name, username, type, email, when they registered, training start, then **Approve** / **Reject** (`renderRegistrations()` in `app.js`).
- **🙋 Access Requests** are trainees asking to open a program or tool from Virtual Circle Training Hub's **Request Access**. They show as a table at the top of Virtual Circle Training Hub for an admin, and at the top of Master Control → 🔑 Program Access, reached from the admin menu's **🙋 Access Requests** (with the count waiting), the System Management menu and System Management page (`core.html#access-requests`). **Approve** / **Deny** each; a request left by an account that no longer exists can't be decided, so it offers **Clear** (`CLEAR` in `functions/api/topics.js`).
- **Program Access** has four actions per trainee per program: **Grant** (open it), **Revoke** (close it; they can request it again), **⏸ Suspend** (pause it: they can't open it or ask again, nothing of theirs is removed) and **▶ Restore** (gives back what they had). A suspended row is `Suspended` (was Approved) or `Suspended-Passed` (was Completed — stored as `Passed`, so a trainee who had finished is Completed again once restored). `/api/launch` refuses a suspended program with "Access suspended". Checked by `.github/scripts/program-access.mjs`.
- The **Users** tab's Suspend / **Restore** / Revoke act on the whole account.

### 🗑 Revoking an account takes their record with it

**Master Control → Users & Revoke Access → Revoke** is permanent and leaves nothing of that person's work on the platform: their account, submitted activities and grades, simulator results, calendaring work and evaluations, program access, presence, and the course's own progress and trainer feedback (the `COURSE_KV` keys for their trainee record). **Scores go too** — an average after a revocation is the average of the people still on record, not of a ghost.

**The backup comes first, and the deleting second.** Everything is collected while it is all still there (`functions/_purge.js`), filed as a `.json` and a readable `.csv` into *their records folder* on the Shared Drive — the same `Virtual Circle Training Archives / <program> / …` tree the archive uses (`saveUserRecordsToDrive` in `functions/_drive.js`) — and only then deleted. If the Drive secrets are not set (see **Saving archives to Google Drive**), the Function refuses to delete anything on the first call and hands the whole record back instead; the admin's browser downloads it, and the second call does the deleting. Either way nothing is removed until a copy exists somewhere.

Two things deliberately stay, because they are not the person's work: the **activity log** (the audit trail of who revoked whom, and when) and the **username tombstone** in `deleted_users`, which is what stops a retired username or email being taken again.

`.github/scripts/revoke-purge.mjs` checks all of this in CI, including that everyone else's records are untouched.

### 🧭 The admin bar

Every main page (Virtual Circle Training Hub, Blueprint, Trainee Monitoring, Referrals, System Management) gives a signed-in admin the same top bar, from `PortalNav.adminHtml` in `portal-nav.js`, on one line at 1440px: **Main Portal · Blueprint · System Management · Trainee Monitoring · Attendance · More ▾ · Logout**, where **More** holds Training Decks, Referrals and Switch view (it lights up on those pages, and Switch view comes out as its own pill while the trainee view is on). **Main Portal** opens the public landing page; the Admin dashboard (`core.html`) carries the same button in its own top bar, next to ← Training Index. **System Management** (`system.html`, admins only) is the Master Control of the platform, laid out as a control room (`control-room.css`): a hero band with the one way into 🛡 Master Control (its Dashboard & Directory), then one engineered card per function under three section pills — **Access & People**: Access Management (Log-in Approvals with the waiting count; Access Requests & Program Access, one panel; Users & Accounts; the admin password check) and Referrals; **Platform Health**: AI Usage Monitoring and GitHub, Cloudflare & Version Control (Actions, version history, the Cloudflare dashboard); **Releases & Feedback**: Platform Feedback, Updates & Blueprint (feedback from trainees, Broadcast & Ping, the Platform Blueprint). The pages those cards open (Master Control's panels, Referrals, Trainee Monitoring, `/api/ai-usage`, `/api/admin-password-check`) share the same hero band, section pills and blue-gold framed panels; a new admin destination goes in as a row on its card, not as a new card. **Switch view** shows Virtual Circle Training Hub as a trainee sees it (this tab only); press it again to go back. Trainees get **Home · Blueprint · My Evaluations · Logout** on the Directory (`PortalNav.traineeHtml`). Every link to the landing page (**Main Portal**, **Home**) goes to `/index.html?stay=1`, so a signed-in person reaches it instead of being sent on to the Directory by `functions/_middleware.js`. The sign-in pages link back with **← Go to Main Portal**.

## VAult

**📚 VAult** is its own site (`https://tvc-vault.COURSE_DOMAIN/`), the library of SOPs, videos and know-how for all Virtual Circle VAs. The Portal links to it from the home page, Virtual Circle Training Hub's menu, Orientation and Master Control, all through `/api/launch?tool=kb`.

- **Trainees** open it from the Portal and are signed in with a short-lived signed ticket (their name from their Portal account, plus the internal batch value). There is no second sign-in and no access code. Any signed-in, approved trainee can open it (no program access to request).
- **Admins** are sent to the site's **Admin Portal** tab and type the admin password there, like on every platform.
- The old Portal page (`/kb.html`, `/kb`) redirects to the new site. Its posts, replies, votes and views were imported into the new site (same D1 tables); the old code was removed.

## ☎️ RING CIRCLE

**☎️ RING CIRCLE** is its own site (`https://tvc-ringcircle.COURSE_DOMAIN/`): the training phone (VOIP in the browser) for trainer-led Reception, Calendar and Intake mock calls, and **the home of the 📞 Call Sim** — every program's mock calls are taken on this phone.
- The trainer dials the trainee's desk extension and plays the caller.
- Calls are recorded and graded on the program's Mock Calls Metrics.
- Trainees can also practice with an AI caller.

### 📞 The Call Sim is RING CIRCLE's

Every Call Sim link on the Portal, in a course and in a program opens the training phone, so a mock call is a real
call on a real line instead of a panel in another platform: the phone rings on the line the link names (Reception and
Calendar Management on the Main Line, Intake on the Intake Line), the trainee answers with a headset, uses the phone's own
keys (mute, hold, transfer) and 🔎 Case lookup, and the call is graded on that line's Mock Calls Metrics.

- **The address:** `/simulators/call.html` (and the REALeX hub's 📞 Call Sim card) → `/api/launch?tool=ringchannel&to=calls` → RING CIRCLE's 🎧 Practice, signed in. A link may say which line and which course: `?track=reception|calendar|intake` (or `?line=<the line's name>`, or an older `?flow=calendaring`), `?program=FT|CM|PD|EA`, and `?random=1` / `?mode=graded` for a **graded call** — it rings at once with a caller the trainee doesn't see first (`callsQuery` in `functions/api/launch.js`).
- **Graded calls still count in the course:** RING CIRCLE sends each one to this Portal's `/api/call-results` (server to server, header `X-Gateway-Key` = `AI_GATEWAY_SECRET`, `via: 'ringchannel'`), which keeps it on the trainee's Portal account and in the course's own store, exactly as the CMS's panel did. Standard Training counts a call by its lesson (Reception 4, Calendar Management 5, Intake 6), the other programs by their line. **Set `AI_GATEWAY_SECRET` on RING CIRCLE Worker too** (the same value as here) or its graded calls stay on RING CIRCLE and never reach the course.
- **The CMS's older 📞 Call Sim panel** is still there and still reports its calls (`via: 'cms'`), so nothing already taken is lost; the Portal no longer sends anyone to it.
- Tests: `.github/scripts/calls-route.mjs` (the route and what a link may carry), `.github/scripts/call-results.mjs` (the course's store).

The Portal links to it from Virtual Circle Training Hub's banners, the home page's REALeX, the 🛠 REALeX hub (its 📞 Call Sim card) and Master Control's menu, all through `/api/launch?tool=ringchannel`.

RING CIRCLE has **no sign-in of its own**: everyone opens it from here.
- **Trainees** land on their phone, signed in with the short-lived signed ticket (their name). Any signed-in, approved trainee can open it (no program access to request).
- **🤖 AI calls:** `?to=aicall` lands a trainee on RING CIRCLE's 🎧 Practice (an AI caller rings them), `?to=calls` the same with the Call Sim's line and graded call from the link, and `?to=console` lands a trainer on the console, where **🤖 AI caller** on the dialer sends one to a trainee. The 🛠 REALeX hub links them on the 📞 Call Sim card.
- **🔑 Which AI answers first:** every AI call (the CMS, the programs, the Portal's simulators, and RING CIRCLE, which falls back to `/api/ai-gateway` on its own `ringchannel` line when its own keys run out) uses the Portal's Gemini keys (`GEMINI_API_KEY`, `GEMINI_API_KEY1`, … — add more keys to have more room; one out of credits rests while the next answers). With `AI_RELAY_SECRET` set, the US relay answers first and the keys are its fallback. **Set the Pages variable `AI_PREFER=gemini`** to turn that round: the Gemini keys answer first and the relay is used only when every key has failed (out of credits, or a region Gemini refuses), so the relay's credits last (`functions/_ai-gateway.js`).
- **📚 Case Management handouts:** `/api/launch?tool=kb&to=cmkb` opens VAult on its Case Management collection, where the Case Management Training course's handouts are, one section per day. The course's 📚 VAult link uses it.
- **Admins** land on its console as trainers, under their Portal name, with a ticket `{ r: 'a', n: name }`. RING CIRCLE is the only place an admin ticket signs anyone in (`ADMIN_TICKET_TOOLS` in `functions/api/launch.js`); every other platform still asks admins for the admin password.
- **Checking tickets:** RING CIRCLE checks them with `PORTAL_SSO_SECRET` if it has the secret; otherwise it asks this Portal's `/api/verify-ticket` (which returns the admin's name), like the CMS. Each ticket works there only once.

## 🕘 Attendance (admin, hidden)

**Hidden now that the bootcamp is self-paced.** Attendance was built around live sessions per batch, so its entry points are gone from Master Control, the admin bar, the Directory, Progress & Feedback and the Blueprint. The page and its API are kept unchanged (open `/attendance.html` directly; `attendance-days.mjs` still checks the backend), and the Google Sheet sync below still works if it was set up. What follows describes it as it was.

**Admin → 🕘 Attendance** (`/attendance.html`; linked from Master Control and the Directory's admin bar) is every program's attendance, batch by batch, and **the one place it is taken**. The courses used to carry their own **Admin → 🕘 Attendance** tab (`js/attendance.js`); that tab has been removed from every course repo (Foundational-Training, EA-PA-TRAINING, Case-Management-Training, propertydamageclaimstraining), so attendance is taken here and nowhere else. The courses still record the automatic Time In (their Worker's `/api/checkin`), and the Google Sheet still syncs both ways.

- **A tab per program**, then a day: today's date in Eastern time (EST, or EDT in summer), ◀ ▶ through the training days, or any date.
- **Each batch** lists its approved, active trainees. Each row has:
  - **Name**;
  - **Training**: the batch's training, as the course picks it. For Foundational, that's the latest lesson opened for the batch (its Open Lessons), else the orientation. For the other courses, it's the day most of the batch is on. It can be changed for the batch or for one trainee;
  - **Time In / Time Out** (Eastern time, typed or ⏱ Now). **Time In fills in on its own:** each course's Worker records it the first time a trainee opens the course that day (`/api/checkin`). It shows marked "auto" until a trainer sets one, and it's saved into the day when a trainer tags that trainee;
  - **Status**, from the attendance sheet's dropdown in its colors. **✓ Mark the rest Present** tags everyone not yet tagged;
  - **Notes**.

  The batch's **Day N** counts its days already logged.
- **Saving:** it saves as you go. The API re-reads the day and writes only the rows changed on screen, so trainers here and in the courses don't overwrite each other. Each row saved here records who saved it (`by`). Preview deployments don't save, since they share the live course data.
- **📊 Summary** per batch (each trainee's count of every status, the last 10 days as colored squares), and **⬇ CSV** for a day or a batch's history.
- **API:** `functions/api/attendance.js` (admin-only), with the shared rules in `functions/_attendance.js`. Records are `<course prefix>attendance:<batch key>:<YYYY-MM-DD>` in the courses' KV (`COURSE_KV`); the automatic Time Ins are `<course prefix>checkin:<YYYY-MM-DD>:<trainee id>` (each trainee's own key, with the time in its KV metadata so one list reads a whole day; kept 40 days). The Training list is each course's lessons, kept in `PROGRAMS` in `functions/_attendance.js`; update it when a course's lessons change. Medsum & Demand has none listed yet, so its Training is free text.

### The attendance Google Sheet

The attendance Google Sheet (linked from the page) gets a **Platform Attendance** tab that stays in step with the platform both ways: every program, one row per trainee per day, newest first, with the status dropdown and colors.

- **Platform → sheet:** `attendance-sync.gs` runs in the sheet (Apps Script). Every 15 minutes it reads `/api/attendance-feed` (`functions/api/attendance-feed.js`: the last 14 days of every program, automatic Time Ins included) with a key, adds new rows and updates changed ones. A row changes only when the platform has a newer update for it. Older days stay in the sheet.
- **Sheet → platform:** an edit to Training, Time In, Time Out, Status or Notes is sent straight away (an installable on-edit trigger → `POST /api/attendance-feed`), and changes only those fields of that trainee's day, recording `by: sheet:<editor>`. A time can be typed as 8:05 AM or 08:05. If an edit can't be sent, the row's **Sync note** says why and the edit stays in the sheet until that day changes on the platform. Date, Day, Program, Batch and Name come from the platform.
- **Set up (once):**
  1. In Cloudflare Pages → this project → **Settings → Variables and Secrets** (Production), add `ATTENDANCE_FEED_KEY` as a secret: a long random string. Redeploy. Until it's set, the feed is off.
  2. In the sheet: **Extensions → Apps Script**. Replace what's there with `attendance-sync.gs` (the page's **📋 Copy the sheet script** button copies it) and save.
  3. Reload the sheet. In the **🕘 Platform Attendance** menu, choose **Set up (feed key)…**, paste the key, and allow the permissions Google asks for. It syncs straight away, then every 15 minutes, and sends edits as they're made. **Sync now** syncs any time; **Turn off auto-sync** stops both directions.
- Each sync reads the courses' KV: per program, a list of its attendance keys and one of its automatic Time Ins, plus one read per batch per day in the window. The feed key can also write attendance (the sheet's edits), so keep it to the sheet.

## Trainee Progress & Feedback (admin)

**Admin → 📊 Progress & Feedback** (`/progress.html`, also linked from Master Control) is the central record of every trainee's training.

**A tab per program:** Standard Foundational Training, EA / PA Training, CM Training, PD Claims Training, Medsum & Demand Training and Lien Negotiator Training. Each tab loads only its own program, so one request's KV reads go to one program.

**👤 Trainees**, one list sorted by name (count, average completion, last activity). For each trainee:
- status and days completed;
- Knowledge Check, practice (Skill Builder / Practice Lab) and random-task averages;
- the trainer's feedback: how many days were sent, drafts still to review, and the latest rating;
- the feedback they sent about the training (count and average stars);
- simulator practice and graded activities from this portal;
- when they were last active.

Click a trainee for everything on record: the day-by-day grid, every day's trainer feedback (rating, summary, strengths, areas to build, next focus, sent/read status and the private trainer note), their own feedback, simulator runs and portal activities with the grader's comments. Filter by status, sort (including "furthest behind" and "feedback drafts to review"), search, and **⬇ CSV** for the program.

**📦 Archived**: the button that archived a batch is gone (there are no batches to finish), but groups archived before stay at the bottom of the tab as **📦 Archived group**: **Open** shows the snapshot (D1 `progress_archive`), **↩ Restore** makes it active again here and in the course. Archived trainees' trainer feedback isn't re-read from KV, so they don't use the read budget.
- Pages preview deployments share the live bindings, so archiving is turned off on them.

**💬 Feedback from trainees**: what trainees sent about the program (star ratings by area and comments; anonymous ones stay anonymous), with average ratings by area, filters by day and status, search and CSV.

### Saving archives to Google Drive

With these set, a revoked trainee's records (and **☁ Save to Drive** on an archived group) are saved (a CSV report and the full JSON) to `Virtual Circle Training Archives / <Program> / …` on a Shared Drive. **☁ Save to Drive** saves a group archived before Drive was set up, or retries one that failed. A Drive problem never stops the archive itself.

1. In Google Cloud (any project): **IAM & Admin → Service Accounts → Create**, then **Keys → Add key → JSON**. Enable the **Google Drive API** for the project.
2. In Google Drive, use a **Shared Drive** (service accounts have no storage, so a folder in someone's My Drive won't work). Add the service account's email as a member with **Content manager**.
3. In Cloudflare Pages → this project → **Settings → Variables and Secrets** (Production), add as secrets:
   - `GDRIVE_SA_EMAIL`: the `client_email` from the JSON key
   - `GDRIVE_SA_KEY`: the `private_key` from the JSON key (the whole `-----BEGIN PRIVATE KEY-----…` value)
   - `GDRIVE_ARCHIVE_FOLDER`: the Shared Drive's id (or a folder in it), the last part of its URL
4. Redeploy. The page shows **☁ Save to Drive** on archived groups once Drive is set up.

### 📂 The trainee's Backup Drive (graded, built in their own Google Drive)

The Case Management course's **Backup Drive** (Case-Management-Training `js/cm-drive.js` and `/api/drive` in its `worker.js`), on the Portal for every program: the same folder structure, the same grading, the same Google set-up and the **same secret names**. Page: `/simulators/drive.html` (`simulators/drive.js`; a card on the REALeX hub; a course links it as `/simulators/drive.html?program=CM`). Server: `functions/api/drive.js`.

1. **Connect** their own Google account once (a personal Gmail address is fine). The Portal asks Google for **`drive.file` only**: it can see and change the folders and files it makes and nothing else in their Drive.
2. **Lay the structure out themselves.** Nothing is prefilled: they add each folder, name it, nest it and put it in order.
3. **Submit it, and it is graded automatically** against the firm's standard folder by folder: what is missing, what is spelled differently, what they invented and what is out of order, each with the rule behind that folder. A layout that is right is then **made in their Drive** (`Virtual Circle Case Backups / …`). The score and the attempts are kept.
4. **Keep it.** **↻ Check my drive** names any folder someone deleted; **🔁 Put the missing folders back** makes them again.

- **Automated scoring:** every graded setup is saved as the **Backup Drive Setup** simulator result (`simulator_results`, as every simulator), so it shows with the trainee's other scores; opened from a course (`?program=CM|FT|PD|EA`), it also goes to that course's own store (`<prefix>simresults:<course trainee id>`), the same way the other Portal simulators reach a course.
- **The standard lives in one place:** `FOLDER_STANDARD`, `FOLDER_WHY` and `DRIVE_HOMES` in `functions/api/drive.js`, copied unchanged from the CM course's Worker (16 folders: `01 Clients`, the client folder `Doe-John` with its nine case folders in the order the case runs, `02 Firm Administration`, `03 Templates`, `04 Closed Files`). The page draws the structure from what the server sends and never carries a copy; the test fails if it starts to. If the CM course's structure changes, change it here too.
- **What a trainer sees:** the same page, signed in as an admin: every trainee's drive — Google account, score, attempts, when it was built, the last check, missing folders and documents filed — with the problems to fix on each attempt, and **↻ Check now** (on the trainee's own access, read-only). A trainer can read a trainee's drive and change nothing.
- **Where it is kept:** `drive_backups` in `TRAINING_DB` (made on first use), one row per trainee: the Google account's email, the folder ids, the graded setup and its attempts, the documents saved. The refresh and access tokens are sealed with AES-GCM under a key derived from `SESSION_SECRET` and never leave the Function. **Disconnect** gives the access back to Google and drops the link; the folders already in their Drive stay, and the grade is kept.
- **Filed documents:** `PortalDrive.saveFiled(<course folder id>, name, bytes)` on the page (and `action: 'put'` on `/api/drive`) keeps a document in its folder (`intake`, `police`, `medical`, `bills`, `insurance`, `liens`, `settlement`, `property`, `litigation`), as the CM course does for what it files in the CMS.
- **Setting it up (an admin, once) — the same as the CM course:** in Cloudflare Pages → this project → **Settings → Variables and Secrets**, add `GOOGLE_CLIENT_ID` (a plain variable) and `GOOGLE_CLIENT_SECRET` (a secret). In that Google Cloud project: the **Google Drive API** is on, the `…/auth/drive.file` scope is on the OAuth consent screen, and **this site's address is among the OAuth client's Authorized JavaScript origins** (`https://<your-portal-address>` and any custom domain). The CM course's OAuth client can be reused as it is, with the Portal's origin added. `SESSION_SECRET` is already set. Until both are set, the page says the Backup Drive isn't switched on and nothing else is blocked. (This is separate from the service account above, `GDRIVE_SA_*`, which only writes archives to the Shared Drive.)
- **Test:** `.github/scripts/drive-backup.mjs` (no browser, Google stood in for), in Checks.

Where the records come from:
- The programs keep their own trainees and sign-in. The portal reads their records from the course Workers' KV namespace through the `COURSE_KV` binding in `wrangler.toml`, which is this platform's own namespace (the course Workers that write to it must use the same one: none do yet). EA/PA keys have no prefix (`trainee:*`, `feedback:*`, `tfeedback:*`); CM course keys start with `cm:`, PD Claims Training keys with `pd:`, Medsum & Demand Training keys with `md:`, Lien Negotiator Training keys (the LienNegotiatorTraining repo, `https://liennegotiatortraining.COURSE_DOMAIN/`) with `ln:`, Standard Foundational Training keys with `ft:`.
- Sim results (`simulator_results`), portal activities (`submissions`) and archive snapshots (`progress_archive`) are in this portal's D1 database.
- Sim and activity records are matched to trainees by name, because the programs have separate sign-ins.

The API (`/api/program-progress`) is admin-only. It writes only to restore archived groups; feedback is written and marked reviewed in each course. It stays under Workers KV's 1,000-operations-per-request limit and says so on the page if a very large program doesn't fit. To add a program, add it to `PROGRAMS` in `functions/api/program-progress.js` with its key prefix, number of days and course address, and to `PROGRAM_ORDER` in `progress-records.js`.

## 🎨 The standard page style

Every page loads `theme.css` last, and that file is what makes a page look like
the portal. A new page needs nothing but the stylesheet: the look below is the
default, not something to opt into.

**Phones.** Every page has the `width=device-width` viewport tag and its own
narrow-screen rules. Behind those, `theme.css` carries a no-specificity safety
net for screens up to 760px (pictures and frames shrink to fit, long words and
email addresses wrap, the phone's own text boost is off), and `portal-nav.js`
puts any table wider than the screen into a sideways-scrolling `.pn-scroll`
box, including tables drawn after the page loads. A new page gets all of this
by loading `theme.css` and `portal-nav.js`.

**The backdrop.** No photographs: every page sits on the design system's own
background (theme.css): light yellow with a lilac glow top-right and a gold glow
bottom-left. A page whose body copy is white adds `class="portal-bg-dark"` to its
`<body>` for the deep-blue version instead (Progress and Flashcards do).

**The panels.** Cards are solid white with a lilac hairline (`--tvc-line`),
16px corners (`--r-lg`) and a soft navy-tinted shadow (`--sh-1`, `--sh-2` on
hover) — `.sim-card`, `.topic-card`, `.pdf-card`, `.dash-card`,
`.stat-card-v2`, `.admin-tile`, the Master Control pane. Use one of those classes
and the page is right automatically; a new panel of your own uses the tokens at
the top of theme.css (`--tvc-*` colours, `--r-*` radii, `--sh-*` shadows).

**The palette.** Four brand colours, each with one job, all defined once as
`--tvc-*` tokens at the top of `theme.css` (a page's own CSS uses
`var(--tvc-…, #fallback)`, never a new hex):

- **Blue** is the base. Deep navy ink `--tvc-ink` `#0f1b4d` is body text and the
  top bars (`--tvc-grad-chrome`) and heroes (`--tvc-grad-hero`); `--tvc-navy`
  `#182a7a` is headings; `--tvc-blue` `#2545d3` is links and primary buttons
  (white on it is 7.3:1).
- **Gold** `--tvc-gold` `#f5b915` is the accent: the one action that matters on a
  screen, the current nav pill, the rule under every bar (`--tvc-grad-rule`). Ink
  is the label on gold, never white. As text on navy use `--tvc-gold-text`
  `#ffd24d`; as a line on a light surface, `--tvc-gold-deep` `#b98100`.
- **Light purple** `--tvc-lilac` `#b8a5ff` is for outlines, focus rings and
  accents on blue; `--tvc-lilac-soft` / `--tvc-lilac-50` are soft fills. Purple
  as text on white is `--tvc-purple` `#5b3fc4` (7.1:1).
- **Light yellow** is the page: `--tvc-cream` `#fffcf0`, with `--tvc-butter`
  `#fff6cf` for notices.
- Neutrals are navy-tinted, not grey: muted text `--tvc-muted` `#434d74`
  (8.6:1 on white), hairlines `--tvc-line` `#e2dcf7`. On a dark surface "muted"
  means *lighter* (`#d6dcff`, `#e4e9ff`).

Every text pairing clears WCAG AA, most clear AAA.

**Type.** **Outfit** for display (headings, numbers, the names on the bars,
`--font-display`), **Plus Jakarta Sans** for body and UI (`--font-body`), and
**IBM Plex Mono** only for code-like data such as case numbers
(`--font-mono`), all from Google Fonts. The sizes are the `--fs-*` scale. The
Google-look simulator screens (Gmail, Calendar, Meet) keep Roboto inside them.

**Icons.** No emoji in the chrome: headings, nav pills, buttons and tiles use
one set of line icons (24px grid, 1.75 stroke, round ends, drawn in the text's
own colour). `PortalNav.icon('home')` in `portal-nav.js` returns one as an
`<svg class="tvc-ico">`, and `theme.css` sizes `.tvc-ico` to the text around it;
static pages carry the same paths inline. Emoji inside lesson content and
simulator messages are content, and stay.

## 📉 Server requests (every Virtual Circle site shares one monthly allowance)

Every request that runs a Pages Function counts toward the Cloudflare account's monthly requests, shared by every Virtual Circle site (the courses, the CMS, this portal, RING CIRCLE, VAult): 10 million a billing month on the Workers Paid plan, then charged. So open pages ask sparingly:

| What | How often | Before |
|---|---|---|
| The lock and pause, the alert and new pings: **one** request, `/api/live` (`functions/api/live.js`, `pollLive` in `portal.js`) | every 20 s; 60 s in a background tab; at once when the tab comes back | three requests (`/api/site-state`, `/api/alert`, `/api/pings`) every 3 s |
| Heartbeat (`app.js`; the server allows 150 s between beats) | every 30 s, and when the tab comes back | every 2 s |
| Progress and the leaderboard | once a minute, only on a page that shows them, only while it's in view | every 15 s on every signed-in page |

About 98 requests a minute per signed-in tab became about 5. Pings are read from where the last one left off, so a slower check misses none. `/api/site-state`, `/api/alert` and `/api/pings` still answer on their own (Master Control uses them right after a change).

## ⚙ Settings (Cloudflare Pages: Settings → Variables and Secrets)

Every variable the Functions read, in one table. Secrets are marked 🔒. Anything not set uses the default shown; the
code's defaults are what is in effect, whatever the dashboard shows. Bindings (`DB`, `TRAINING_DB`, `COURSE_KV`) are in
`wrangler.toml`.

Not settings: `ASSETS` is the Pages site's own files (Cloudflare provides it). `TRAINING_TRAINING_DB` is read by nothing: it
was a misspelling of `TRAINING_DB` in `functions/api/announcement.js`, since fixed, so a `TRAINING_TRAINING_DB` binding
left in the dashboard does nothing and can be removed.

| Variable | What it does | Default |
|---|---|---|
| 🔒 `SESSION_SECRET` | Signs every Portal session cookie. Without it nobody can sign in. Changing it signs everyone out. | (required) |
| 🔒 `MASTER_ADMIN_PASSWORD` | The Master Account's password. (`MASTERLEI` is that account's **username**, not its password; the password is only this secret.) | (none: the Master Account can't sign in) |
| 🔒 `PORTAL_SSO_SECRET` | Signs the program / tool sign-in tickets (`/api/launch`); the same value on every program Worker. | (none: programs can't be opened signed in) |
| `GOOGLE_CLIENT_ID`, 🔒 `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_DOMAIN` | The @example.com Google sign-in rule (see the top of this file). | off |
| 🔒 `AI_GATEWAY_SECRET` | The key the CMS and the program Workers send to `/api/ai-gateway`. | (gateway answers 501) |
| 🔒 `ANTHROPIC_API_KEY` | Claude answers text calls first when set; Gemini is the fallback. | off |
| `CLAUDE_CHAT_MODEL` / `CLAUDE_GRADING_MODEL` | Claude models for practice chats / for reviews and grading. | `claude-haiku-5-5` / `claude-sonnet-5-5` |
| 🔒 `GEMINI_API_KEY`, `GEMINI_API_KEY1`, `GEMINI_API_KEY2`, … | The Gemini key pool; each request starts on the next key. | (none) |
| `GEMINI_MODEL` | Tried first for the AI review of a submission, before the built-in Flash list. | (the built-in list) |
| 🔒 `AI_RELAY_SECRET`, `AI_RELAY_URL` | The US relay for Gemini (regions Gemini refuses). | off; the EA/PA Worker's `/api/ai-relay` |
| `AI_PREFER` | `gemini`: the Portal's own keys before the relay. | relay first |
| `AI_DAILY_CALLS` / `AI_DAILY_TOKENS` | The whole platform's AI budget per day. | 4000 / 3,000,000 |
| `AI_MINUTE_CALLS` | AI calls per minute, platform-wide. | 60 |
| `AI_USER_10MIN` | AI calls per person per 10 minutes. | 150 |
| `AI_MODULE_SHARE` | The most of the day one call flow (CMS, calendaring, …) may take once the day is under way. | 0.5 |
| `AI_REVIEW_RESERVE` | The last share of the day kept for AI reviews and grading done by the server (not open to browser requests). | 0.1 (max 0.5) |
| `AI_LIVE_COST` | What one live voice call counts as, in requests. | 25 |
| `AI_REVIEW_RETRY_MS` | The pause between AI-review retries (the tests set it short). | built-in back-off |
| `FT_URL` | Standard Foundational Training's Worker (it used to receive a copy of each calendaring scorecard; the scorecards were removed, so nothing is sent now). | `https://foundational-training.COURSE_DOMAIN` |
| 🔒 `GDRIVE_SA_EMAIL`, 🔒 `GDRIVE_SA_KEY`, `GDRIVE_ARCHIVE_FOLDER` | Google Drive service account for archives, revoked trainees' records and the Backup Drive. | off |
| 🔒 `POSTMARK_SERVER_TOKEN`, `EMAIL_FROM` | Outgoing practice email (Email Replies). | off |
| 🔒 `EMAIL_INBOUND_SECRET`, `EMAIL_INBOUND_ADDRESS` | Incoming practice email. | off |
| `EMAIL_DAILY_PER_ADDRESS` | Practice emails per address per day. | 5 |
| 🔒 `ATTENDANCE_FEED_KEY` | The key the attendance Google Sheet's script sends. | (feed off) |
| `SIM_RATE_LIMIT` | Simulator requests per IP per 10 minutes. | 400 |
| `REFERRAL_RATE_LIMIT` | Referrals per IP per hour. | 5 |

## Checks and uptime alerts (GitHub Actions)

**Checks** (`.github/workflows/checks.yml`) runs on every pull request and every push to `main`. A red status means something is broken, and the log says what:
- **Syntax, files and build:**
  - every JavaScript file and inline `<script>` must parse;
  - every local file a page loads must exist;
  - JSON must be valid;
  - the Pages Functions must build (nothing is deployed).
- **Server requests** (`.github/scripts/requests.cjs`): a signed-in page asks `/api/live` once on load and every 20 s, never `/api/site-state`, `/api/alert` or `/api/pings` on their own; a heartbeat every 30 s; progress once a minute; nothing in a background tab and both at once on coming back; the lock screen, the alert and a new ping from `/api/live` are shown, and the next check asks for pings since the last one; signed out, no pings are asked.
- **Smoke test in a browser:** opens every portal page and simulator at desktop and phone width (API calls answered with empty data). It fails on any page error or a page that scrolls sideways on a phone. New simulator pages go in `PAGES` in `.github/scripts/smoke.cjs`.

**Uptime** (`.github/workflows/uptime.yml`) checks every 30 minutes (at :07 and :37):
- the live portal, including its database (`/api/site-state`) and the Docket simulator;
- the CM, EA/PA, PD Claims, Medsum & Demand and Lien Negotiator courses;
- the CMS, including its database (`/api/state`).

Each failing check is retried once after 20 seconds.
- **When a site is down,** it opens an issue labelled **site-down** with a table of what failed, or adds a comment if one is already open. GitHub notifies everyone watching this repository: watch it with **Watch → All activity** or **Custom → Issues** to get the emails.
- **When everything passes again,** it closes the issue.
- **To run it now:** Actions → Uptime → Run workflow.
- **To add or change a site:** edit `.github/scripts/uptime.mjs`.

GitHub pauses scheduled workflows after 60 days without a commit to the repository. The Actions tab shows a button to turn it back on.

To run the checks locally: `node .github/scripts/check-site.mjs`, `node .github/scripts/smoke.cjs`, `node .github/scripts/requests.cjs` (need Playwright), `node .github/scripts/uptime.mjs`.

`_redirects` keeps `wrangler.toml`, the Markdown files, `topics_seed.sql`, `.github/` and the Functions source off the published site.
