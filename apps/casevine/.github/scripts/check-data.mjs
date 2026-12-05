// CMS Training Library checks (run by .github/workflows/checks.yml).
// The mock cases and Front Desk Drill calls in mock-cases.js are hand-written
// data that the drill scores against, so a typo silently breaks a trainee's
// score. This fails the build when:
//   - a case id repeats, or a case is missing a required field;
//   - a phase, case type, lien type or status, ADR option or facility specialty
//     isn't one the CMS editor offers (it would load blank), or a critical note
//     is empty or longer than 500 characters; a property damage claim option, or a
//     PD photo's area, isn't one the CMS has;
//   - an MVA file has no crash in case-photos.js CRASH, or a crash there names a
//     type, setting, color, area or vehicle it can't draw;
//   - a drill call points at a case that doesn't exist, has an unknown auth
//     code, an answer index outside its options, or no caller voice ('f'/'m');
//   - a caller the key says is verified gave details that don't match the file
//     (or a "not verified" caller's details all match);
//   - two files with the same client name have the same date of loss AND date of
//     birth (the DOL and the DOB are how the front desk tells them apart; a father
//     and son hurt in the same crash share a DOL but not a DOB);
//   - a party row on the Parties Involved tab has no name, or a role, Sex, EMS or
//     Statement value the tab doesn't offer (it would load blank), or a malformed
//     date of birth or phone number;
//   - a file's practice brief (mock-cases.js `practice`) has no brief, no conflict
//     checks, or a step with no points or no "done well";
//   - a case number is missing, repeats, or doesn't look like one the CMS issues
//     (CV-<year>-<type code>-<number>: the type code the editor would give the
//     case type, a year no earlier than the DOL, and a number in the 9xxxxx range
//     the server's counter never reaches), or a drill caller quotes a case number
//     that isn't their file's.
import fs from 'fs';
import path from 'path';
import vm from 'vm';

