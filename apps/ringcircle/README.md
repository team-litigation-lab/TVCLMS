# Virtual Circle RING CIRCLE

> A standalone platform of **The Virtual Circle VA Bootcamp**. To stand it up on a fresh Cloudflare account, follow **[SETUP.md](SETUP.md)**.

A training phone (VOIP) for the **Receptionist** and **Intake** mock calls in the Virtual Circle VA Bootcamp, and the home of the **📞 Call Sim**: every program's mock calls are taken on this phone (see *On the Virtual Circle Portal*).

**Every call is with an AI caller.** RING CIRCLE has no calls between people: the AI plays the caller out loud (Gemini Live), and the trainee answers and handles the call like a real one:

- greets the caller, verifies them, looks the case up;
- uses **Hold** (the AI is told it's on hold) and **Transfer** (to the firm's extensions; someone the call says is out doesn't pick up);
- takes the message or intake note.

A call starts one of two ways: the trainee takes one on **🎧 Practice**, or a trainer **sends an AI caller** to their phone. The call is recorded on the trainee's phone, and the AI **grades** it from the recording on the program's **Mock Calls Metrics** for its line: Reception, Calendar Management or Intake. The trainee reads the scorecard in **🗂 Call Logs**; a trainer can review it and send their own grade, and **📋 Graded Calls** shows every trainee's grades, with a CSV export. Graded scores are sent to the trainee's course on the Portal.

Everything runs in the browser; there are no phone numbers and no phone bills. It's a Cloudflare Worker with two Durable Objects: the **Switchboard** (the database, and each open phone's WebSocket: who's on, ✋ asking for a call, a trainer's AI callers ringing a phone, a grade landing) and the **Grader** (the queue of calls to grade). The AI caller's voice goes straight from Google's Gemini Live to the trainee's browser with a single-use token; there is no WebRTC and no TURN relay.

## On the Virtual Circle Portal

RING CIRCLE opens from the **Virtual Circle Portal** (the **tvclms** Worker, at the address in the `PORTAL_URL` variable), like 🗂 CASEVINE and 📚 VAult: **☎ RING CIRCLE** is on 🎓 Training Hub, on the home page's 🛠 REALeX, on **🛠 REALeX**, and in the admin menu. Each opens `/api/launch?tool=ringcircle`.

There's **no sign-in form**: everyone comes in from the Portal, signed in there.

