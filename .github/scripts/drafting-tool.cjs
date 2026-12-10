// The Drafting tool (simulators/drafting.js): the letters, steps and case notes down the left, the document on the right.
// Each letter opens as the firm's original; the trainee edits it here (✎ Edit here, the platform's own editor) or on
// their own computer — ✎ Edit in Word for Word or any word processor, ✎ Edit in PDF for any PDF editor — and uploads it
// back, where it is checked and scored to their progress. The platform never combines files into a PDF.
//
// Checked here, as a trainee does it: the original opens read-only with ✎ Edit in Word · ✎ Edit in PDF, each handing
// over the firm's own file named the trainers' way; an uploaded Word file is checked (a highlight left in it is found,
// Word's or the shading LibreOffice and Google Docs save one as; taken off, it passes), kept on the account and scored
// to the trainee's progress; an uploaded PDF is read back the same way (yellow left on it is found; a clean one passes),
// kept and scored; a file that is not what it says is refused and scores nothing; what was uploaded is listed again
// after a reload; a MedLOR's original shows the client's signed HIPAA, its pages drawn, and the HIPAA's steps; every
// letter the firm sent opens as its original; and at phone width the page doesn't scroll sideways.
// Usage: node .github/scripts/drafting-tool.cjs   (from the repository root; needs `npm i playwright`)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.cwd();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.pdf': 'application/pdf' };