const ROOT = path.resolve(process.argv[2] || '.');
const problems = [];
const bad = (msg) => problems.push(msg);
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'mock-cases.js'), 'utf8'), ctx);
const { MOCK_CASES = [], DRILL_CALLS = [], MOCK_PROGRAMS = [], MOCK_FIRM = {}, MOCK_NAME_SOUNDS = {} } = ctx.window;

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
// an option's value, or its text when it has none (the status list indents its labels, so the value is what counts)
const optionsIn = (src, id) => { const m = src.match(new RegExp(`id="${id}"[^>]*>([\\s\\S]*?)</select>`)); return m ? [...m[1].matchAll(/<option([^>]*)>([^<]*)</g)].map(o => { const v = o[1].match(/value="([^"]*)"/); return v ? v[1] : o[2].trim(); }) : []; };
const PHASES = optionsIn(html, 'phase-selector');
const TYPES = optionsIn(html, 'main-case-type');
// the Liens tab's types and statuses (app.js) and the ADR tab's options (case-sections.js)
const sections = fs.readFileSync(path.join(ROOT, 'case-sections.js'), 'utf8');
const listIn = (src, name) => { const m = src.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`)); return m ? [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'|"([^"]*)"/g)].map(x => (x[1] !== undefined ? x[1].replace(/\\'/g, "'") : x[2])) : []; };
const LIEN_TYPES = listIn(app, 'LIEN_TYPES'), LIEN_STATUSES = listIn(app, 'LIEN_STATUSES');
// the Parties Involved tab's roles and its rows' dropdowns (case-sections.js)
const PARTY_ROLES = listIn(sections, 'ROLES'), PARTY_SEXES = listIn(sections, 'SEXES'), PARTY_YESNO = listIn(sections, 'YES_NO');
const PARTY_STATEMENTS = [...(sections.match(/<label>Statement<\/label><select[^>]*>([\s\S]*?)<\/select>/) || ['', ''])[1].matchAll(/<option>([^<]*)</g)].map(m => m[1]);
if (!PARTY_ROLES.length || !PARTY_SEXES.length || !PARTY_YESNO.length || !PARTY_STATEMENTS.length) bad('Could not read the Parties Involved roles / Sex / Yes-No / Statement options from case-sections.js; update check-data.mjs');
const ADR = { type: listIn(sections, 'ADR_TYPES'), setBy: listIn(sections, 'ADR_SET_BY'), status: listIn(sections, 'ADR_STATUSES'), attend: listIn(sections, 'ADR_ATTEND') };
if (!LIEN_TYPES.length || !LIEN_STATUSES.length) bad('Could not read LIEN_TYPES / LIEN_STATUSES from app.js; update check-data.mjs');
// the Insurance tab's property damage claim card (keyed: its dropdowns are named by data-k) and the photo areas pd-photos.js draws
const pdCard = (html.match(/id="kx-pd-claim"[\s\S]*?data-k="notes"/) || [''])[0];
const pdOpts = (k) => ((pdCard.match(new RegExp(`<select[^>]*data-k="${k}"[^>]*>([\\s\\S]*?)</select>`)) || ['', ''])[1].match(/<option[^>]*>[^<]*</g) || []).map(o => o.replace(/<option[^>]*>|</g, '').replace(/&#39;|&apos;/g, "'"));
const PD = { against: pdOpts('against'), liability: pdOpts('liability'), status: pdOpts('status'), outcome: pdOpts('outcome') };
// the library's mock photos (case-photos.js): the photo areas it draws and how each vehicle-crash file's crash happened
const photoCtx = {};
vm.createContext(photoCtx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'case-photos.js'), 'utf8'), photoCtx);
const { AREAS: PD_AREAS = [], CRASH = {}, PAINT = {} } = photoCtx.TVCCasePhotos || {};
if (Object.values(PD).some(l => !l.length) || !PD_AREAS.length) bad('Could not read the property damage claim options (index.html #kx-pd-claim) or the photo areas (case-photos.js AREAS); update check-data.mjs');
if (Object.values(ADR).some(l => !l.length)) bad('Could not read the ADR options (ADR_TYPES, ADR_SET_BY, ADR_STATUSES, ADR_ATTEND) from case-sections.js; update check-data.mjs');
const SPECIALTIES = ((app.match(/<select id="sel-\$\{id\}"[\s\S]*?<\/select>/) || [''])[0].match(/<option[^>]*>([^<]*)</g) || []).map(o => o.replace(/<option[^>]*>|</g, ''));
const PROGRAMS = new Set(MOCK_PROGRAMS.map(p => p.id));
// the Primary Injury card's dropdowns (a keyed card: its selects are named by data-k)
const injuryCard = (html.match(/id="kx-injury"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/) || [''])[0];
const injuryOpts = (k) => ((injuryCard.match(new RegExp(`<select[^>]*data-k="${k}"[^>]*>([\\s\\S]*?)</select>`)) || ['', ''])[1].match(/<option[^>]*>[^<]*</g) || [])
    .map(o => { const v = o.match(/value="([^"]*)"/); return v ? v[1] : o.replace(/<option[^>]*>|</g, ''); });
const INJURY_TYPES = injuryOpts('type'), SURGERY = injuryOpts('surgery');
if (!INJURY_TYPES.length || !SURGERY.length) bad('Could not read the Primary Injury card\'s Injury Type / Surgery options from index.html; update check-data.mjs');
if (!PHASES.length || !TYPES.length || !SPECIALTIES.length) bad('Could not read the editor\'s phase / case type / specialty options from index.html and app.js; update check-data.mjs');

const ids = new Set();
for (const c of MOCK_CASES) {
    const where = `${c.id || '(no id)'}`;
    if (!/^MC-\d{2}$/.test(c.id || '')) bad(`${where}: id must look like MC-01`);
    if (ids.has(c.id)) bad(`${where}: duplicate id`);
    ids.add(c.id);
    for (const k of ['summary', 'caseType', 'phase', 'dateOfLoss', 'sol', 'narrative']) if (!c[k]) bad(`${where}: missing ${k}`);
    for (const k of ['name', 'phone', 'dob', 'ssn', 'address']) if (!(c.client || {})[k] && !(k === 'email')) bad(`${where}: client.${k} is missing`);
    if (c.client && c.client.ssn && !/^XXX-XX-\d{4}$/.test(c.client.ssn)) bad(`${where}: SSN must stay masked (XXX-XX-1234)`);
    const inj = c.injury || {};
    if (!String(inj.primary || "").trim()) bad(`${where}: no primary injury (injury.primary)`);
    if (inj.type && !INJURY_TYPES.includes(inj.type)) bad(`${where}: injury type "${inj.type}" isn't an option on the Primary Injury card (${INJURY_TYPES.filter(Boolean).join(', ')})`);
    if (inj.surgery && !SURGERY.includes(inj.surgery)) bad(`${where}: surgery "${inj.surgery}" isn't an option on the Primary Injury card`);
    if (!PHASES.includes(c.phase)) bad(`${where}: phase "${c.phase}" isn't an option in the CMS (${PHASES.join(', ')})`);
    if (!TYPES.includes(c.caseType)) bad(`${where}: case type "${c.caseType}" isn't an option in the CMS`);
    if (c.caseType === 'Others' && !c.caseTypeOther) bad(`${where}: caseType Others needs caseTypeOther`);
    for (const p of c.programs || []) if (!PROGRAMS.has(p)) bad(`${where}: unknown program "${p}"`);
    for (const l of c.liens || []) {
        if (!LIEN_TYPES.includes(l.type)) bad(`${where}: lien type "${l.type}" isn't an option`);
        if (l.status && !LIEN_STATUSES.includes(l.status)) bad(`${where}: lien status "${l.status}" isn't an option (${LIEN_STATUSES.join(', ')})`);
        for (const k of ['notified']) if (l[k] && !/^\d{2}\/\d{2}\/\d{4}$/.test(l[k])) bad(`${where}: lien ${k} must be MM/DD/YYYY`);
    }
    if (c.critical !== undefined && (!String(c.critical).trim() || String(c.critical).length > 500)) bad(`${where}: critical note must be 1–500 characters`);
    if (c.pd && (c.pd.pdClaim || c.pd.pdPhotos)) bad(`${where}: pdClaim / pdPhotos are inside pd: they belong on the case itself`);
    if (c.pd && c.pd.client && !c.pdClaim) bad(`${where}: a file with the client's vehicle (pd) needs its property damage claim (pdClaim)`);
    if (c.pdClaim && !(c.pdPhotos || []).length) bad(`${where}: a file with a property damage claim needs its photos (pdPhotos)`);
    if (c.pdClaim) {
        const pc = c.pdClaim;
        for (const k of Object.keys(PD)) if (pc[k] && !PD[k].includes(pc[k])) bad(`${where}: PD claim ${k} "${pc[k]}" isn't an option (${PD[k].join(', ')})`);
        if (pc.phone && !/^\(555\) 010-\d{4}$/.test(pc.phone)) bad(`${where}: the PD adjuster's phone must be a fictional (555) 010-xxxx number`);
        if (pc.email && !/@[\w-]+(\.[\w-]+)*\.example\.com$/.test(pc.email)) bad(`${where}: the PD adjuster's email must be at an example.com address`);
        for (const k of ['limit', 'deductible', 'estimate']) if (pc[k] && !/^\$ [\d,]+\.\d{2}$/.test(pc[k])) bad(`${where}: PD claim ${k} must look like $ 1,234.56`);
    }
    for (const ph of c.pdPhotos || []) {
        if (!['client', 'other'].includes(ph.vehicle)) bad(`${where}: a PD photo's vehicle must be client or other`);
        if (!PD_AREAS.includes(ph.area)) bad(`${where}: PD photo area "${ph.area}" isn't one case-photos.js draws (${PD_AREAS.join(', ')})`);
        if (ph.vehicle === 'other' && !(c.pd && c.pd.tp)) bad(`${where}: a photo of the other vehicle, but the file has no other vehicle (pd.tp)`);
    }
    for (const a of c.adr || []) {
        for (const k of Object.keys(ADR)) if (a[k] && !ADR[k].includes(a[k])) bad(`${where}: ADR ${k} "${a[k]}" isn't an option (${ADR[k].join(', ')})`);
        if (!a.type || !a.status) bad(`${where}: an ADR entry needs a type and a status`);
        for (const k of ['date', 'brief']) if (a[k] && !/^\d{2}\/\d{2}\/\d{4}$/.test(a[k])) bad(`${where}: ADR ${k} must be MM/DD/YYYY`);
    }
    for (const f of c.facilities || []) if (!SPECIALTIES.includes(f.specialty)) bad(`${where}: facility specialty "${f.specialty}" isn't an option`);
    for (const k of ['dateOfLoss', 'sol']) if (c[k] && !/^\d{2}\/\d{2}\/\d{4}$/.test(c[k])) bad(`${where}: ${k} must be MM/DD/YYYY`);
    // Parties Involved: the file's people (on a multi-vehicle file, the police report's units). The roles are the
    // tab's own, because the conflict check reads them; a row with a bad role or dropdown would load blank.
    for (const x of c.parties || []) {
        const who = `${where}: party ${x.name || '(no name)'}`;
        if (!String(x.name || '').trim()) bad(`${where}: a party row has no name`);
        if (!PARTY_ROLES.includes(x.role)) bad(`${who}: role "${x.role}" isn't one the Parties Involved tab offers (${PARTY_ROLES.join(', ')})`);
        if (x.sex && !PARTY_SEXES.includes(x.sex)) bad(`${who}: sex "${x.sex}" isn't an option (${PARTY_SEXES.join(', ')})`);
        if (x.ems && !PARTY_YESNO.includes(x.ems)) bad(`${who}: EMS "${x.ems}" isn't an option (${PARTY_YESNO.join(', ')})`);
        if (x.statement && !PARTY_STATEMENTS.includes(x.statement)) bad(`${who}: statement "${x.statement}" isn't an option (${PARTY_STATEMENTS.join(', ')})`);
        if (x.dob && !/^\d{2}\/\d{2}\/\d{4}$/.test(x.dob)) bad(`${who}: date of birth must be MM/DD/YYYY`);
        if (x.phone && !/^\(555\) 010-\d{4}$/.test(x.phone)) bad(`${who}: phone must be a fictional (555) 010-xxxx number`);
    }
    // The practice brief (⚖ Practice brief on the case banner): it is what the class works from, so an empty
    // conflict roster or a step with nothing in it would show as a blank panel.
    if (c.practice) {
        const pr = c.practice;
        if (!String(pr.brief || '').trim()) bad(`${where}: practice needs a brief`);
        if (!(pr.conflicts || []).length) bad(`${where}: practice needs the conflict checks to run (practice.conflicts)`);
        for (const x of pr.conflicts || []) for (const k of ['entity', 'role', 'why', 'expect']) if (!String(x[k] || '').trim()) bad(`${where}: practice conflict ${x.entity || '(no entity)'} has no ${k}`);
        if (!(pr.steps || []).length) bad(`${where}: practice needs at least one step (practice.steps)`);
        for (const x of pr.steps || []) {
            if (!String(x.title || '').trim()) bad(`${where}: a practice step has no title`);
            if (!(x.points || []).length) bad(`${where}: practice step "${x.title || ''}" has no points`);
            if (!String(x.check || '').trim()) bad(`${where}: practice step "${x.title || ''}" doesn't say what good work looks like (check)`);
        }
    }
    if (!c.reception || !c.reception.verify || !(c.reception.calls || []).length) bad(`${where}: needs reception.verify and at least one reception call`);
    // a file in litigation names its defense counsel (the 📇 Contacts directory's opposing counsel)
    if (c.lit && !(c.counsel || []).length) bad(`${where}: in litigation but no counsel (the defense counsel: name, firm, represents, phone, email)`);
    for (const o of c.counsel || []) {
        for (const k of ['name', 'firm', 'represents', 'phone']) if (!String(o[k] || '').trim()) bad(`${where}: counsel ${o.name || '(no name)'} has no ${k}`);
        if (o.phone && !/^\(555\) 010-\d{4}$/.test(o.phone)) bad(`${where}: counsel ${o.name}'s phone must be a fictional (555) 010-xxxx number`);
        if (o.email && !/@[\w-]+\.example\.com$/.test(o.email)) bad(`${where}: counsel ${o.name}'s email must be at an example.com address`);
    }
}
const byName = {};
for (const c of MOCK_CASES) {
    const key = String((c.client || {}).name || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const other = (byName[key] = byName[key] || []).find(o => o.dateOfLoss === c.dateOfLoss && o.client.dob === c.client.dob);
    if (other) bad(`${c.id}: same client name, date of loss and date of birth as ${other.id}; files that share a name need a different DOL or DOB`);
    byName[key].push(c);
}
// Case numbers: the Case ID format nextCaseId() issues (functions/_utils.js), with the type code
// currentTypeCode() in app.js gives the case type.
const TYPE_CODES = Object.fromEntries([...((app.match(/const TYPE_CODES = \{([^}]*)\}/) || [])[1] || '').matchAll(/'([^']+)':\s*'([^']+)'/g)].map(m => [m[1], m[2]]));
if (!Object.keys(TYPE_CODES).length) bad('Could not read TYPE_CODES from app.js; update check-data.mjs');
const typeCode = (c) => c.caseType === 'Others' ? (String(c.caseTypeOther || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().substring(0, 4) || 'OTH') : TYPE_CODES[c.caseType];
const numbers = new Map();
for (const c of MOCK_CASES) {
    const m = String(c.caseNumber || '').match(/^CV-(\d{4})-([A-Z0-9]{3,4})-(9\d{5})$/);
    if (!m) { bad(`${c.id}: caseNumber "${c.caseNumber || ''}" must look like CV-2026-MVA-901234 (number in the 9xxxxx range)`); continue; }
    if (numbers.has(m[3])) bad(`${c.id}: case number ${c.caseNumber} repeats ${numbers.get(m[3])}'s number`);
    numbers.set(m[3], c.id);
    if (m[2] !== typeCode(c)) bad(`${c.id}: case number type code ${m[2]} should be ${typeCode(c)} for a ${c.caseType === 'Others' ? c.caseTypeOther : c.caseType} case`);
    if (Number(m[1]) < Number(String(c.dateOfLoss).slice(-4))) bad(`${c.id}: case number year ${m[1]} is before the date of loss`);
}

const AUTH = ['client', 'authorized', 'failed', 'unauthorized', 'business', 'newcaller'];
const dids = new Set();
const has = (v) => v != null && String(v).trim() !== '';
for (const d of DRILL_CALLS) {
    const where = `Drill ${d.id || '(no id)'}`;
    if (dids.has(d.id)) bad(`${where}: duplicate id`);
    dids.add(d.id);
    if (d.mock !== null && !ids.has(d.mock)) bad(`${where}: case ${d.mock} doesn't exist`);
    if (!AUTH.includes(d.auth)) bad(`${where}: unknown auth "${d.auth}"`);
    if (d.mock === null && d.auth !== 'newcaller') bad(`${where}: a caller who isn't on file must be auth "newcaller"`);
    if (!Array.isArray(d.actions) || d.actions.length !== 4) bad(`${where}: needs exactly 4 actions`);
    if (!(d.answer >= 0 && d.answer < (d.actions || []).length)) bad(`${where}: answer index ${d.answer} is out of range`);
    if (!d.opening || !d.why) bad(`${where}: needs an opening line and a why`);
    if (!['f', 'm'].includes(d.voice)) bad(`${where}: voice must be 'f' or 'm' (the caller's voice on a live call)`);
    const c = MOCK_CASES.find(x => x.id === d.mock);
    for (const quoted of String(d.opening || '').match(/CV-\d{4}-[A-Z0-9]{3,4}-\d{6}/g) || []) {
        if (!c || quoted !== c.caseNumber) bad(`${where}: the caller quotes case number ${quoted}, but ${d.mock || 'their (no) file'}'s is ${c ? c.caseNumber : 'none'}`);
    }
    if (c && ['client', 'authorized', 'failed'].includes(d.auth)) {
        const g = d.gives || {};
        const dobOk = has(g.dob) && String(g.dob).includes(c.client.dob);
        const ssnOk = has(g.ssn4) && String(g.ssn4).includes(c.client.ssn.slice(-4));
        const street = has(g.address) ? String(g.address).split(',')[0].trim().toLowerCase() : '';
        const addrOk = /^\d/.test(street) && c.client.address.toLowerCase().startsWith(street);
        const verified = dobOk && (ssnOk || addrOk);
        if (d.auth !== 'failed' && !verified) bad(`${where}: the key says "${d.auth}" but the caller's DOB plus address or SSN last 4 don't match ${c.id}`);
        if (d.auth === 'failed' && verified) bad(`${where}: the key says "failed" but the caller's details match ${c.id}`);
    }
}

// Hard-to-say names: one word each, with how it's said and how it sounds written down
// (different from the real spelling, or the text drill would give the spelling away).
for (const [w, v] of Object.entries(MOCK_NAME_SOUNDS)) {
    if (!/^[A-Z][a-z]+$/.test(w)) bad(`MOCK_NAME_SOUNDS: "${w}" must be one capitalized word`);
    if (!v || !has(v.say) || !has(v.heard)) bad(`MOCK_NAME_SOUNDS.${w}: needs say and heard`);
    else if (v.heard.toLowerCase() === w.toLowerCase()) bad(`MOCK_NAME_SOUNDS.${w}: heard is the same as the spelling`);
}

// every MVA file has its crash (case-photos.js CRASH: the scene and, without a pd block, its vehicle photos), and every crash is a file's
const CRASH_TYPES = ['rear-end', 't-bone', 'head-on', 'sideswipe', 'backing', 'pedestrian', 'chain', 'hit-and-run', 'left-turn'];
const SETTINGS = ['intersection', 'highway', 'road', 'parking', 'gas station', 'crosswalk'];
for (const c of MOCK_CASES) if (c.caseType === 'MVA' && !CRASH[c.id]) bad(`${c.id}: an MVA file needs its crash in case-photos.js CRASH (for the crash-scene photo)`);
for (const [id, cr] of Object.entries(CRASH)) {
    const c = MOCK_CASES.find(x => x.id === id), where = `case-photos.js CRASH ${id}`;
    if (!c) { bad(`${where}: no such mock case`); continue; }
    if (!CRASH_TYPES.includes(cr.type)) bad(`${where}: type "${cr.type}" isn't one it draws (${CRASH_TYPES.join(', ')})`);
    if (!SETTINGS.includes(cr.setting)) bad(`${where}: setting "${cr.setting}" isn't one it draws (${SETTINGS.join(', ')})`);
    if (!cr.place) bad(`${where}: where did it happen (place)?`);
    for (const who of ['client', 'other', 'third']) {
        const v = cr[who]; if (!v) continue;
        if (v.color && !PAINT[v.color]) bad(`${where}: ${who}'s color "${v.color}" isn't one it paints (${Object.keys(PAINT).join(', ')})`);
        if (v.hit && !PD_AREAS.includes(v.hit)) bad(`${where}: ${who} hit at "${v.hit}" isn't an area (${PD_AREAS.join(', ')})`);
        if (!v.label && !(c.pd && (who === 'client' ? c.pd.client : who === 'other' ? c.pd.tp : null))) bad(`${where}: ${who} needs a label (the file's pd block doesn't describe it)`);
    }
    const needsVehicles = { pedestrian: ['other'], 'hit-and-run': ['client'], chain: ['client', 'other', 'third'] }[cr.type] || ['client', 'other'];
    for (const who of needsVehicles) if (!cr[who]) bad(`${where}: a ${cr.type} crash needs the ${who} vehicle`);
    if (!(c.pdPhotos || []).length && !(cr.photos || []).length) bad(`${where}: a file without pdPhotos needs its vehicle photos (photos)`);
    for (const ph of cr.photos || []) {
        if (!['client', 'other'].includes(ph.vehicle) || !cr[ph.vehicle]) bad(`${where}: a photo of the ${ph.vehicle} vehicle, which the crash doesn't have`);
        if (!PD_AREAS.includes(ph.area)) bad(`${where}: photo area "${ph.area}" isn't an area (${PD_AREAS.join(', ')})`);
    }
}

console.log(`Checked ${MOCK_CASES.length} mock cases and ${DRILL_CALLS.length} drill calls.`);
if (problems.length) { console.log(`\n${problems.length} problem(s):\n`); problems.forEach((p, i) => console.log(`${i + 1}. ${p}`)); process.exit(1); }
console.log('All good.');