- **Trainees** land on their phone, signed in as their Portal name and batch (the same `name--batch` id as every Virtual Circle platform). The Portal sends them with a signed ticket that's good for 5 minutes (`?ticket=…`).
- **Administrators** land on **🛡 Admin → 🤖 AI calls**, as trainers, under their Portal name. The Portal makes these admin tickets for RING CIRCLE only; the other platforms still ask admins for their password.
- **Each ticket works once** (the Switchboard keeps the used ones until they expire), and it leaves the address bar at once, so a link from history or another browser is no use.
- **The ticket check:** with `PORTAL_SSO_SECRET` set on this Worker (the same value as the Portal's), RING CIRCLE checks the ticket itself. Without it, it asks the Portal (`POST /api/verify-ticket`), as CASEVINE does, so it works with no secret to copy. `PORTAL_URL` is the Portal it asks (the tvclms Worker; blank = no Portal connected).
- **📞 The Call Sim is RING CIRCLE's.** Every Call Sim link on the Portal, in a course and in a program opens this phone, so a mock call is a real call on a real line instead of a panel in another platform: the Portal's `/simulators/call.html` and its 🛠 REALeX card go through `/api/launch?tool=ringcircle&to=calls` and land on **🎧 Practice**, signed in. The link may say which line and which course, and RING CIRCLE opens on it:
  - `?track=reception|calendar|intake` (an older `?flow=calendaring` and `?line=Reception Mock Calls` are read too) → 🎧 Practice opens on that line;
  - `?program=FT|CM|PD|EA` → the course the call counts in;
  - `?graded=1` → a **graded call** rings at once, with a caller the trainee doesn't see first (the same as 🎲 Surprise me), graded on the line's Mock Calls Metrics.
  These leave the address bar with the ticket (`public/js/app.js` `fromPortal`, `App.callLink`).
- **💬 The Client Messaging Sim is RING CIRCLE's.** The texting the firm does with its own clients, and the Portal's 💬 Client Messaging card: a client (or someone saying they are one) texts the firm's number first and the trainee answers it from the file in their program's role — a client who lost an appointment card, a "cousin" who isn't on the file, an unknown number, a client in danger, storage fees at the body shop, an offer they want you to decide, a mediation time. No automation is on these threads at all; everything else is the Automated Messaging engine (the firm's texting policy, 🔎 Case lookup, the Client Messaging Metrics, the AI client). Trainees take a thread on **🗂 Call Logs & Scenario Picker → 💬 Client Messaging**; trainers see every trainee's threads on **🛡 Admin → 💬 Client Messaging**. A Portal link opens one straight away:
  - `?messages=1` → 💬 Client Messaging (`#/logs/clientmessaging`);
  - `&program=reception|intake|cm|md|pd|ea` → the program tab the link opens on (its threads first in the picker; `MESSAGE_ROLES` in `src/messaging.js`), which also decides the course a graded thread counts in (`ROLE_PROGRAM`: reception and intake → FT);
  - `&thread=<id>` → that thread opens at once (`rc_apptcard`, `in_unknown`, `cm_cousin`, `cm_danger`, `pd_storage`, `md_offer`, `ea_mediation`: `CLIENT_THREADS`; anything else is ignored); `&mode=graded` (or `&graded=1`) → a **graded thread**, counted on the course's **Client Messaging** line.
  **On the Portal side**: **💬 Client Messaging** on 🛠 REALeX opens `/api/launch?tool=ringcircle&to=messages`, which passes on only `?program=`, `?thread=` and `?mode=graded` (`messagesQuery` in the portal's `functions/api/launch.js`).
- **💬 The Automated Messaging Sim is RING CIRCLE's too.** The texting half of the training phone, joined to the Portal's 💬 messaging Sim: the firm's automation texts a client (an appointment reminder, the intake auto-responder, a records chaser, a settlement-check notice), the client texts back, and the trainee answers the thread under the firm's texting policy. The automation keeps sending on its own schedule whether or not the trainee has replied, which is what makes it automated messaging and not a chat. Trainees take a thread on **🗂 Call Logs & Scenario Picker → 💬 Automated Messaging**; trainers see every trainee's threads on **🛡 Admin → 🤖 Automated Messaging**. A Portal link opens one straight away, reading the parameters the Portal's messaging links already use:
  - `?messaging=1` → 💬 Automated Messaging (`#/logs/messaging`);
  - `&thread=<id>` → that thread opens at once (`am_reminder`, `am_intake`, `am_records`, `am_settlement`: `THREADS` in `src/messaging.js`; anything else is ignored);
  - `&program=FT|CM|PD|EA|MD` → the course the thread counts in; `&mode=graded` (or `&graded=1`) → a **graded thread**.
  These leave the address bar with the ticket, like a Call Sim link (`App.msgLink` in `public/js/app.js`). A thread is scored when it is closed, on the **Client Messaging Metrics** (seven metrics: verification, policy and confidentiality, accuracy, responsiveness to the automation, tone, resolution and next step, escalation and logging — `MSG_RUBRIC`), with its own checklist, and the client's replies come from the same Gemini key pool as the AI callers. The threads are kept apart from the calls (their own `msgs` table), so a thread is never a call in the Call Logs, in 📋 Graded calls or in Trainee Monitoring.
  **On the Portal side** it has its own landing and card (in the portal): **🤖 Automated Messaging** on 🛠 REALeX opens `/api/launch?tool=ringcircle&to=automessages`, which reads `?thread=`, `?program=` and `?mode=graded` and passes on only those (`autoMessagesQuery` in `functions/api/launch.js`; `to=messages` is 💬 Client Messaging, above). A course or program link can name a thread the same way.
- **📊 Graded threads count in the trainee's course as messaging conversations.** A graded thread goes to the Portal the way a graded call does: the same `POST <PORTAL_URL>/api/call-results` with **`kind: 'message'`**, which the Portal files as its Client Messaging simulator on the thread's own course line — **Client Messaging** for a thread a client started, **Automated Messaging** for the automation's (`lineOfThread` in `src/messaging.js`, `reportMsgThread` in `src/switchboard.js`). It needs the same `AI_GATEWAY_SECRET`; without it the score stays on RING CIRCLE, as a call's does. Practice threads are the trainee's own and are never sent.
- **📊 Graded calls count in the trainee's course.** When the trainee has a score they can see — the AI graded their practice call, or the trainer sent the review — RING CIRCLE sends the call to the Portal, server to server: `POST <PORTAL_URL>/api/call-results`, header `X-Gateway-Key` = **`AI_GATEWAY_SECRET`** (the Portal's shared gateway secret; `src/portal.js` `reportGradedCall`, `src/switchboard.js` `reportCall`). The Portal keeps it on the trainee's Portal account and in the course's own store, so the course shows it on their progress: Standard Training counts a call by its lesson (Reception 4, Calendar Management 5, Intake 6), the other programs by CASEVINE line of the call played (`courseCall` in `src/scenarios.js`). Each call is sent once per score, never for a trainer's own practice, and if the secret isn't set here (or the Portal can't be reached) the call simply stays on RING CIRCLE — why is kept on the call record. (`/api/stats` still reports whether it's configured, as `setup.courseResults`.)
- **Opening RING CIRCLE's own link**, or signing out, shows **🏠 Open RING CIRCLE from the Virtual Circle Portal** with a button there. Trainers get **🏠 Main Portal**, the last button on the top bar, back to the Portal's Training Hub.
- **If the Portal is down**, *Trainer: is the Portal down?* (folded away on that page) opens 🛡 Admin with the trainer passphrase (`ADMIN_PASSPHRASE`). Trainees wait for the Portal.

## As an app (its own window)

