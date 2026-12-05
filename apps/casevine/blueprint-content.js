/* 🧭 The CMS Blueprint's slides (tvc-blueprint.js draws them and makes the PDFs).
   TRAINEE: what a trainee uses. It never names the Training Library or the trainer tools.
   TRAINER: the trainer side (Admins only).
   ADMIN: running CASEVINE itself (the Master Account only: canAdmin).
   A slide is { icon, title, points: [...], where, tip, shot, shotAlt }. Change the wording here; the page and the
   PDFs are made from it each time, stamped with the deployed version. README → 🧭 Blueprint.
   shot: a screenshot of CASEVINE in blueprint/ (node .github/scripts/blueprint-shots.cjs takes them again). */
(function () {
    'use strict';
    const TRAINEE = {
        sub: 'How to use CASEVINE during your training',
        slides: [
            { icon: '🏛', title: 'What CASEVINE is', points: [
                'A practice case management system: the kind of system a law firm uses to run its personal-injury cases.',
                'Every case and client here is fictional, so practice freely. Nothing you do reaches a real client.',
                'You open case files, take intakes, keep notes and tasks, book the calendar and log your time.',
                'Your trainer sees your saved work and your progress, and can help you as you work.'],
              where: 'Open it from your training platform, or go to the CASEVINE sign-in page.',
              tip: 'Use the username you registered with, so your trainer can follow your work.',
              shot: 'blueprint/trainee-case-file.jpg', shotAlt: 'A case file open in CASEVINE: the client\'s name, contact, ID card, the case bar and the tabs' },
            { icon: '🔑', title: 'Signing in and finding your way', points: [
                'Register once with your full name, Batch ID and a username. Your trainer approves you.',
                'Then sign in with just your username, or straight from your training platform by name.',
                'The sidebar, top to bottom: your training program, My cases, 📝 New Intake and 📞 Call Simulator.',
                'Top right: 📄 Download Case Summary, 🏠 Main Portal (back to the Virtual Circle Training Portal), 📊 My Dashboard and 🧭 Blueprint. The date and time are right above the case.'],
              where: 'The sidebar on the left (Log Out at the bottom) · the buttons at the top right.',
              tip: 'Your trainer gives you the Batch ID: B and the day your batch started (MMDDYY), e.g. B100526.',
              shot: 'blueprint/trainee-sign-in.jpg', shotAlt: 'The CASEVINE sign-in screen: Trainee Portal, username, Log In' },
            { icon: '🔍', title: 'Finding a case', points: [
                'My cases lists the cases and drafts you saved yourself, each with Open and 🗑 Delete.',
                'The 🔍 search bar in the case header finds case files by client name, case number, phone, date of birth or date of loss.',
                'Ctrl+K (Cmd+K on a Mac) jumps to the search from anywhere.',
                'Two clients can share a name: check the date of loss and the date of birth before you open one.'],
              where: 'Sidebar → My cases · the 🔍 search bar at the top right of the case.',
              tip: 'Case numbers look like CV-2026-MVA-901379. Typing just 901379 finds it too.',
              shot: 'blueprint/trainee-search.jpg', shotAlt: 'The search bar showing four Maria Santos files, each with its case number, date of birth and date of loss' },
            { icon: '📇', title: 'Contacts', points: [
                'A card for everyone in the case files: medical providers, adjusters, opposing counsel, clients and others.',
                'Type in the small 📇 Search contacts bar: name, company, phone (any format), email, claim number or client.',
                'Enter or a click pops up the contact\'s card: phone, email, address and the cases they\'re on. Click a case to open it.',
                'Others: emergency contacts, the parties at fault, lien holders, health plans, police agencies and employers.'],
              where: 'The small 📇 Search contacts bar, under Search cases at the top right of the case.',
              tip: 'A provider or an adjuster on the line? Search their number to see which cases they\'re on, then route the call.',
              shot: 'blueprint/trainee-contacts.jpg', shotAlt: 'A contact card popped up from the search bar: Richard Voss, defense counsel, with his phone, email and cases' },
            { icon: '📝', title: 'New Intake', points: [
                'Pick the case type: MVA, Slip and Fall, Premises Liability, Dog Bite or Medical Malpractice.',
                'Fill in its intake form, which follows the firm\'s intake sheet for that type of case.',
                'Saving grades your intake and creates the new case.',
                'An intake can go to the 📥 Intake folder first and be moved to the case files once it\'s accepted.'],
              where: 'Sidebar → 📝 New Intake.',
              tip: 'Get everything the form asks for before you end the call with a new client.',
              shot: 'blueprint/trainee-new-intake.jpg', shotAlt: 'The MVA intake form: Injured Party, Facts on the Incident and the other sections' },
            { icon: '📁', title: 'The case file: the case bar and the first tabs', points: [
                'The header: the client\'s name, contact, SSN (only its last 4 show; 👁 shows it, and each look is logged), date of birth and the client\'s ID.',
                'The case bar shows the DATE OF LOSS, the STATUTE (SOL) and the LOCATION OF INCIDENT. Under it: a red ⚠ Critical note and any ⚖ conflict warning. Read them first.',
                'Profile: the client (with the non-economic damages: how the injury changed their life), the narrative and the primary injury.',
                'Parties Involved · Police Report · Insurance (+ Add Insurance; the PD claim: adjuster and coverage) · Treatment (gaps flagged) · Lost Wages.',
                'Case Costs (taken off the settlements by itself) · Demand (⬆ Upload Demand attaches the letter) · Settlement (BI / UM).'],
              where: 'The tabs across the top of the open case, in two rows.',
              tip: 'Watch the SOL: it\'s the deadline the whole case runs against.',
              shot: 'blueprint/trainee-insurance.jpg', shotAlt: 'The tabs of a case file, on the Insurance tab' },
            { icon: '📂', title: 'The case file: the rest of the tabs', points: [
                'ADR: mediations and arbitrations. Litigation: the lawsuit, the opposing counsel and court dates; each filing or discovery task takes its document (Upload or 🔗 Link), ☁ backed up to the case\'s Litigation folder in Google Drive.',
                'Liens (each lien\'s status and final payoff) and Property Damage (with ⬆ photos) come after Time, at the end of the second row.',
                'Doc Hub: the case\'s documents, renamed Case ID_Client_Type_Date as they\'re uploaded. Drop files on it, or 🔗 Link a web address; ☁ back them up to your Google Drive.',
                'Notes and Tasks: log every call and action, and set the follow-ups. A web address pasted in becomes a link.',
                '📅 Calendar and ⏱ Time: the attorneys\' calendars, and your time on the case.'],
              where: 'The second row of tabs on the open case.',
              tip: 'A note says who, what, when and the next step.',
              shot: 'blueprint/trainee-notes.jpg', shotAlt: 'The Case Notes tab: date, staff member and the note' },
            { icon: '💾', title: 'Saving your work', points: [
                '💾 Save Case saves a new case and gives it its Case ID.',
                '⟳ Update Case saves your changes to a case that\'s already saved.',
                '🗄 Archive keeps it as a draft. 🗑 Discard Case throws it away (it asks first). the ✕ at its top right corner closes it.',
                'Autosave steps in only when something interrupts you: the network drops, the tab closes, or you\'ve been away for 2 minutes.'],
              where: 'The bar at the bottom of the open case.',
              tip: 'Case files from the firm\'s library are view only, except their Notes and Tasks.',
              shot: 'blueprint/trainee-tasks.jpg', shotAlt: 'A case on the Tasks tab, with Close, Discard Case, Save Case and Update Case at the bottom' },
            { icon: '📅', title: 'Calendar and time', points: [
                '📅 Calendar tab: each attorney\'s calendar and the Firm / Staff calendar, already busy, as at a real firm.',
                'An event scheduled from the case is linked to it and goes on the case\'s attorney\'s calendar.',
                'It shows conflicts and the next free times, and flags weekends and times outside business hours.',
                '✎ Edit any event (a standing one is saved as your version). 🔗 Sync the calendars you pick.',
                '🗓 Attorney\'s Calendar (sidebar): the Calendaring week, the same every week.',
                '⏱ The timer, under the search bars: ▶ Start timer and Billable / Non-billable. The ⏱ Time tab has your timesheet.'],
              where: 'The case\'s 📅 Calendar and ⏱ Time tabs · the timer under the search bars at the top right of the case.',
              tip: 'Start the timer when you open a case, and say what you did when you stop it.',
              shot: 'blueprint/trainee-calendar.jpg', shotAlt: 'The case\'s Calendar tab: the attorneys\' week, already busy' },
            { icon: '📞', title: 'Call Simulator', points: [
                'The call lines: pick your program\'s calls (Calls ▾), then Practice or Graded.',
                'A caller phones in (or you place the call), and you take the whole call in your own words, by voice or typing.',
                'Verify the caller before you share anything: full name, date of birth, date of loss and one more identifier.',
                'After the call: your note and a debrief on the call\'s goals; 📊 Results and saved calls has all your calls.'],
              where: 'Sidebar → 📞 Call Simulator.',
              tip: 'Never give advice or a case value on a call. Take a complete message instead.',
              shot: 'blueprint/trainee-reception.jpg', shotAlt: 'The Call Simulator: the call lines, each with Practice and Graded' },
            { icon: '📊', title: 'My Dashboard and the case summary', points: [
                '📊 My Dashboard: automatic reviews of the cases you saved, with what\'s missing and how complete each one is.',
                'Your trends over time, for completeness and for the writing in your notes.',
                '📄 Download Case Summary: a PDF of the case that\'s open.',
                'Your trainer sees the same reviews, so you can go through them together.'],
              where: 'Top right → 📊 My Dashboard · 📄 Download Case Summary.',
              tip: 'Open My Dashboard at the end of each day and fix what it flags.',
              shot: 'blueprint/trainee-dashboard.jpg', shotAlt: 'My Dashboard: the checks on a saved case, what was updated, and a note from the trainer' },
            { icon: '✅', title: 'Good habits', points: [
                'Save as you finish each part: Save once, then Update.',
                'Read the announcements at the top of the screen, and answer your trainer\'s pings.',
                'A Paused screen means your trainer has paused CASEVINE. Wait: your work is kept.',
                'Use only the fictional details in the case files, never real client information.'],
              where: 'Announcements: the ticker at the top · pings pop up on your screen.',
              tip: 'Stuck? Ask your trainer. That\'s what the training is for.' }
        ]
    };
    const TRAINER = {
        sub: 'Running training in CASEVINE',
        slides: [
            { icon: '🔑', title: 'Signing in as a trainer', points: [
                'Admin Portal tab: your first and last name, and the admin password.',
                'Each name is its own trainer account, so pings and the server logs show who did what.',
                'With no name you sign in as the Master Account, the one that runs the system (it has the Admin blueprint).',
                'You land in ⇄ Master Control. The sidebar\'s footer switches between it and the case workspace.'],
              where: 'The sign-in screen → Admin Portal.',
              tip: 'Ask the Master Account\'s owner for the admin password. It is never written in CASEVINE itself.',
              shot: 'blueprint/trainer-sign-in.jpg', shotAlt: 'The Admin Portal sign-in: your name and the admin password' },
            { icon: '🗓', title: 'Before a batch starts', points: [
                'Set the Batch ID: B and the batch\'s start date (MMDDYY), e.g. B100626 for 6 October 2026. Trainees type it when they register.',
                'Send the class the CASEVINE link with their program on it (next slide).',
                'Approve the registrations in Master Control → Registrations, and check each Batch ID.',
                'Once approved, trainees sign in with just their username.',
                '👁 Trainee view shows CASEVINE the way they\'ll see it.'],
              where: 'Master Control → Registrations · sidebar footer → 👁 Trainee view.',
              tip: 'Approve the class before the first session, so nobody waits at the sign-in screen.',
              shot: 'blueprint/trainer-registrations.jpg', shotAlt: 'Master Control, Registrations: three trainees waiting, with Approve and Reject' },
            { icon: '🔗', title: 'Program links', points: [
                'A program link is the CASEVINE address with ?program= and a program on the end, e.g. …/?program=intake. CASEVINE opens in that course\'s role.',
                'The role decides which tabs of a case file a trainee can edit. It shows in the sidebar\'s Training program box.',
                'reception: Front Desk, view only plus Notes and Tasks · intake: the header, Profile, Parties, Police, Insurance · cm: all but Litigation and Case Costs.',
                'md: Treatment, Lost Wages, Demand, Liens · ea: Doc Hub · pd: Parties, Police, Insurance, Property Damage. All but reception also get Doc Hub, Notes and Tasks.',
                'Straight to a tool: &drill=1 (Call Simulator), &intake=1 (Intake folder), &mock=MC-04 (one file).'],
              where: 'The end of the CASEVINE address you send the class, e.g. ?program=reception&drill=1.',
              tip: 'No program on the link: case files are view only until the trainee picks one in the sidebar.',
              shot: 'blueprint/trainer-program-link.jpg', shotAlt: 'A case file opened with the Front Desk link: the banner says it is view only for Receptionist / Front Desk' },
            { icon: '👥', title: 'Registrations and users', points: [
                'Registrations: approve the trainees who registered, or decline them.',
                '✎ Batch ID fixes a typo or moves a trainee to another batch.',
                'Batch IDs are B and the batch\'s start date (MMDDYY), e.g. B100526.',
                'Users, sign-in, announcements and pausing are run from the Virtual Circle Training Portal (single sign-on).'],
              where: 'Master Control → Registrations.',
              tip: 'A trainee who can\'t sign in: check their account on the Portal.' },
            { icon: '👁', title: 'Monitoring and Watch live', points: [
                'Monitoring: who\'s online now (seen in the last 90 seconds), and the server logs.',
                '👁 Watch live on a trainee: their actual screen, about a second behind: the case, the tab, what they type, the windows they open.',
                'Click a trainee\'s row for their latest saved case, read only.',
                '📊 My Dashboard opens the trainer roster: every trainee\'s case reviews and trends.'],
              where: 'Master Control → Monitoring · top right → 📊 My Dashboard.',
              tip: 'Nothing on their screen shows you\'re watching: tell the class trainers may look in. Ask them to keep CASEVINE in its own window.',
              shot: 'blueprint/trainer-monitoring.jpg', shotAlt: 'Master Control, Monitoring: trainees online, each with Watch live' },
            { icon: '📚', title: 'Training Library', points: [
                '📚 Training Library: 52 fictional case files (MC-01 to MC-52), by training program.',
                'Trainees never see this name: to them these are ordinary case files with case numbers.',
                'Edit a file for everyone with 💾 Save to the library; the list marks it ✎ edited. ↺ Restore the original undoes it.',
                '☎ Caller scenarios and 📜 reception call scripts on each file are for trainers only.',
                '⬇ PDF: a trainer copy, with the answer keys (never hand it out), or the case files only.'],
              where: 'Sidebar → Trainer tools → 📚 Training Library.',
              tip: 'Run a mock call from a file\'s call script before the trainees try the Call Simulator.',
              shot: 'blueprint/trainer-library.jpg', shotAlt: 'The Training Library: the case files by program, with the PDF buttons' },
            { icon: '🪪', title: 'The case header', points: [
                'The client\'s details at the top of every case: Client\'s Name, Contact, SSN, DOB, Attorney, Case Manager and Target Settlement.',
                'The SSN and the DOB are typed in the header only. The SSN shows its last 4; 👁 shows it for 30 seconds, and Server Logs lists each look.',
                'Client\'s ID: a library client has a mock ID (marked SPECIMEN); any other client gets ⬆ Upload ID.',
                'Click the ID to see it larger. An uploaded ID can be replaced or removed, and is kept with the case once it\'s saved.'],
              where: 'The top of the open case.',
              tip: 'Have trainees check the ID against the file: name, date of birth and address.',
              shot: 'blueprint/trainer-case-header.jpg', shotAlt: 'The case header: Client\'s Name, Contact, SSN, Attorney, Case Manager and the client\'s ID card' },
            { icon: '🎭', title: 'Facilitated mock calls', points: [
                'Prepare: Training Library → the file → ☎ Caller scenarios → 📜 Reception call script: your opening line and every answer.',
                'The trainee opens CASEVINE with the Front Desk link (?program=reception), so the file is view only, as at a real front desk.',
                'Play the caller over Google Meet: answer only what they ask, as the script says, wrong answers included.',
                'Watch them search, open the file and take notes: Master Control → Monitoring → 👁 Watch live.',
                'Score with the script\'s sheet (file 30, decision 30, identifiers 10, handling 30) or the RECEPTION MOCK CALL scorecard.'],
              where: 'Training Library → ☎ Caller scenarios · Master Control → Monitoring.',
              tip: 'Feedback: two strengths, one thing to fix, and the line they could have said.',
              shot: 'blueprint/trainer-caller-scenarios.jpg', shotAlt: 'A case file\'s Caller scenarios panel, with its reception call scripts' },
            { icon: '📞', title: 'Call Simulator', points: [
                'Its home screen is the call lines: each program\'s calls (Calls ▾), each line with Practice and Graded.',
                'Graded calls are numbered (Graded call 1, 2…), the same for everyone, and count in the trainee\'s course.',
                'The trainee takes the whole call in their own words, by voice or typing, writes the line\'s note and gets a debrief on the call\'s goals.',
                '📊 Results and saved calls (under the call lines) shows you the team table and 🎧 Saved calls, with the Show dropdowns to grade one line.'],
              where: 'Sidebar → 📞 Call Simulator.',
              tip: 'Take one practice call yourself before the class does, to check the caller and the debrief.',
              shot: 'blueprint/trainer-reception.jpg', shotAlt: 'The Call Simulator\'s team table and saved calls' },
            { icon: '🧾', title: 'The RECEPTION MOCK CALL scorecard', points: [
                'The debrief rates 14 items, 0 to 5 each; the score is the share of points on the items that apply.',
                'Checked from the call: the introduction, authentication, the closing spiel, time (the first ring, about 3 s) and dead air or fillers.',
                'Reviewed against the firm\'s rules: customer service, assertiveness, listening, comprehension, attention to detail, resolution and transfer.',
                'Clarity of speech and tone of voice: spoken calls only, judged from the words. Rate them yourself on facilitated calls.',
                'Case information to an unverified caller, any part of an SSN, or legal advice scores 0 for Authentication and Resolution.'],
              where: 'The trainee\'s debrief after each practice call.',
              tip: 'If the debrief doesn\'t load, Try the review again keeps the items already checked.' },
            { icon: '🎓', title: 'Grading and feedback', points: [
                'New Intake: key information 45%, questions answered 30%, facts of loss 25%; A from 90, B 80, C 70, D 60.',
                'Saved cases: checks on each save, plus an AI review of uploaded documents (writing 1 to 5), in the trainer roster.',
                'Trainer Notes: on each entry of a trainee\'s feed. The trainee reads them on their own 📊 My Dashboard.',
                'A task a trainee accepts from a ping goes on the case\'s Tasks.'],
              where: 'Top right → 📊 My Dashboard → the trainee.',
              tip: '📞 Call Simulator → 🎧 Saved calls opens any trainee\'s call: the scorecard, the review and the whole transcript.',
              shot: 'blueprint/trainer-roster.jpg', shotAlt: 'The Trainer Roster: each trainee\'s cases, last day and trends' },
            { icon: '🔍', title: 'Case Library and Latest Updates', points: [
                '🔍 Open Case Library: every file and every trainee\'s saved cases, with filters and the ☎ firm directory.',
                '🕑 Latest Updates: cases by their latest update, with a search of the Case Notes ("Intake grade" finds graded intakes).',
                '📇 Search contacts (under Search cases): pops up the card of any provider, adjuster, opposing counsel, client or other contact in the case files.',
                'Every trainee\'s saved cases and drafts are in the Case Library.'],
              where: 'Sidebar → Case Library · 🔍 Open Case Library · 🕑 Latest Updates.',
              tip: 'Latest Updates is the quickest way to see who worked on what today.',
              shot: 'blueprint/trainer-case-library.jpg', shotAlt: 'The Case Library: a search finding a library file and a trainee\'s draft with the same name' },
            { icon: '📥', title: 'Intake folder', points: [
                '📥 Intake Folder: intake files, kept apart from the case files.',
                'Typed intakes are graded as they\'re saved. Uploaded intake sheets (PDF or image) wait for review.',
                '📂 Move to case files turns an accepted intake into a case with a Case ID.',
                'Trainees see only their own intake files.'],
              where: 'Sidebar → Trainer tools → 📥 Intake Folder.',
              tip: 'Review the intakes together after an intake exercise.',
              shot: 'blueprint/trainer-intake-folder.jpg', shotAlt: 'The Intake folder: typed intakes with their scores, and an uploaded intake sheet' },
            { icon: '📅', title: 'Firm Calendar, time and drill results', points: [
                '📅 Firm Calendar: the attorneys\' calendars and the Firm / Staff calendar. An attorney\'s Google Calendar can be connected.',
                '🗓 Attorney\'s Calendar: the Calendaring week. ✎ Edit or add to its weekly schedule: every week, for everyone.',
                '⏱ Time tab → 👥 All trainees: everyone\'s time for the week, with totals, and ⬇ Export CSV.',
                '📞 Call Simulator: every trainee\'s drill results and scores.'],
              where: 'Sidebar → Trainer tools → 📅 Firm Calendar · Sidebar → 🗓 Attorney\'s Calendar · the case\'s ⏱ Time tab.',
              tip: 'Check the class\'s time sheets at the end of the week.',
              shot: 'blueprint/trainer-firm-calendar.jpg', shotAlt: 'The Firm Calendar: the attorneys\' week' },
            { icon: '☀', title: 'A training day', points: [
                'Before: approve pending registrations; pick the day\'s case files; print the trainer copy or the call scripts; take one practice call yourself.',
                'Opening: post the day\'s announcement; share the program link in the meeting chat; check everyone is online in Monitoring.',
                'Practice: run facilitated calls one trainee at a time while the rest take practice calls; 👁 Watch live; ping anyone stuck.',
                'Wrap-up: read the Call Simulator team table and the trainer roster; give each trainee two strengths and one thing to work on; clear the announcement and delete test cases.'],
              where: 'Master Control · 📞 Call Simulator · 📊 My Dashboard.',
              tip: 'Keep the run sheet the same each day, so trainees know what\'s coming.' },
            { icon: '🧭', title: 'Trainee view and presenting', points: [
                '👁 Trainee view shows CASEVINE exactly as trainees see it. ⇦ Back to trainer view, in the sidebar, returns.',
                '🧭 Blueprint → Trainee blueprint is the deck to share in Google Meet on day one.',
                '⬇ Download PDF gives any blueprint as a handout. A slide\'s screenshot opens full size with a click.',
                'Trainees only ever see the Trainee blueprint.'],
              where: 'Sidebar footer → 👁 Trainee view · top right → 🧭 Blueprint.',
              tip: 'Walk the class through the Trainee blueprint, then let them open their first case.' },
            { icon: '🛠', title: 'When something goes wrong', points: [
                'Can\'t sign in: approve them in Registrations, or check their account on the Portal. Trainees sign in with just their username.',
                'Can\'t find a case: search the last name, the date of loss (MM/DD/YYYY) or the phone; names spelled the way they sound are found too.',
                'Can\'t edit a case file: check their program link. Front Desk files are view only on purpose.',
                '"The line is busy" on a practice call: wait a minute and send again. A screen out of date: Ctrl+Shift+R.',
                'The site says it\'s paused, or it fails for everyone: tell the Master Account\'s owner straight away.'],
              where: 'Master Control → Registrations · Users · Monitoring.',
              tip: 'Most session problems have a one-minute fix; the rest go to the Master Account\'s owner.' }
        ]
    };
    // The Master Account only (canAdmin below): running the CMS itself.
    const ADMIN = {
        sub: 'Running CASEVINE itself: accounts, health, data and settings',
        slides: [
            { icon: '🏛', title: 'Who does what', points: [
                'Master Account (you): name left blank + the admin password. The only one that can suspend, revoke or reinstate a trainer.',
                'Trainers: their own name + the admin password. Every training tool: registrations, the Training Library, Master Control.',
                'Trainees: their username (or their name, from a course platform). Their own cases and results only.',
                'Pings are signed "System Administrator" from the Master Account and "Admin <first name>" from a trainer.'],
              where: 'The sign-in screen → Admin Portal.',
              tip: 'Your day-to-day training work is the same as a trainer\'s: see the Trainer blueprint.' },
            { icon: '🔑', title: 'Signing in and sessions', points: [
                'One admin password for the Master Account and every trainer: the MASTER_ADMIN_PASSWORD secret.',
                'The Master Account (MASTERLEI) is made the first time and can never be suspended or revoked.',
                'A trainer\'s first sign-in creates their own account. A permanently revoked name is refused for good.',
                'Sessions last 12 hours. A page unheard from for 2 minutes is signed out (a closed tab); an open page is never signed out for being idle. A suspension takes effect on their next click.'],
              where: 'Cloudflare → Workers & Pages → tvc-casevine → Settings → Variables and Secrets.',
              tip: 'Anyone with the admin password can sign in as the Master Account. When a trainer leaves, revoke them and change the password.' },
            { icon: '👥', title: 'Accounts and batches', points: [
                'Trainees register: full name, Batch ID (B + the start date, MMDDYY) and a username. They start as Pending.',
                'Approve in Master Control → Registrations; ✎ Batch ID corrects a batch.',
                'Once approved, a trainee signs in with just their username. From a course platform they can type their name.',
                'Users: Temporary Revocation (Lift Revocation undoes it) or Permanent Revocation (deletes the account and blocks the name; their cases stay).',
                'Every approval, suspension and revocation is in Server Logs.'],
              where: 'Master Control → Registrations · Users · Monitoring → Server Logs.',
              tip: 'Anyone who knows an approved trainee\'s username can sign in as them: suspend an account the moment it\'s misused.' },
            { icon: '⇄', title: 'Master Control', points: [
                'Registrations: approve, fix Batch IDs.',
                'Monitoring: who\'s online, 👁 Watch live, Server Logs.',
                'Users, sign-in, announcements, alerts, pings and pausing are run from the Virtual Circle Training Portal (single sign-on).'],
              where: 'Sidebar footer → ⇄ Master Control.',
              tip: 'Open pages check for messages every 15 seconds (30 in a background tab).' },
            { icon: '📉', title: 'Cloudflare usage and billing', points: [
                'All Virtual Circle sites share one Cloudflare account, on the Workers Paid plan: there\'s no daily limit.',
                '10 million requests a month are included; each extra million costs $0.30, and Cloudflare has no spending cap.',
                'An open page asks the server about 8 times a minute; 👁 Watch live adds about one request a second while it\'s open.',
                'Check the month\'s requests in Cloudflare\'s dashboard, and set a billing notification there.'],
              where: 'Cloudflare → Workers & Pages → the account\'s usage · Manage account → Billing.',
              tip: 'Close Watch live when you\'ve finished watching, and keep idle tabs closed on class days.' },
            { icon: '🎙', title: 'The AI keys', points: [
                'Practice calls, debriefs and live voice use the GEMINI_API_KEY secrets: the plain one and any numbered one (GEMINI_API_KEY1, 2, …).',
                'The keys take turns. One at its limit rests a minute (an hour once its daily quota is gone).',
                'Free limits are per Google Cloud project, so each extra key should come from its own project.',
                'A call refused for the region is sent again from the US through the EA-PA Worker\'s relay (GEMINI_RELAY).',
                'The Call Simulator\'s home shows Admins the live calls now, the last 24 hours and an estimated cost per key.'],
              where: 'Cloudflare → the Pages project → Variables and Secrets.',
              tip: 'Trainees hearing "The line is busy"? Add a key from another Google Cloud project.' },
            { icon: '🔄', title: 'Updates', points: [
                'A change merged on GitHub goes live by itself a minute or two later.',
                'Open pages notice and reload at a quiet moment: never while someone is typing, on a call, or with unsaved library edits.',
                'Nobody needs to tell trainees to refresh; Ctrl+Shift+R gets the new version at once.'],
              where: 'GitHub → team-litigation-lab/CaseManagementTraining.',
              tip: 'Merge changes outside class hours when you can.' },
            { icon: '🗄', title: 'Data and records', points: [
                'One Cloudflare D1 database (tvc-casevine-db): accounts, saved cases and every earlier version, results, library edits, reviews, time, calendar, intakes and the activity log.',
                'One R2 bucket (tvctraining): Doc Hub and intake documents, alert images and clients\' uploaded IDs, 2 MB each.',
                'Deleting a case keeps its earlier versions and its files.',
                'Backups: Cloudflare → D1 → the database → Time Travel restores any minute in the last 30 days.'],
              where: 'Cloudflare → Storage & Databases → D1 · R2.',
              tip: 'An uploaded file opens for whoever uploaded it and Admins (anyone, for one an Admin uploaded), not for anyone with the link.' },
            { icon: '⚠', title: 'Database upkeep', points: [
                'migrate-d1.yml copies the live database into a new one you name, then points the site at it. It refuses the live database\'s name, since it deletes the one it\'s given first.',
                'D1 has no VACUUM: deleted rows\' space is reused, but the file only gets smaller when migrate-d1.yml copies it into a fresh one.',
                'There is no on-demand clearing in CASEVINE any more: nothing deletes old rows on a button press.',
                'To undo a mistake, use D1 Time Travel.'],
              where: 'GitHub → CaseManagementTraining → Actions.',
              tip: 'Don\'t run a database workflow without a plan and a fresh Time Travel point.' },
            { icon: '⚙', title: 'Settings: secrets', points: [
                'MASTER_ADMIN_PASSWORD: the admin password.',
                'SESSION_SECRET: signs everyone\'s sign-in. Changing it signs everyone out and disconnects Google Calendars.',
                'GEMINI_API_KEY and the numbered keys: the practice caller, the debriefs and live voice.',
                'ANTHROPIC_API_KEY: AI reviews of documents and intakes. GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: Google Calendar.'],
              where: 'Cloudflare → Workers & Pages → tvc-casevine → Settings → Variables and Secrets (Production).',
              tip: 'A change takes effect on the next deploy.' },
            { icon: '🎚', title: 'Settings: limits and bindings', points: [
                'CALL_AI_LIMIT: AI requests per person per 10 minutes (150 if not set).',
                'LIVE_MAX_MINUTES (8, the most), LIVE_CALLS_PER_KEY, LIVE_DAILY_MINUTES and LIVE_MODEL: the live voice limits.',
                'Bindings in wrangler.toml, nothing to set by hand: DB (the D1 database), DOCUMENTS (the R2 bucket), GEMINI_RELAY (EA-PA\'s relay).',
                'CLOUDFLARE_API_TOKEN in the repository\'s GitHub secrets is used only by the Migrate D1 workflow.'],
              where: 'Cloudflare → the Pages project → Variables and Secrets · wrangler.toml.',
              tip: 'Set LIVE_DAILY_MINUTES to cap live voice minutes for the whole site.' },
            { icon: '🗓', title: 'Routine', points: [
                'Before a batch: take one practice call yourself; check the 🎙 Live voice panel lists every key; give trainers the password and the Batch ID.',
                'Every training day: nothing left pending in Registrations; the expected trainees online in Monitoring.',
                'Weekly: Server Logs look right.',
                'Monthly: Cloudflare usage and billing; revoke trainers who have left and change the password; Google Cloud billing for the Gemini keys, with a budget alert.'],
              where: 'Master Control · 📞 Call Simulator · Cloudflare and Google Cloud billing.',
              tip: 'A few minutes a day during a batch keeps the site ready.' },
            { icon: '🛠', title: 'When something breaks', points: [
                '"The CASEVINE server isn\'t answering": the site\'s server part is down; check the Cloudflare dashboard for the project.',
                'Admin sign-in "isn\'t set up yet": set MASTER_ADMIN_PASSWORD.',
                'The practice caller "isn\'t set up": add GEMINI_API_KEY. "The line is busy": wait a minute, or add keys.',
                'Intake reviews "not configured": add ANTHROPIC_API_KEY.',
                'A trainee can\'t sign in: check Registrations and Users (pending, suspended or revoked).'],
              where: 'Cloudflare → the Pages project · Master Control.',
              tip: 'Most problems are a missing setting or a limit reached, not the code.' },
            { icon: '📝', title: 'Known gaps', points: [
                'One admin password for the Master Account and every trainer.',
                'An older copy of a case kept in a browser can still overwrite newer changes made on the server.',
                'The database file can\'t shrink in place (D1 has no VACUUM): Migrate D1 copies it into a fresh one.'],
              where: 'README → 🔒 Security → Known gaps.',
              tip: 'Plan around these until they\'re fixed.' }
        ]
    };


    // The deployed version: the page's ETag (it changes with every deploy), shortened.
    let ver = null;
    function version() {
        if (ver) return ver;
        ver = fetch(location.pathname, { method: 'HEAD', cache: 'no-store' })
            .then(r => { const t = (r.headers.get('etag') || '').replace(/^W\//, '').replace(/[^A-Za-z0-9]/g, ''); return t ? 'deploy ' + t.slice(0, 8) : ''; })
            .catch(() => '');
        return ver;
    }
    window.TVC_BLUEPRINT = {
        product: 'CASEVINE™',
        site: 'CASEVINE™',
        file: 'TVC_CASEVINE',
        logo: 'casevine-mark.png',
        brand: 'The Virtual Circle',
        trainee: TRAINEE,
        trainer: TRAINER,
        admin: ADMIN,
        // the Admin blueprint is for the Master Account (who runs the CMS itself), not every trainer
        canAdmin: () => { const s = typeof getSession === 'function' ? getSession() : null; return !!(s && s.userType === 'Admin' && s.username === 'MASTERLEI'); },
        // getSession() answers as a trainee in Trainee view, so an Admin there gets the trainee deck only
        role: () => { const s = typeof getSession === 'function' ? getSession() : null; return !s ? null : s.userType === 'Admin' ? 'trainer' : 'trainee'; },
        version
        // No Blueprint button (the No Blueprint rule): the Main Portal's 🧭 Blueprint page is where the blueprints
        // live. Its "📚 Program blueprints…" menu links here with #/blueprint, which opens the deck for an Admin.
    };
    // #/blueprint: open the Admin's deck once they are signed in (a trainee who follows the link gets nothing)
    const BP_LINK = /^#\/blueprint\/?$/;
    let bpTimer = null;
    function openFromLink() {
        if (!BP_LINK.test(location.hash)) { clearInterval(bpTimer); bpTimer = null; return; }
        const c = window.TVC_BLUEPRINT, s = typeof getSession === 'function' ? getSession() : null;
        if (!s || !window.TVCBlueprint || !c) return;   // not signed in yet: wait
        clearInterval(bpTimer); bpTimer = null;
        if (c.role() !== 'trainer') return;
        history.replaceState(history.state, '', location.pathname + location.search);   // once: a reload doesn't open it again
        TVCBlueprint.open();
    }
    function watchLink() { if (BP_LINK.test(location.hash) && !bpTimer) { bpTimer = setInterval(openFromLink, 400); openFromLink(); } }
    window.addEventListener('hashchange', watchLink);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchLink); else watchLink();
})();