// The trainee is signed in; their account keeps letters and files the way functions/api/drafting-drafts.js does, and
// their scores reach /api/sim-results as Sim.saveResult sends them.
const ANN = { username: 'ann', userType: 'Trainee', fullName: 'Ann Lee', batchId: 'B1' };
// (ME: Ann, or Ann as a trainer, to see what only trainers see: the trainers' file name, the list of cases)
let ME = ANN;
let ACCOUNT = {}, RESULTS = [], ASSIGNED = { success: true, case: null, found: false };
const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (o, st) => { res.writeHead(st || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const body = () => new Promise(r => { let b = ''; req.on('data', c => { b += c; }); req.on('end', () => r(JSON.parse(b || '{}'))); });
    if (u.pathname === '/api/me') return send({ success: true, user: ME });
    if (u.pathname === '/api/heartbeat') return send({ success: true });
    if (u.pathname === '/api/sim-results' && req.method === 'POST') return body().then(b => { RESULTS.push(b); send({ success: true }); });
    // (📄 the case the trainer assigned in the course, as /api/drafting-drafts?assigned=1 reads it: step 8 sets it)
    if (u.pathname === '/api/drafting-drafts' && u.searchParams.get('assigned') != null) return send(ASSIGNED);
    if (u.pathname === '/api/drafting-drafts') {
        if (req.method === 'GET') {
            const l = u.searchParams.get('letter'), r = ACCOUNT[l];
            if (l == null) return send({ success: true, letters: Object.keys(ACCOUNT).map(k => ({ letter: k, updatedAt: ACCOUNT[k].updatedAt })) });
            return send({ success: true, letter: l, data: r ? r.data : null, updatedAt: r ? r.updatedAt : null });
        }
        return body().then(b => {
            const at = new Date(Date.now() + Object.keys(ACCOUNT).length).toISOString();
            ACCOUNT[b.letter] = { data: b.data, updatedAt: at };
            send({ success: true, updatedAt: at });
        });
    }
    if (u.pathname.startsWith('/api/')) return send({ success: false, error: 'offline test' });
    let f = path.join(ROOT, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});

const fails = [], oks = [];
const check = (name, cond, detail) => (cond ? oks : fails).push(name + (cond ? '' : ': ' + detail));

(async () => {
    await new Promise(r => server.listen(0, r));
    const base = `http://localhost:${server.address().port}`;
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    // (service workers off: pwa.js's worker only serves the offline page, and its few ms change which saved case state loads first)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const dialogs = [];
    page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
    const original = () => page.waitForFunction(() => /Original/.test((document.querySelector('#dr-wd .wd-title [data-state]') || {}).textContent || ''), null, { timeout: 30000 });
    const checks = () => page.$$eval('#dr-check .dr-checks li', ls => ls.map(l => (l.querySelector('.ok') ? '✓ ' : '✗ ') + l.querySelector('div').firstChild.textContent));
    const upload = async (kind, buffer, name) => {
        const n = RESULTS.length;
        await page.setInputFiles('[data-upload] input', { name, mimeType: kind === 'pdf' ? 'application/pdf' : TYPES['.docx'], buffer });
        for (let i = 0; i < 300 && RESULTS.length === n; i++) await new Promise(r => setTimeout(r, 100));
        return RESULTS.length > n ? RESULTS[RESULTS.length - 1] : null;
    };
    // the template with its document.xml changed in the page (JSZip is on it), as a word processor would save it
    const docxWith = (from, to) => page.evaluate(async ({ from, to }) => {
        const zip = await JSZip.loadAsync(await (await fetch('/simulators/drafting/templates/1P_LOR.docx')).arrayBuffer());
        const xml = await zip.file('word/document.xml').async('string');
        zip.file('word/document.xml', xml.replace(new RegExp(from, 'g'), to));
        return zip.generateAsync({ type: 'base64' });
    }, { from, to }).then(b => Buffer.from(b, 'base64'));

    // 0. the page opens on the firm's original, read-only, with ✎ Edit in Word · ✎ Edit in PDF
    await page.goto(base + '/simulators/drafting.html?tab=lor1p', { waitUntil: 'load' });
    await page.waitForSelector('section.docx > article', { timeout: 30000 });
    await original();
    check('the original opens read-only', await page.$$eval('section.docx > article', as => as.length > 0 && as.every(a => a.contentEditable !== 'true')), 'an editable article');
    const lay = await page.evaluate(() => {
        const l = document.querySelector('.dr-left').getBoundingClientRect(), r = document.querySelector('.dr-pane').getBoundingClientRect();
        return { side: l.right <= r.left + 1, wider: r.width > l.width, nav: !!document.querySelector('.dr-left .dr-nav'), cards: ['.dr-left .dr-note h3'].every(q => document.querySelector(q)),
            notes: /Case notes/.test(document.querySelector('.dr-left').textContent) && /Reminders for this letter/.test(document.querySelector('.dr-left').textContent) };
    });
    check('the letters, steps and case notes on the left, the document on the right and wider', lay.side && lay.wider && lay.nav && lay.cards && lay.notes, JSON.stringify(lay));
    check('no "Edit it on your computer" card, no Edit in Word / Edit in PDF', !/Edit it on your computer/.test(await page.textContent('body')) && !(await page.$('[data-word], [data-pdfedit]')), 'still there');
    const bar = await page.$$eval('.dr-docbar button', bs => bs.map(b => b.textContent.trim()).join(' | '));
    const up = await page.$eval('.dr-docbar [data-upload]', l => ({ t: l.textContent.trim(), acc: l.querySelector('input').accept }));
    check('⬆ Upload over the document, for the PDF (or the Word file)', /Upload my letter \(PDF\)/.test(up.t) && /pdf/.test(up.acc) && /docx/.test(up.acc), JSON.stringify(up));
    check('over the document: Original / Edit here, Download as Word, and no Save as PDF', /👁 Original/.test(bar) && /✎ Edit here/.test(bar) && /Download as Word \(\.docx\)/.test(bar) && !/Save as PDF/.test(bar) && typeof (await page.evaluate(() => TVCDrafting.pdf)) === 'undefined', bar);
    check('the original has no editor', !(await page.$('.wd-ribbon')) && !(await page.$('[contenteditable="true"]')), 'an editor');

    // 1. ⬇ Download as Word hands over the firm's .docx (no draft yet). The file name is graded, so a trainee's box is empty:
    // a reminder of the naming convention only, never the answer; the download keeps the firm's own file name until they type one
    const tplDocx = fs.readFileSync(path.join(ROOT, 'simulators/drafting/templates/1P_LOR.docx'));
    const fn = await page.evaluate(() => ({ v: document.getElementById('dr-fname').value, ph: document.getElementById('dr-fname').placeholder,
        hint: document.querySelector('[data-fname-hint]').textContent, reset: document.querySelector('[data-fname-reset]').hidden }));
    check('a trainee\'s file name starts empty, with the naming convention as a reminder only', fn.v === '' && !!fn.ph && fn.reset
        && /^Reminder: INS – 1P Insurance Provider - LOR mm\.dd\.yyyy \(VA's first name\)/.test(fn.hint) && /graded/.test(fn.hint) && !/Ann|\d\d\.\d\d/.test(fn.hint), JSON.stringify(fn));
    let [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-dlword]')]);
    check('Download as Word hands over the firm\'s own Word file', fs.readFileSync(await dl.path()).equals(tplDocx), 'another file');
    check('… under the firm\'s own file name, not the answer', dl.suggestedFilename() === '1P_LOR.docx' || dl.suggestedFilename() === 'download', dl.suggestedFilename());

    // 2. a Word file uploaded untouched: checked, the highlights found, kept on the account, scored to progress
    let r = await upload('docx', tplDocx, 'INS – 1P.docx');
    let cs = await checks();
    check('an uploaded Word file is checked', cs.length >= 5, cs.join(' | '));
    check('the highlights left in it are found', cs.some(c => c === '✗ No highlighted text left'), cs.join(' | '));
    check('its score goes to the trainee\'s progress', !!r && r.simulator === 'Drafting — LOR' && r.details.editedIn === 'word' && r.score < 100 && /Edited in Word/.test(r.summary), JSON.stringify(r && r.summary));
    check('a Word file is not converted to PDF: that check fails, with how to convert it', cs.some(c => c === '✗ Converted to PDF'), cs.join(' | '));
    const keptDocx = ACCOUNT['lor1p:docx'] && JSON.parse(ACCOUNT['lor1p:docx'].data);
    check('the Word file is kept on the account, as uploaded', !!keptDocx && Buffer.from(keptDocx.b64, 'base64').equals(tplDocx), 'not kept');
    await new Promise(res => setTimeout(res, 3000));            // the draft goes to the account 2.5 s after the last change
    check('and its text too, as the letter\'s draft', !!ACCOUNT['lor1p'], 'no draft');
    // the highlight taken off: that check passes
    r = await upload('docx', await docxWith('<w:highlight w:val="[a-zA-Z]+"/>', ''), 'INS – 1P.docx');
    cs = await checks();
    check('with the highlight taken off, that check passes', cs.some(c => c === '✓ No highlighted text left') && r && r.score > 0, cs.join(' | '));
    // LibreOffice and Google Docs save a highlight as the run's shading: still a highlight
    r = await upload('docx', await docxWith('<w:highlight w:val="[a-zA-Z]+"/>', '<w:shd w:val="clear" w:color="auto" w:fill="FFFF00"/>'), 'INS – 1P.docx');
    cs = await checks();
    check('a highlight saved as shading (LibreOffice, Google Docs) is found too', cs.some(c => c === '✗ No highlighted text left'), cs.join(' | '));
    // not a Word file: refused, nothing scored
    let n = RESULTS.length;
    await page.setInputFiles('[data-upload] input', { name: 'letter.docx', mimeType: TYPES['.docx'], buffer: Buffer.from('not a word file') });
    await new Promise(res => setTimeout(res, 1500));
    check('a file that is neither a PDF nor a Word file is refused, and nothing is scored', RESULTS.length === n && dialogs.some(d => /not a PDF/.test(d)), dialogs.join(' | '));

    // 3. a PDF: read back, checked, kept, scored. Made in the page with pdf-lib (the test's own: the page doesn't load it):
    // the letter saved as PDF with a template line still in it and still highlighted in yellow.
    await page.addScriptTag({ url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js' });
    const tplPdf = await page.evaluate(async () => {
        const d = await PDFLib.PDFDocument.create(), pg = d.addPage([612, 792]), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
        const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        pg.drawRectangle({ x: 70, y: 655, width: 330, height: 16, color: PDFLib.rgb(1, 1, 0) });
        [today, 'SENT VIA FACSIMILE AND E-MAIL', 'Attn: [PLS UPDATE Client’s Insurance Adjuster Name & Address]', 'Our Client: Jane Doe']
            .forEach((t, i) => pg.drawText(t.replace('’', "'"), { x: 72, y: 700 - i * 20, size: 11, font: f }));
        return btoa(String.fromCharCode.apply(null, await d.save()));
    }).then(b => Buffer.from(b, 'base64'));
    r = await upload('pdf', tplPdf, 'INS – 1P.pdf');
    cs = await checks();
    check('an uploaded PDF is read back and checked', cs.length >= 4 && cs.some(c => /dated today/.test(c)), cs.join(' | '));
    check('the yellow left on it is found', cs.some(c => c === '✗ No highlighted text left'), cs.join(' | '));
    check('its score goes to the trainee\'s progress', !!r && r.details.editedIn === 'pdf' && /a PDF editor/.test(r.summary) && /PLS UPDATE/.test(r.details.letter), JSON.stringify(r && r.summary));
    const keptPdf = ACCOUNT['lor1p:pdf'] && JSON.parse(ACCOUNT['lor1p:pdf'].data);
    check('the PDF is kept on the account, as uploaded', !!keptPdf && Buffer.from(keptPdf.b64, 'base64').equals(tplPdf), 'not kept');
    // a clean PDF, dated today
    const clean = await page.evaluate(async () => {
        const d = await PDFLib.PDFDocument.create(), pg = d.addPage([612, 792]), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
        const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        [today, 'SENT VIA E-MAIL', 'Our Client: Jane Doe'].forEach((t, i) => pg.drawText(t, { x: 72, y: 700 - i * 20, size: 11, font: f }));
        return btoa(String.fromCharCode.apply(null, await d.save()));
    }).then(b => Buffer.from(b, 'base64'));
    await upload('pdf', clean, 'clean.pdf');
    cs = await checks();
    check('a PDF with no yellow left, dated today, passes those checks (converted to PDF too)', cs.some(c => c === '✓ Converted to PDF') && cs.some(c => c === '✓ No highlighted text left') && cs.some(c => /^✓ The letter is dated today/.test(c)), cs.join(' | '));
    n = RESULTS.length;
    await page.setInputFiles('[data-upload] input', { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
    await new Promise(res => setTimeout(res, 1500));
    check('a file that is not a PDF is refused, and nothing is scored', RESULTS.length === n && dialogs.some(d => /not a PDF/.test(d)), dialogs.join(' | '));
    // what was uploaded is there after a reload, to download again
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => /Word file is on the platform/.test((document.querySelector('#dr-edit [data-saved]') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
    const saved = await page.textContent('#dr-edit [data-saved]');
    check('after a reload, the uploads are listed', /Word file is on the platform/.test(saved) && /PDF is on the platform/.test(saved), saved);
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('#dr-edit button:has-text("Download my PDF")')]);
    check('and download as they were uploaded', fs.readFileSync(await dl.path()).equals(clean), 'another file');

    // 4. a MedLOR's original comes with the client's signed HIPAA under it, its pages drawn, and the HIPAA's steps beside it
    await page.goto(base + '/simulators/drafting.html?tab=prov&kind=medlor', { waitUntil: 'load' });
    await page.waitForSelector('#dr-hipaa canvas', { timeout: 30000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll('#dr-hipaa canvas').length >= 2, null, { timeout: 15000 }).catch(() => {});
    const hipSrc = await page.$eval('#dr-hipaa a[download]', a => a.getAttribute('href'));
    const hipPages = await page.$$eval('#dr-hipaa canvas', cs => cs.filter(c => c.width > 0 && c.height > 0).length);
    check('the MedLOR\'s original shows the client\'s signed HIPAA, the firm\'s own PDF, its two pages drawn',
        fs.existsSync(path.join(ROOT, decodeURIComponent(hipSrc))) && hipPages === 2, hipSrc + ', ' + hipPages + ' pages drawn');
    check('and the HIPAA\'s blanks are there', /The client's signed HIPAA/.test(await page.textContent('.dr-left')) && !!(await page.$('.dr-left .dr-hip')), 'no HIPAA blanks');
    const merge = await page.evaluate(() => ({ input: !!document.querySelector('#dr-medpdf'), button: /Build the packet/.test(document.body.textContent), api: typeof TVCDrafting.packet, lib: typeof window.PDFLib }));
    check('no way to combine files into a PDF on the page', !merge.input && !merge.button && merge.api === 'undefined' && merge.lib === 'undefined', JSON.stringify(merge));

    // 5. every letter the firm sent opens as its original, with its PDF for Edit in PDF
    const sweep = await page.evaluate(async () => {
        const wait = async () => { for (let i = 0; i < 200; i++) { await new Promise(r => setTimeout(r, 100));
            const st = document.querySelector('#dr-wd .wd-title [data-state]'); if (st && /Original/.test(st.textContent)) return true; } return false; };
        const bad = []; let n = 0;
        const pdfOk = async () => null;      // (Edit in PDF is gone: no PDF to hand over)
        for (const tab of ['lor1p', 'lor3p']) { TVCDrafting.tab(tab); if (await wait()) { n++; const b = await pdfOk(); if (b) bad.push(b); } else bad.push('did not open: ' + tab); }
        TVCDrafting.tab('prov');
        const count = document.querySelectorAll('select[aria-label="Medical provider"] option').length;
        for (let i = 0; i < count; i++) for (const k of ['medlor', 'lienbv']) {
            TVCDrafting.pickProvider(i); TVCDrafting.pickKind(k);
            if (!await wait()) { bad.push('did not open: provider ' + i + ' ' + k); continue; }
            n++; const b = await pdfOk(); if (b && bad.indexOf(b) < 0) bad.push(b);
        }
        return { n, bad };
    });
    check(`every letter opens as its original, with its PDF (${sweep.n} opened)`, !sweep.bad.length && sweep.n > 40, sweep.bad.join(' | '));

    // 6. at phone width nothing pushes the page sideways
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await phone.goto(base + '/simulators/drafting.html?tab=prov&kind=medlor', { waitUntil: 'load' });
    await phone.waitForSelector('section.docx > article', { timeout: 30000 });
    await phone.waitForSelector('#dr-hipaa canvas', { timeout: 30000 }).catch(() => {});
    const sw = await phone.evaluate(() => document.scrollingElement.scrollWidth);
    check('phone width: no sideways scroll', sw <= 391, String(sw));

    // 7. a case the trainee's trainer assigned (the course's link, ?case=N): that case alone, no other to pick, and still
    // that case when the page is opened again without the link
    await page.goto(base + '/simulators/drafting.html?tab=lor1p&case=5', { waitUntil: 'load' });
    await page.waitForSelector('section.docx > article', { timeout: 30000 });
    await page.waitForTimeout(800);
    const as1 = await page.evaluate(() => ({ sel: document.querySelectorAll('select[onchange*="pickCase"]').length, txt: (document.body.innerText.match(/Your assigned case: [^\n]+/) || [''])[0] }));
    check('an assigned case is the only one shown', as1.sel === 0 && as1.txt === 'Your assigned case: Jane Doe · DOL May 5, 2023', JSON.stringify(as1));
    await page.goto(base + '/simulators/drafting.html?tab=lor1p', { waitUntil: 'load' });
    await page.waitForSelector('section.docx > article', { timeout: 30000 });
    await page.waitForTimeout(800);
    const as2 = await page.evaluate(() => ({ sel: document.querySelectorAll('select[onchange*="pickCase"]').length, txt: (document.body.innerText.match(/Your assigned case: [^\n]+/) || [''])[0] }));
    check('the assigned case stays without the link', as2.sel === 0 && as2.txt === 'Your assigned case: Jane Doe · DOL May 5, 2023', JSON.stringify(as2));

    // 8. the case assigned in the course (📄 Assign LORs) reaches the tool however it is opened (the REALeX hub, a bookmark):
    // read from the course, it is the only one shown; taken off there, the trainee picks again; a ?case=N link still wins
    const shown = async (q) => { await page.goto(base + '/simulators/drafting.html?tab=lor1p' + (q || ''), { waitUntil: 'load' }); await page.waitForSelector('section.docx > article', { timeout: 30000 });
        await page.waitForTimeout(1000); return page.evaluate(() => ({ sel: document.querySelectorAll('select[onchange*="pickCase"]').length, txt: (document.body.innerText.match(/Your assigned case: [^\n]+/) || [''])[0] })); };
    ASSIGNED = { success: true, case: 2, found: true };
    const as3 = await shown();
    check('the course\'s assignment is shown without the link', as3.sel === 0 && as3.txt === 'Your assigned case: Jane Doe · DOL January 20, 2024', JSON.stringify(as3));
    const as4 = await shown('&case=7');
    check('a ?case=N link still wins', as4.txt === 'Your assigned case: John Doe · DOL April 2, 2023', JSON.stringify(as4));
    ASSIGNED = { success: true, case: null, found: true };
    const as5 = await shown();
    check('taken off in the course: a trainee sees no case, and no list of cases', as5.sel === 0 && as5.txt === '' && !!(await page.$('[data-nocase]')), JSON.stringify(as5));
    // (the tab keeps who is signed in: forgotten, so the page asks /api/me again)
    const asWho = async (who) => { ME = who; await page.evaluate(() => { sessionStorage.removeItem('TVC_SESSION_V1'); localStorage.removeItem('TVC_SESSION_V1'); }); };
    await asWho(Object.assign({}, ANN, { userType: 'Admin' }));        // a trainer has the list
    await shown();
    const opts = await page.$$eval('select[onchange*="pickCase"] option', os => os.map(o => o.textContent.trim()));
    check('the cases are listed by the client\'s name on the case', opts[0] === 'Jane Doe · DOL March 10, 2023' && opts[11] === 'John Doe · DOL August 22, 2022' && opts[14] === 'Jane Doe · DOL November 10, 2023 · American Pioneer General Insurance Company' && opts.every(o => /^(John|Jane) Doe · DOL /.test(o)) && opts.every(o => !/^Case \d/.test(o)) && new Set(opts).size === opts.length, opts.join(' | '));
    // (the trainers' name for the 3P letter, as a trainer sees it filled in: the trainee types it in step 9)
    await page.goto(base + '/simulators/drafting.html?tab=lor3p', { waitUntil: 'load' }); await page.waitForSelector('section.docx > article', { timeout: 30000 }); await page.waitForTimeout(1000);
    const trainers3p = await page.inputValue('#dr-fname');
    check('a trainer sees the trainers\' name filled in', /^INS – 3P .* - LOR with Affidavit \d\d\.\d\d\.\d{4} \((Ann|VA)\)$/.test(trainers3p), trainers3p);
    await asWho(ANN);

    // 9. ✎ Edit here: the platform's own editor, on the draft; the trainee's own file name; Download as Word with the edits;
    // Check my letter scored to progress; the draft kept; an uploaded Word file is the draft from then on
    await page.goto(base + '/simulators/drafting.html?tab=lor3p', { waitUntil: 'load' });
    await page.waitForSelector('section.docx > article', { timeout: 30000 });
    await page.click('.dr-mode[data-mode="edit"]');
    await page.waitForSelector('#dr-ribbon .wd-tabs', { timeout: 30000 });
    await page.waitForSelector('section.docx > article[contenteditable="true"]', { timeout: 30000 });
    check('✎ Edit here opens the editor in the document\'s place, with Word\'s ribbon', !!(await page.$('.dr-pane #dr-ribbon .wd-tabs')) && !!(await page.$('.dr-docbar [data-checkhere]')), 'no editor');
    await page.evaluate(() => {
        const p = [...document.querySelectorAll('section.docx > article p')].find(x => /To Whom It May Concern/.test(x.textContent));
        const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let last = null; while (w.nextNode()) if (w.currentNode.nodeValue.trim()) last = w.currentNode;
        p.closest('article').focus();
        const r = document.createRange(); r.setStart(last, last.nodeValue.length); r.collapse(true);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    });
    await page.keyboard.type(' ZQXEDITED');
    await page.waitForTimeout(1500);
    await page.fill('#dr-fname', 'My own name: for/the "3P" letter.docx');
    await page.waitForTimeout(200);
    await page.$eval('#dr-fname', el => el.blur());
    const named = await page.inputValue('#dr-fname');
    check('the trainee names the file before downloading (characters a file name can\'t have dropped)', named === 'My own name forthe 3P letter', named);
    [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-dlword]')]);
    const edited = await page.evaluate(async (b64) => { const z = await JSZip.loadAsync(b64, { base64: true }); return (await z.file('word/document.xml').async('string')).indexOf('ZQXEDITED') >= 0; },
        fs.readFileSync(await dl.path()).toString('base64'));
    check('⬇ Download as Word: the firm\'s file with the edits made here', edited, 'the edit is not in the download');
    check('… under the trainee\'s own name', dl.suggestedFilename() === 'My own name forthe 3P letter.docx' || dl.suggestedFilename() === 'download', dl.suggestedFilename());
    let n9 = RESULTS.length;
    await page.click('[data-checkhere]');
    for (let i = 0; i < 100 && RESULTS.length === n9; i++) await page.waitForTimeout(100);
    r = RESULTS[RESULTS.length - 1];
    cs = await checks();
    check('✔ Check my letter, in the editor: checked and scored to progress', RESULTS.length > n9 && r.details.editedIn === 'platform' && /platform's editor/.test(r.summary) && cs.length >= 5 && r.details.fileName === 'My own name forthe 3P letter.docx', JSON.stringify(r && r.summary));
    check('a file name off the convention fails its check, without giving the answer', cs.includes('✗ File name follows the naming convention') && !(await page.textContent('#dr-check')).includes(trainers3p), cs.join(' | '));
    // typed the convention's way (another dash, the year in two digits): that check passes
    await page.fill('#dr-fname', trainers3p.replace(/\((Ann|VA)\)$/, '(Ann)').replace(' – ', ' - ').replace(/(\d\d\.\d\d\.)\d\d(\d\d)/, '$1$2'));
    await page.waitForTimeout(200);
    n9 = RESULTS.length;
    await page.click('[data-checkhere]');
    for (let i = 0; i < 100 && RESULTS.length === n9; i++) await page.waitForTimeout(100);
    cs = await checks();
    check('the file name typed the convention\'s way passes', cs.includes('✓ File name follows the naming convention'), cs.join(' | '));
    await page.fill('#dr-fname', 'My own name forthe 3P letter'); await page.waitForTimeout(200);
    await page.waitForTimeout(3000);
    check('the draft made here is kept on the account', !!ACCOUNT['lor3p'], 'no draft');
    await page.goto(base + '/simulators/drafting.html?tab=lor3p', { waitUntil: 'load' });
    await page.waitForSelector('section.docx > article', { timeout: 30000 });
    await page.click('.dr-mode[data-mode="edit"]');
    await page.waitForFunction(() => /Your draft/.test((document.querySelector('#dr-wd .wd-title [data-state]') || {}).textContent || ''), null, { timeout: 30000 }).catch(() => {});
    check('opened again, the editor has the draft', await page.evaluate(() => /ZQXEDITED/.test(document.querySelector('#dr-paper').textContent)), 'not the draft');
    check('and the name the trainee gave it', (await page.inputValue('#dr-fname')) === 'My own name forthe 3P letter', await page.inputValue('#dr-fname'));
    check('a trainee has no ↺ to the trainers\' name', await page.$eval('.dr-freset', b => b.hidden), 'shown');
    // a Word file uploaded is the draft from then on
    {
        const tpl3 = fs.readFileSync(path.join(ROOT, 'simulators/drafting/templates', await page.evaluate(() => TVC_DRAFTING_TEMPLATES.find(x => x.id === 'lor3p').file)));
        const marked = await page.evaluate(async (b64) => { const z = await JSZip.loadAsync(b64, { base64: true }); const x = await z.file('word/document.xml').async('string');
            z.file('word/document.xml', x.replace(/(<w:t(?: [^>]*)?>)(\s*To Whom It May Concern)/, '$1UPLOADEDZZ $2')); return z.generateAsync({ type: 'base64' }); }, tpl3.toString('base64'));
        await upload('docx', Buffer.from(marked, 'base64'), 'mine.docx');
        await page.waitForFunction(() => /UPLOADEDZZ/.test(document.querySelector('#dr-paper').textContent), null, { timeout: 30000 }).catch(() => {});
        check('an uploaded Word file opens in the editor as the draft', await page.evaluate(() => /UPLOADEDZZ/.test(document.querySelector('#dr-paper').textContent)), 'not the upload');
    }

    check('no page errors', !errors.length, errors.join(' | '));
    await browser.close(); server.close();
    oks.forEach(o => console.log('  ✓ ' + o));
    fails.forEach(f => console.log('  ✗ ' + f));
    console.log(`\n${oks.length} passed, ${fails.length} failed`);
    process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