RING CIRCLE installs as an app from Chrome or Edge: its own window with no browser bars, its own icon, and an entry in the Start menu, Dock or taskbar. It's still the same site underneath, so updates arrive by themselves.
- **⬇ Install** in the top bar (or on the "Open RING CIRCLE from the Virtual Circle Portal" page), or the browser menu (⋮) → **Install RING CIRCLE** (Edge: **Apps → Install this site as an app**).
- **Opening it** goes straight in while the sign-in lasts: until 8 hours with no activity, for trainees and trainers alike (closing the tab or the browser doesn't sign anyone out; an open page keeps it going, `src/auth.js`, `public/js/api.js`). Log out, or a trainer archiving the trainee, still ends it at once. After that, **Go to the Virtual Circle Portal** opens the Portal in the app window, and opening RING CIRCLE there comes back signed in.
- The files: `public/manifest.webmanifest`, `public/sw.js` (no offline caching, since calls need the network; just a "you're offline" page) and `public/icons/`.

## 🧭 The screens: what the top bar opens

The top bar is short on purpose: the phone is the trainee's main screen, and the trainer's is 🛡 Admin.

**Trainer view**

| Button | What it opens |
|---|---|
| 🛡 **Admin** | **🤖 AI calls** (first, and where a trainer lands: ☎ *Who's on* with 🤖 Send per trainee, **🎭 Send AI callers…**, the AI calls ringing, on the line and ended, 👂 Follow and ⏹, and **🎧 Try one yourself**: the trainer takes a practice call the way a trainee does), **📋 Graded Calls**, **🗂 Call Logs** (every call, its recording and its scorecard; **🧹 Clear this batch's call logs** deletes the logs and recordings of the batch picked in the batch filter, and no other batch's), **📊 Trainee Monitoring**, **🎭 Scenario Picker** (every call by line and level: **🤖 Send to trainees** and **🎧 Try it**; ＋ Write a new call writes your own), **💬 Client Messaging**, **🤖 Automated Messaging**, and **⚙️ Setup** (today's numbers, the grading settings and the audio check). A trainer has no separate 🗂 Call Logs & Scenario Picker button: those tabs are here, and an old `#/logs/…` address opens the same tab under 🛡 Admin. |
| 🏠 **Main Portal** | Back to the Virtual Circle Portal's Training Hub. |

**Trainee view**

| Button | What it opens |
|---|---|
| ☎ **Console** | **☎ Their phone**: their line, the screen, **● Available / ◌ Away**, **✋ Ask for a call · 🔔 Alert me · 🎭 Practice**, then **🔎 Case lookup · 📝 Note · ↪ Transfer** greyed until a call connects, and the volume, 🔊 Speaker and 🎧 Audio check at its foot — and beside it what a mock call looks like, with their recent calls. Every call they take runs here: the AI calls a trainer sends and their own practice calls. Once a call is on the line the panes it needs (🔎 Case lookup, 📝 Note, 📇 Directory, 📘 Rules) take the right-hand side. |
| 🗂 **Call Logs & Scenario Picker** | The next screen: **📞 Call Logs** (their calls and scorecards), **🎭 Scenario Picker** (🎧 Practice: pick a call and an AI caller rings their phone), **💬 Client Messaging** and **🤖 Automated Messaging**. |

**One home per page.** Each page belongs to one screen, and an old address opens that screen on the right tab: `#/calls` → 🗂 Call Logs, `#/scenarios` → 🎭 Scenario Picker, `#/graded` → 🛡 Admin → 📋 Graded Calls, `#/trainees` → 🛡 Admin → 📊 Trainee Monitoring, `#/setup` and `#/aicalls` likewise. **`#/console`** (the old trainer console's address, still in Portal links and bookmarks) opens 🛡 Admin → 🤖 AI calls for a trainer and the phone for a trainee. The address always says which tab is open (`#/admin/graded`), so the browser's Back button and a pasted link both work. It's `App.navItems`, `App.screenOf` and `App.ALIAS` in `public/js/app.js`, and the two screens themselves are `public/js/screens.js`.

## 📊 Trainee Monitoring (Utilization)

**🛡 Admin → 📊 Trainee Monitoring** is how much of the phone each trainee has used, a row per trainee with a batch filter, ⬇ Export CSV, and the batch totalled above the table:

- **AI calls** they took, how many were graded, and their average score;
- **On the line**: the time they spent on calls;
- **🤖 Sent / missed**: the calls a trainer sent them, and the ones they missed or declined;
- **Holds** and **Transfers**: how often they used those keys;
- **💬 Threads**: their messaging threads and their average;
- **Last seen**.

Trainees appear here the first time they open RING CIRCLE from the Virtual Circle Portal, and this is where they're archived and restored. The figures come from `/api/utilization` (`utilization()` in `src/switchboard.js`).

## 🤖 AI calls: the AI plays the caller

Every call on RING CIRCLE is an AI call, started one of two ways:
- **The trainee starts it:** **🎧 Practice** (see *AI practice callers*).
- **The trainer sends it:** on **🛡 Admin → 🤖 AI calls**, **🤖 Send** beside a trainee under ☎ *Who's on*, or **🎭 Send AI callers…** for the setup (also **🤖 Send to trainees** on a Scenario Picker card):
  - **🎚 The caller's voice**: the voice the AI speaks with (Kore, Aoede, Leda, Zephyr, Puck, Charon, Fenrir, Orus), or left to suit the caller. The AI calls list shows the voice each call used. Trainees get the same 🎚 list on 🎧 Practice.
  - **🎭 The calls the AI may play**: tick one, or a few for it to draw from; with none ticked it plays any call on the line.
  - **👥 Who to ring**: tick any number of trainees who are free (or **Everyone free**), and each gets a call drawn from what you ticked, 📋 graded or not.
  - **The trainee's phone rings** like any call, with the caller ID on the line. They answer and talk out loud (Hold, Transfer, Case lookup and the note all work), and **AI CALLER** shows once they answer. It rings out after 45 seconds.
  - **🤖 AI calls** lists them: ringing, on the call (with the time), missed or declined, then the AI's score.
  - **👂 Follow** shows what's being said (both sides, as it's transcribed) and the trainee's note, live. **⏹** ends the call.
  - **The AI reviews it** when the trainee submits the note (from the recording), on the line's Mock Calls Metrics. The trainee sees the scorecard straight away; the trainer can review it too (**📋 Review**) and send their own. With **📋 Graded** on, it's in **📋 Graded calls** and counts in the trainee's course.
- Both need the Gemini keys (`GEMINI_API_KEY5` … `9`), or the Portal's keys through `AI_GATEWAY_SECRET`; without them, 🎧 Practice and sending AI callers are off.
- **From the Portal:** the 🛠 REALeX link **🤖 Take an AI call** opens RING CIRCLE on the trainee's Scenario Picker, and **🎛 Send AI callers** opens 🛡 Admin → 🤖 AI calls.

## How an AI call works on the trainee's phone

1. The trainee opens **☎ RING CIRCLE** from the Virtual Circle Portal and lands on **☎ Console**, their phone, signed in (see *On the Virtual Circle Portal*). **🎧 Audio check** tests the microphone, the headset and the speaker.
2. Sets **● Available** (or **◌ Away**). **✋ Ask for a call** raises a hand on the trainers' ☎ *Who's on*.
3. When the phone rings, it shows the line (Main Line or Intake Line) and the caller ID. The trainee answers within 3 rings.
4. During the call the panes come up beside the phone:
   - **🔎 Case lookup**: the CASEVINE Training Library case files, searched by name, phone, DOB or MC number (nothing shows until you search, like the real front desk). A hit opens as a **preview** of the file, with **✅ This is the case file** (the grade says whether it was the right one for the call) and **🗂 Open in CASEVINE ↗**, which opens that case in the CASEVINE Training Library **signed in as them** (a fresh one-use Portal ticket; it needs `PORTAL_SSO_SECRET` here, otherwise CASEVINE asks them to come in from the Portal);
   - **📝 Note**: the message slip, the calendar entry or the intake note, by line;
   - **📇 Directory**: the firm's extensions, with Transfer buttons;
   - **📘 Rules**: the front-desk rules and the line's reminders.
5. The phone keys are **Mute**, **Hold**, **Transfer** and **Hang up**, with **🔊 Speaker** at the phone's foot (see *The speaker key*). A transfer goes to a firm extension or department; someone the call says is out doesn't pick up.
6. After the call, the trainee finishes the note and **submits** it. The AI's scorecard appears in **🗂 Call Logs & Scenario Picker → 📞 Call Logs**.

**Timings the phone measures for the scorecard:** rings before the answer (the standard is 3), call length, each hold and its length, each transfer and how it ended, and the dead air.

**An unanswered call** rings out after 45 seconds and shows as *Missed*. A trainee already on a call isn't offered another.

## Sound

- **The AI caller's voice** goes through a gentle compressor and is lifted, so it sounds close and clear.
- The microphone keeps echo cancellation and noise suppression on (needed on a speaker). A headset still sounds best.

## The speaker key

**🔊 Speaker** on the trainee's phone works like a desk phone's speaker key: the call moves from the headset to the computer's speakers, and back when pressed again.
- The ringing and the AI caller follow it. The screen shows 🔊 SPEAKER while it's on.
- The phone finds the speakers by their name ("Speakers", "Built-in", "Realtek"…). **🎧 Audio check** lists the outputs: choose the headset and the speaker there, and play a test tone on each.
- The setting is kept on that computer. It needs Chrome or Edge (they can choose where sound plays) and the microphone allowed, so the phone can see the outputs' names.

## Graded mock calls

AI calls are graded on the program's **Mock Calls Metrics** (Foundational Training, Days 4, 6 and 9), each metric scored 1 to 5 with feedback:

| Line | Sheet | Metrics |
|---|---|---|
| Reception | Reception Mock Calls Metrics | 14: Introduction of Law Firm and Name · Authentication (Name, DOL, DOB, Claim No, Case No.) · Customer Service · Assertiveness · Listening Skills · Comprehension · Attention to Details · Resolution · Transfer Procedure · Closing Spiel · Time Management · Dead Air/Fillers · Clarity of Speech · Tone of Voice |
| Calendar | Calendar Management Mock Calls Metrics | 7: Professional Introduction & Call Control · Client Comprehension & Flow Control · Information Verification & Accuracy · Slot Identification & Scheduling Rule Compliance · Alternative Time Offering · Calendar Creation & Attorney Reminder Setup · Notes, Recap & Call Closing (graded against the Day 6 scheduling rules) |
| Intake | Intake Mock Calls Metrics | 16: the Reception metrics plus Setting Proper Expectations · Explaining the Process · Answering Client's Inquiries · Commitment |
| 🛡 Claims | Claims Mock Calls Metrics | 8: CASEVINE Claims line's own rubric (Opening & Identifiers · Claim Facts & Liability · Protecting the Client · Commitments & Call Log) plus Listening Skills, Dead Air/Fillers, Clarity of Speech and Tone of Voice |

**🛡 Claims Mock Calls** (Standard Training, mirrored from CASEVINE's line of that name) are calls the trainee places to an insurance carrier: opening a claim, checking liability, updating the adjuster. The trainer (or the AI) plays the carrier who answers. The trainee writes CASEVINE's **Claim call log**, and the file in 🔎 Case lookup carries its **CLAIMS** paragraph (carriers, claim numbers, adjusters, limits). A graded Claims call counts on the Portal as Standard Training, line Claims Mock Calls (it has no lesson number).

The grade is the **weighted average** of the scored metrics (n/a doesn't count), shown out of 5 and as a percentage (average × 20).

**How the grading goes:**
1. When the call ends, the trainee's phone uploads the recording (to play and download) and a phone-quality copy for grading (8 kHz WAV, both voices, up to 15 minutes, with the dead air the phone measured).
2. The **Grader** grades the call once the grading copy is in and the trainee has submitted the note. The AI listens to the recording and reads the line's metrics (and, for Calendar, the scheduling rules), the call's goals and the case file, the trainee's note, and what the phone measured (rings, holds, transfers, dead air). It scores every metric with feedback in the Virtual Circle facilitator's voice, checks the goals, and writes a transcript. A failed grading is retried twice.
3. The trainee sees the scorecard in **🗂 Call Logs & Scenario Picker → 📞 Call Logs** straight away. On the call's page a trainer can change any score or feedback and **📨 Send to the trainee**, **💾 Save draft** to keep editing later, or **✨ Grade again with AI**. A grade that lands while the trainer is typing never overwrites their edits.

**📋 Graded Calls** (🛡 Admin → 📋 Graded Calls):
- a table of trainees by batch, with each trainee's latest graded Reception, Calendar and Intake call: the score, the number of attempts, and whether it's ✅ reviewed by a trainer or 🤖 the AI's grade;
- every graded call in a list below the table; click a score to open the call;
- **⬇ Export CSV**: one row per graded call, with each metric's score and feedback, and who sent the call.

**🛡 Admin → ⚙️ Setup → 📋 Grading:**
- **AI callers I send start as 📋 graded**;
- **Pass mark** (optional), for Pass / Below badges in the scorecard and the report;
- **Metric weights**: per line, 1 = normal, 2 = counts double, 0 = left out.

**Costs:** each grading is one Gemini request with the call's audio (about 32 tokens a second of audio, so a 6-minute call is about 12,000 tokens) and runs on the same key pool as the rest of the AI.

## The calls

**The calls are CASEVINE's.** Every call on RING CIRCLE is a call of CASEVINE's 📞 Call Sim (`CASEVINE's call-packs.js`): the same caller, opening line, script, goals and case file, so an AI call on RING CIRCLE and a trainee's call in CASEVINE are the same call, on the same case. All four programs' calls are here (87 today):

- **📘 Standard Training**: Reception, Calendar Management and Intake Mock Calls, on CASEVINE's Training Library files (MC-01 …, `CASEVINE's mock-cases.js`; the text of each file a call is about is CASEVINE's own);
- **🗂 Case Management** (John Doe v. Apex Delivery Services, and the Nguyen case calls), **🚗 Property Damage** (Angela Carter's claim) and **🧑‍💼 EA / PA** (Elias Thorne): each on the case summary CASEVINE plays it on, which is in **🔎 Case lookup** as `CMS-CM`, `CMS-PD` and `CMS-EA`.

How a CMS call plays on the phone:

- **The metrics:** a call on a calendaring line is graded on the Calendar Management Mock Calls Metrics, a call on an intake line on the Intake metrics, every other line on the Reception metrics (the phone skills every line shares). For the other programs the grader also gets what CASEVINE weighs on that line.
- **📤 Calls the trainee places** (in CASEVINE, the trainee phones an adjuster, a provider, Elias…): the AI rings the trainee's phone and plays the person they phoned; when the trainee picks up they are through, and open the call as the one calling.
- **Where a graded call counts:** Standard Training by its lesson; the other programs by the call's CMS line, as CASEVINE counts them.
- **What only a phone has** (the caller ID, who doesn't pick up a transfer, a first caller hidden from Case lookup) is `RING` in `src/scenarios.js`, by the call's id. A call without it rings as WIRELESS CALLER (or, on a call the trainee places, the name of the person they phoned).

On a first intake call nothing is on file, so the case is hidden from **Case lookup**. After the call, the review shows the finished case file to compare with the note.

**🔁 Keeping them the same:** `src/cms/call-packs.js` is CASEVINE's file, copied unchanged by `scripts/sync-cms-calls.mjs`. The **Sync CMS calls** workflow (`.github/workflows/sync-cms-calls.yml`) runs it every hour (and on Run workflow), checks RING CIRCLE still builds its calls from it (`tests/cms-unit.mjs`, a Worker dry run), and commits the change to main, so a call changed or added in CASEVINE reaches the phone on its own. **Change a call in CASEVINE, never here.** To sync by hand:

```bash
node scripts/sync-cms-calls.mjs
```

**🎭 The Scenario Picker** (🛡 Admin → 🎭 Scenario Picker) lists every call, by program (📘 🗂 🚗 🧑‍💼, opening on the program the Portal link named) and line, with **🤖 Send to trainees** (an AI caller plays it on their phones) and **🎧 Try it** (the trainer takes it as practice). **⧉ Copy** a built-in call to change it, or **＋ Write a new call**: the caller and caller ID, the case, the opening line, the caller's script, the situation, the goals, who is out of the office, Written calls are saved in the Switchboard and can be sent and practiced like any other.


## AI practice callers

- **🎧 Practice** (trainees: 🗂 Call Logs & Scenario Picker → 🎭 Scenario Picker, and the call runs on ☎ their phone; trainers: 🛡 Admin → 🤖 AI calls → **🎧 Try one yourself**):
  - pick a call, or **🎲 Surprise me** for a random call on a line (the trainee doesn't see which call it is until after);
  - the phone rings, and the caller talks back out loud in a natural voice (Gemini Live), following the call's script;
  - Hold and Transfer work: the AI is told it's on hold, and a transfer to someone who is out doesn't go through;
  - both sides are transcribed and recorded.

  **Show the live transcript** is optional. **Type instead of talking** runs the call as text, for when there's no microphone or live voice isn't available.
- When the trainee submits the note, the AI grades the call (see *Graded mock calls*). A practice call is graded when the trainee picked 📋 Graded, or came from a Portal link with `?graded=1`.
- **Keys:** the same Gemini key pool as the Foundational Worker, `GEMINI_API_KEY5` … `GEMINI_API_KEY9`, then `GEMINI_API_KEY`, `_KEY1` and `_KEY2`.
  - **🔑 The Portal's keys as the fallback:** with `AI_GATEWAY_SECRET` set, a request that every key here has failed (out of credits, at their limit, rejected), or every request when this Worker has no key of its own, goes to the Virtual Circle Portal's shared AI gateway (`<PORTAL_URL>/api/ai-gateway`, on its own `ringcircle` line of the Portal's budget). Text (typed calls, the messaging Sims) and Gemini Live voice tokens go there; grading a recording needs a key here, as the gateway takes text only (`src/gemini.js`).
  - Each request starts on the next key; a key at its limit rests while the others take over. Keys from different Google Cloud projects add capacity; keys from the same project share one allowance.
  - The key never reaches the browser: live voice uses a single-use token with the caller's script locked in.
  - Without any keys, RING CIRCLE has no calls to take: 🎧 Practice, sending AI callers and grading are off (the messaging Sims' AI client too).
- **Limits (enforced by the server):**
  - each AI call runs at most `AI_MAX_MINUTES` (default 8); the Switchboard closes it even if the tab was closed;
  - each trainee gets 30 practice calls, 60 live-voice connections and 40 scorings an hour.

## 🧭 Blueprint (how RING CIRCLE works, for trainees and for trainers)

The **No Blueprint rule:** RING CIRCLE shows no 🧭 Blueprint button. The blueprints live on the Main Portal's 🧭 Blueprint page; its "📚 Program blueprints…" menu (admins) opens this full-screen slide deck through `#/blueprint` (a trainee who follows that address gets no deck).
- **Trainee blueprint** (a cover and 8 slides), for trainees: what RING CIRCLE is, opening it from the Portal, ☎ the phone, answering an AI call, the tools during a call, the phone's keys (Mute, Speaker, Hold, Transfer, Hang up), after the call, and practice with an AI caller.
- **Trainer blueprint** (trainers only; a cover and 7 slides): sending AI callers, the Switchboard (who's on), following a call, graded calls, Call Logs and Trainee Monitoring, the Scenario Picker, and Setup.
- A trainer gets both decks as tabs.
- **Moving around:** ◀ ▶, the ← → keys or the contents strip. Esc closes it.
- **Numbering:** the cover is ★ Cover (the counter says "Cover · n slides"); the slides are 1 to n everywhere: the contents strip, the counter ("n / n" on the last), the slide's heading and footer, and the PDF's page footers.
- **⬇ Download PDF:** the deck that's showing, as a landscape PDF with one page per slide. It's made from the deployed site each time, stamped with the deploy (the page's ETag) and the date.
- **Files:** the slides are in `public/js/blueprint-content.js`. `public/js/blueprint.js` (the page and the PDFs) draws the deck and the PDFs. Test: `tests/blueprint.cjs`.


## Deploy (Cloudflare)

1. **Create the Worker from this repo:** in Cloudflare, go to **Workers & Pages → Create → Import a repository**, pick this repository, and keep the defaults: `npx wrangler deploy` deploys `wrangler.json`. From a computer instead: `npm install`, then `npx wrangler deploy`.
   - The **Durable Objects** are created on deploy: the Switchboard (migration `v1`) and the Grader (migration `v2`). They're SQLite-backed, which the Workers Free plan supports.
   - **Recordings** go in the shared **`TVC_KV`** namespace (`tvc-ringcircle-kv`), under `voip:`. They delete themselves after `RECORDING_DAYS` (default 90). The grading copies (`voip:wav:`) delete themselves after 14 days.
2. **Add the secrets:** in the Worker, go to **Settings → Variables and Secrets** (or `npx wrangler secret put <NAME>`):

   | Secret | What it does |
   |---|---|
   | `ADMIN_PASSPHRASE` | **Required.** Signs the sign-in tokens, and opens 🛡 Admin when the Portal is down (the trainers' fallback). |
   | `SESSION_SECRET` | Optional. Signs the sign-in tokens instead of `ADMIN_PASSPHRASE` (changing it signs everyone out). |
   | `PORTAL_SSO_SECRET` | Optional. The Virtual Circle Portal's sign-in secret: RING CIRCLE then checks the Portal's tickets itself instead of asking the Portal (see *On the Virtual Circle Portal*). |
   | `GEMINI_API_KEY5` … `GEMINI_API_KEY9` (and `GEMINI_API_KEY`, `_KEY1`, `_KEY2`) | **Needed for calls.** The AI callers, grading and the messaging Sims' AI client (or the Portal's keys through `AI_GATEWAY_SECRET`). |
   | `AI_GATEWAY_SECRET` | **Recommended.** The Virtual Circle Portal's shared gateway secret (the same value as the Portal's): every graded call and thread here is then sent to the Portal's `/api/call-results` and counts in the trainee's course (see *On the Virtual Circle Portal*), and when the keys here run out the Portal's own Gemini keys take over (see *AI practice callers*). Without it, graded calls stay on RING CIRCLE. |
   | `ANTHROPIC_API_KEY` | Optional. Claude plays the typed caller's lines and grades, with Gemini as the backup (`src/claude.js`; `ANTHROPIC_MODEL` overrides the model). |

   **Variables** (in `wrangler.json`): `PORTAL_URL` and `COURSE_DOMAIN` (the Portal's address, the tvclms Worker, and the domain the sibling apps live under: `https://tvc-casevine.<COURSE_DOMAIN>/` for 🗂 CASEVINE; blank = not connected), `RECORDING_DAYS` (90) and `AI_MAX_MINUTES` (8). See SETUP.md.
3. **Check the setup:** open RING CIRCLE from the Portal as an administrator and go to **🛡 Admin → ⚙️ Setup**. It shows today's numbers (AI calls on now, calls today, threads), whether the AI keys and the Portal are connected, the grading settings, and an audio check.

**Browsers:** Chrome or Edge on a computer, with a headset (that's what the tests run on). Pages must be served over https, which Cloudflare does; browsers only allow the microphone on https.

**🚀 PR previews:** Cloudflare Workers Builds deploys a **Preview** of every branch that isn't `main`, and comments the preview's URL on the pull request — so a branch can be opened and tried before it's merged. A Preview needs `wrangler.json`'s **`previews`** block, which says what it binds to; without it the build fails with *"Your Wrangler configuration needs a `previews` block to run this command"* and the PR's **Workers Builds** check goes red. The block is there now, and it points at the **same** `TVC_KV` namespace and the same settings as production, so a preview's recordings live beside the real ones. To keep them apart, make a second KV namespace (`npx wrangler kv namespace create TVC_KV_PREVIEW`) and put its id in `previews.kv_namespaces[0].id`.

**Workers limits:** Each open page pings the Switchboard every 20 seconds and idle phones hibernate, so a training class should stay well inside the free plan's Durable Object allowance. To try a branch without deploying it at all, run `npx wrangler dev` locally.


## Local development and tests

```
npm install
cp .dev.vars.example .dev.vars      # ADMIN_PASSPHRASE, and PORTAL_SSO_SECRET=portal-test-secret for local sign-in links
npx wrangler dev                    # http://localhost:8787
node tests/portal-ticket.js trainee "Jamie Cruz" B093026   # prints a one-time sign-in link, as the Portal makes
node tests/portal-ticket.js trainer "Coach Ana"
```

Open the two links in two browser windows (or one normal and one private window), and send the trainee an AI caller from 🛡 Admin → 🤖 AI calls. `localhost` counts as secure, so the microphone works.

**Tests** (`tests/`): headless Chrome with fake microphones, through a local `wrangler dev` with a stand-in for Google's Gemini API and the Portal (`tests/mock-gemini.js`).

```
npm test        # or: cd tests && npm install && npx playwright install chromium && bash run.sh
```

`SHOTS=<folder>` keeps the screenshots the tests take; `ONLY=<test file>` runs just that one (e.g. `ONLY=e2e-portal.js`); `PORT=<port>` if 8799 is taken.

- `e2e-ai.js`: a trainer sends an AI caller (🛡 Admin → 🤖 AI calls; it rings the trainee's phone; they answer and talk with the AI; the trainer follows the transcript and the note live; the AI's review reaches both, and 📋 Graded calls); a voice practice call over the Gemini Live stand-in (microphone audio up, the caller's audio and transcripts back), hold, hang up, grading, a typed practice call, the trainer's **Grade again with AI**, `#/console` landing on 🤖 AI calls, and the Portal's Call Sim deep link (`?track=intake&graded=1#/practice` rings a graded call at once).
- `e2e-portal.js`: opening RING CIRCLE from the Virtual Circle Portal (`mock-gemini.js` stands in for the Portal's `/api/verify-ticket`). It checks that:
  - a trainee's ticket lands them on their phone, and the ticket leaves the address;
  - a used ticket signs nobody in, and expired and forged tickets are refused;
  - signed out, the page shows the way to the Portal, with no sign-in form;
  - an administrator's ticket lands them on 🛡 Admin → 🤖 AI calls under their Portal name (and `#/console` does too), and 🏠 goes back to the Portal;
  - the trainer's top bar is 🛡 Admin and 🏠 Main Portal, 🛡 Admin's tabs are in order, and a trainer's `#/logs/scenarios` opens 🛡 Admin → 🎭 Scenario Picker;
  - the trainees are on ☎ *Who's on* and in 🛡 Admin → 📊 Trainee Monitoring;
  - the trainers' passphrase fallback still works.
- `e2e-msg.js`: 💬 Client Messaging and 🤖 Automated Messaging, from the Portal links (`?messages=1`, `?messaging=1`).
- `blueprint.cjs`: the 🧭 Blueprint. No 🧭 button for anyone; `#/blueprint` opens it for a trainer only, with both decks; every slide fits on a laptop and on a phone; both PDFs have a page per slide; the numbers match everywhere (Cover, then 1 to n, never n + 1).
- `portal-unit.mjs`: the Portal's ticket checked with the shared secret (a trainee, an administrator, the wrong secret, expired, too long, tampered).
- `session-unit.mjs`, `msg-unit.mjs`, `cms-unit.mjs`, `gemini-unit.mjs`: sign-in sessions, the messaging threads and their scoring, the calls built from CASEVINE's, and the Portal's Gemini keys as the fallback.

**Checks on GitHub** (`.github/workflows/checks.yml`): every pull request and every push to `main` builds the Worker without deploying (`npm run check`) and runs all of the tests above (`tests/run.sh`). A red **Checks** status means something broke; the log says which step.

## Files

| Path | What it is |
|---|---|
| `src/worker.js` | The Worker: sign-in, the API, recordings (KV), AI calls and grading. |
| `src/switchboard.js` | The Switchboard Durable Object: every open page's WebSocket (presence, ✋, a trainer's AI callers ringing a phone, 👂 Follow, grades landing), the AI call time limit and ring timeout (alarms), the call records, trainees, written scenarios, 💬 messaging threads and grading settings (SQLite), and when a call is ready to grade. |
| `src/grader.js` | The Grader Durable Object: the queue of calls to grade, one at a time, with retries. |
| `src/scenarios.js` | The firm (directory, rules), the case files, the note forms, the Mock Calls Metrics, and the calls, built from CASEVINE's (`src/cms/call-packs.js`). |
| `src/cms/call-packs.js` | CASEVINE's Call Sim calls, mirrored unchanged (`scripts/sync-cms-calls.mjs`, the Sync CMS calls workflow). Don't edit it here. |
| `src/prompts.js` | The AI caller's instructions and the grader's (the metrics, the facilitator's voice). |
| `src/gemini.js` | The Gemini key pool, text and audio scoring, and Gemini Live tokens. |
| `src/claude.js` | Optional: Claude for typed calls and grading when `ANTHROPIC_API_KEY` is set. |
| `src/messaging.js` | 💬 The Client Messaging and Automated Messaging Sims: their threads, the firm's texting policy, the Client Messaging Metrics, and the AI's instructions for the client and the scorer. |
| `src/portal.js` | The Virtual Circle Portal's sign-in: checks its ticket (with the shared secret, or by asking the Portal), and the graded calls and threads it sends to the course. |
| `src/auth.js` | Sign-in tokens and trainee ids (the same shapes as the other Virtual Circle platforms). |
| `public/index.html`, `public/css/app.css` | The app shell and its look (the Virtual Circle design system). |
| `public/_headers` | Response headers for the app's files (microphone allowed on this site only, no caching of the page). |
| `public/js/phone.js` | The phone's plumbing: the Switchboard connection, the mic, the 🔊 speaker key, and the 8 kHz grading copy of the recording. |
| `public/manifest.webmanifest`, `public/sw.js`, `public/icons/` | RING CIRCLE as an installable app (its own window and icon). |
| `public/js/sounds.js` | Ringing and the hang-up tone, synthesized. |
| `public/js/ai-call.js` | The AI caller (Gemini Live voice, or typed), its recording, hold and transfers. |
| `public/js/app.js` | Sign-in, pages, the phone screen, the note form, case lookup, the directory. |
| `public/js/trainee.js` | ☎ The trainee's phone (the AI calls a trainer sends and their own practice calls) and the workspace beside it, plus the 🎧 Practice picker. |
| `public/js/console.js` | 🤖 The trainer's AI calls page: ☎ Who's on, 🎭 Send AI callers…, the AI calls list and 👂 Follow. |
| `public/js/review.js` | 🗂 Call Logs, a call's review and scorecard (recording playback and download), 📋 Graded Calls (and the CSV), 🎭 the Scenario Picker, 📊 Trainee Monitoring (and its CSV), ⚙️ Setup. |
| `public/js/blueprint-content.js` | 🧭 The Blueprint's slides: the trainee deck and the trainer deck. |
| `public/js/blueprint.js` | 🧭 The Blueprint page and its PDFs (the same file on every Virtual Circle platform). |
| `public/js/messaging.js` | 💬 Client Messaging and 💬 Automated Messaging (one page, `KIND` says which): the thread picker, the conversation, 🔎 Case lookup and 📘 Policy beside it, and the scorecard. A trainer's list of every trainee's threads. |
| `public/js/screens.js` | The two screens the top bar opens: 🗂 Call Logs & Scenario Picker for trainees and 🛡 Admin for trainers — a strip of tabs, with the open tab's own page under it. |
| `tests/` | The tests. |
| `.github/workflows/checks.yml` | The checks GitHub runs on every pull request and push to `main`. |

**Data:**
- Durable Object SQLite: trainees, the Portal tickets already used, calls (timings, the note, the transcript, the AI's grade and the reviews), messaging threads, written scenarios, grading settings, usage counts for the AI and sign-in limits, and the Grader's queue.
- KV (`TVC_KV`, prefix `voip:`): recordings, and their grading copies.

Trainee ids match the other Virtual Circle platforms (`name--batch`). Trainers can archive trainees in **🛡 Admin → 📊 Trainee Monitoring**.

**Recordings:**
- Every AI call is recorded on the trainee's phone, both voices in one file.
- Trainees can play their own recordings; trainers can play and delete any.
- **⬇ Download the recording** saves it as, for example, `Mock call - Jamie Cruz - An Offer With a Deadline - 2026-09-30.webm` (plays in Chrome, Edge and VLC).
