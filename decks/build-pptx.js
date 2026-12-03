/* Build PowerPoint (.pptx) training decks in The Virtual Circle style from the deck JSON files.

     node decks/build-pptx.js                       # every decks/data/*.json (not index.json)
     node decks/build-pptx.js lien-negotiator-role-part-1   # one or more slugs

   Writes decks/pptx/<slug>.pptx. Needs pptxgenjs (npm install pptxgenjs).
   Colors: blue, gold, light purple, light yellow. Logo: The Virtual Circle.
   Every slide keeps the deck's speaker notes. */
'use strict';
const fs = require('fs');
const path = require('path');
const pptxgen = require('pptxgenjs');

const ROOT = __dirname;
const OVERFLOW = [];   // slides whose text is still too long at the smallest size (reported at the end)
let CUR_SLUG = '';
const ASSETS = path.join(ROOT, 'pptx-assets');
const OUT = path.join(ROOT, 'pptx');

const THEME = {
    name: 'The Virtual Circle',
    headFontFace: 'Arial',
    bodyFontFace: 'Arial',
    colors: {
        dk1: '0B1F5E', lt1: 'FFFFFF', dk2: '1E3A8A', lt2: 'FEF9C3',
        accent1: 'F5C451', accent2: '7C3AED', accent3: 'C4B5FD', accent4: '2563EB',
        accent5: 'E0A43A', accent6: 'EDE9FE', hlink: '2563EB', folHlink: '7C3AED',
    },
};

// Slide is 10" x 5.625". Text sizes are picked so the longest slide still fits.
const W = 10, H = 5.625;
const MIN_READABLE = 14;   // body text below this many points makes a slide split into "(continued)" parts
const BODY_X = 0.6, BODY_W = 8.8, BODY_BOTTOM = 5.05;

function lines(text, size, width, em = 0.5) {
    // narrow boxes (two columns, cards) wrap earlier than the average suggests: whole words move down
    const perLine = Math.max(8, (width * 72) / (size * em) * (width < 5 ? 0.88 : 0.96));    // bold Arial, ~0.5em per character
    return Math.max(1, Math.ceil(String(text || '').length / perLine));
}

function titleSize(text, width, maxSize, minSize, maxLines) {
    for (let s = maxSize; s > minSize; s -= 2) if (lines(text, s, width, 0.6) <= maxLines) return s;
    return minSize;
}

function defineLayouts(pres, C) {
    pres.defineSlideMaster({
        title: 'VC Cover',
        background: { path: path.join(ASSETS, 'bg-cover.png') },
        objects: [
            { image: { path: path.join(ASSETS, 'logo-round.png'), x: 6.05, y: 0.95, w: 3.55, h: 3.55, altText: 'The Virtual Circle logo' } },
            { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 1.45, w: 5.3, h: 2.1, bold: true, color: C.background2, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
            { text: { text: 'THE VIRTUAL CIRCLE', options: { x: 0.6, y: 4.35, w: 5.2, h: 0.4, fontSize: 16, bold: true, charSpacing: 4, color: C.accent1, margin: 0 } } },
        ],
    });
    pres.defineSlideMaster({
        title: 'VC Section',
        background: { path: path.join(ASSETS, 'bg-section.png') },
        objects: [
            { image: { path: path.join(ASSETS, 'mark-round.png'), x: 8.85, y: 0.3, w: 0.8, h: 0.8, altText: 'The Virtual Circle logo' } },
            { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 1.9, w: 8.2, h: 1.8, bold: true, color: C.background2, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
        ],
        slideNumber: { x: 9.0, y: 5.15, w: 0.7, h: 0.3, fontSize: 12, bold: true, color: 'C4B5FD', align: 'right' },
    });
    pres.defineSlideMaster({
        title: 'VC Content',
        background: { path: path.join(ASSETS, 'bg-content.png') },
        objects: [
            { image: { path: path.join(ASSETS, 'mark-round.png'), x: 8.85, y: 0.3, w: 0.8, h: 0.8, altText: 'The Virtual Circle logo' } },
            { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.8, w: 8.0, h: 0.95, bold: true, color: C.background2, valign: 'top', align: 'left', margin: 0 }, text: '' } },
        ],
        slideNumber: { x: 9.0, y: 5.15, w: 0.7, h: 0.3, fontSize: 12, bold: true, color: 'C4B5FD', align: 'right' },
    });
}

function addKicker(slide, C, text, x, y) {
    const label = String(text).toUpperCase();
    const w = Math.min(7.6, 0.5 + label.length * 0.14);
    slide.addText(label, {
        shape: 'roundRect', rectRadius: 0.08, x, y, w, h: 0.38, fill: { color: C.accent1 },
        fontSize: 13, bold: true, charSpacing: 2, color: C.text1, align: 'center', valign: 'middle', margin: 0,
        isTextBox: true, objectName: 'Kicker',
    });
}

// A slide too long to fit even at the smallest size becomes two (or more): "<title> (continued)".
// Its blocks are split at a block boundary (a long list at an item), callouts go on the last part,
// and every part keeps the slide's speaker notes.
function splitLong(pres, C, s) {
    if ((s.layout || 'content') !== 'content' || addContent(pres, C, s, 0, '', true)) return [s];
    const items = [];
    (s.blocks || []).forEach((b) => {
        if (b.type === 'list') (b.items || []).forEach((t) => items.push({ type: 'list', items: [t] }));
        else if (b.type === 'cards') (b.items || []).forEach((c) => items.push({ type: 'cards', items: [c] }));
        else items.push(b);
    });
    const tail = items.filter((b) => b.type === 'callout'), body = items.filter((b) => b.type !== 'callout');
    if (body.length < 2) return [s];
    let k = Math.ceil(body.length / 2);
    if (body[k - 1].type === 'h') k -= 1;   // a heading stays with what follows it
    if (k < 1) k = 1;
    const merge = (list) => list.reduce((out, b) => {
        const last = out[out.length - 1];
        if (last && last.type === b.type && (b.type === 'list' || b.type === 'cards')) last.items = last.items.concat(b.items);
        else out.push({ ...b, items: b.items ? b.items.slice() : undefined });
        return out;
    }, []);
    const base = String(s.title || '').replace(/\s*\(continued\)$/i, '');
    const a = { ...s, blocks: merge(body.slice(0, k)) };
    const b = { ...s, title: base + ' (continued)', blocks: merge(body.slice(k)).concat(tail) };
    return splitLong(pres, C, a).concat(splitLong(pres, C, b));
}

// Text blocks (p, h, list) go into one text box; callouts and cards are drawn as shapes below it.
function bodyParagraphs(blocks) {
    const out = [];
    blocks.forEach((b) => {
        if (b.type === 'list') (b.items || []).forEach((t) => out.push({ kind: 'li', text: String(t) }));
        else if (b.type === 'h') out.push({ kind: 'h', text: b.text });
        else if (b.type === 'p') out.push({ kind: 'p', text: b.text });
    });
    return out;
}

function paraHeight(paras, size, width) {
    return paras.reduce((h, p) => h + lines(p.text, p.kind === 'h' ? size + 2 : size, p.kind === 'li' ? width - size * 1.1 / 72 : width) * (p.kind === 'h' ? size + 2 : size) * 1.2 / 72 + size * 0.45 / 72, 0);
}

function calloutOpts(C, c, size, y, h, i) {
    return {
        shape: 'roundRect', rectRadius: 0.12, x: BODY_X, y, w: BODY_W, h,
        fill: { color: C.accent6 }, line: { color: C.accent1, width: 2.5 },
        fontSize: size, bold: true, color: C.text1, valign: 'middle', margin: [6, 14, 6, 14],
        isTextBox: true, objectName: `Callout ${i + 1}`,
    };
}

// probe = true: lay the slide out without drawing it, and only answer whether its text fits.
function addContent(pres, C, s, n, sectionTitle, probe) {
    const slide = probe ? { addText() {} } : pres.addSlide({ masterName: 'VC Content', sectionTitle });
    const top = 0.8;   // the title placeholder's fixed spot; the kicker sits above it
    if (s.kicker) addKicker(slide, C, s.kicker, 0.6, 0.3);
    const title = s.title || '';
    const tSize = titleSize(title, 8.0, 34, 20, 2);
    const tLines = lines(title, tSize, 8.0, 0.6);   // titles: wide caps, so estimate generously
    slide.addText(title, { placeholder: 'title', align: 'left', fontSize: tSize });
    let y = top + tLines * tSize * 1.15 / 72 + 0.25;
    if (s.subtitle) {
        slide.addText(s.subtitle, { x: BODY_X, y, w: BODY_W, h: 0.45, fontSize: 18, bold: true, color: C.accent3, margin: 0, isTextBox: true, objectName: 'Subtitle' });
        y += 0.55;
    }
    const blocks = s.blocks || [];
    const callouts = blocks.filter((b) => b.type === 'callout');
    const cards = blocks.filter((b) => b.type === 'cards').flatMap((b) => b.items || []);
    const paras = bodyParagraphs(blocks);
    const avail = BODY_BOTTOM - y;

    // Pick one size for the whole slide: biggest that fits text, callouts and cards together.
    // A long run of short items goes in two columns, so it stays big instead of shrinking to a crawl.
    const cardCols = cards.length > 1 ? 2 : 1;
    const cardW = (BODY_W - (cardCols - 1) * 0.3) / cardCols;
    const GAP = 0.4, COL_W = (BODY_W - GAP) / 2;
    const calloutH = (sz) => callouts.reduce((h, c) => h + lines(c.text, sz, BODY_W - 0.5) * sz * 1.2 / 72 + 0.4 + 0.15, 0);
    const cardsH = (sz) => {
        let h = 0;
        for (let i = 0; i < cards.length; i += cardCols) {
            const row = cards.slice(i, i + cardCols);
            h += Math.max(...row.map((c) => (c.title ? lines(c.title, sz, cardW - 0.4) * sz * 1.2 / 72 : 0) + lines(c.text, sz * 0.9, cardW - 0.4) * sz * 0.9 * 1.2 / 72)) + 0.35 + 0.2;
        }
        return h;
    };
    // where to split the paragraphs into two columns: the most even split, preferring to start column 2 at a heading
    const splitAt = (sz) => {
        let best = 1, bestScore = Infinity;
        for (let k = 1; k < paras.length; k++) {
            const a = paraHeight(paras.slice(0, k), sz, COL_W), b = paraHeight(paras.slice(k), sz, COL_W);
            const score = Math.max(a, b) - (paras[k].kind === 'h' ? 0.15 : 0) + (paras[k - 1].kind === 'h' ? 1 : 0);
            if (score < bestScore) { bestScore = score; best = k; }
        }
        return best;
    };
    const textH = (sz, cols) => {
        if (!paras.length) return 0;
        if (cols === 1) return paraHeight(paras, sz, BODY_W) + 0.1;
        const k = splitAt(sz);
        return Math.max(paraHeight(paras.slice(0, k), sz, COL_W), paraHeight(paras.slice(k), sz, COL_W)) + 0.1;
    };
    const fits = (sz, cols) => textH(sz, cols) + calloutH(sz) + cardsH(sz) <= avail;
    const fitSize = (cols, floor) => { let sz = 24; while (sz > floor && !fits(sz, cols)) sz -= 1; return sz; };
    let cols = 1, size = fitSize(1, 11);
    if (paras.length >= 4 && !cards.length) {
        const s2 = fitSize(2, 9);
        // two columns when that keeps the text clearly bigger, or when one column cannot hold it at all
        if (s2 >= size + 2 || (!fits(size, 1) && (fits(s2, 2) || s2 >= size))) { cols = 2; size = s2; }
    }
    if (probe) return fits(size, cols) && size >= MIN_READABLE;   // smaller than this: split the slide instead
    if (!fits(size, cols)) OVERFLOW.push(`${CUR_SLUG} slide ${n + 1}`);

    const runsOf = (list) => list.map((p, i) => {
        const last = i === list.length - 1;
        const base = { fontSize: p.kind === 'h' ? size + 2 : size, bold: true, paraSpaceAfter: Math.round(size * 0.45), breakLine: !last };
        if (p.kind === 'h') return { text: p.text, options: { ...base, color: C.accent1 } };
        if (p.kind === 'li') return { text: p.text, options: { ...base, color: C.background1, bullet: { code: '25CF', indent: Math.round(size * 1.1) } } };
        return { text: p.text, options: { ...base, color: C.background1 } };
    });
    // callouts are pinned to the bottom of the slide; the text gets the room above them
    const cH = calloutH(size);
    const textRoom = BODY_BOTTOM - y - cH - cardsH(size);
    if (paras.length) {
        const h = Math.max(0.4, Math.min(textRoom, textH(size, cols)));
        if (cols === 1) {
            slide.addText(runsOf(paras), { x: BODY_X, y, w: BODY_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body' });
        } else {
            const k = splitAt(size);
            slide.addText(runsOf(paras.slice(0, k)), { x: BODY_X, y, w: COL_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body left' });
            slide.addText(runsOf(paras.slice(k)), { x: BODY_X + COL_W + GAP, y, w: COL_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body right' });
        }
        y += h + 0.1;
    }
    let cy = Math.max(y, BODY_BOTTOM - cH + 0.15);
    callouts.forEach((c, i) => {
        const h = lines(c.text, size, BODY_W - 0.5) * size * 1.2 / 72 + 0.4;
        if (!cards.length) { slide.addText(c.text, calloutOpts(C, c, size, cy, h, i)); cy += h + 0.15; }
        else { slide.addText(c.text, calloutOpts(C, c, size, y, h, i)); y += h + 0.15; }
    });
    for (let i = 0; i < cards.length; i += cardCols) {
        const row = cards.slice(i, i + cardCols);
        const h = Math.max(...row.map((c) => (c.title ? lines(c.title, size, cardW - 0.4) * size * 1.2 / 72 : 0) + lines(c.text, size * 0.9, cardW - 0.4) * size * 0.9 * 1.2 / 72)) + 0.35;
        row.forEach((c, j) => {
            const runs = [];
            if (c.title) runs.push({ text: c.title, options: { bold: true, fontSize: size, color: C.accent1, breakLine: true } });
            runs.push({ text: c.text || '', options: { bold: true, fontSize: Math.round(size * 0.9), color: C.background1 } });
            slide.addText(runs, {
                shape: 'roundRect', rectRadius: 0.12, x: BODY_X + j * (cardW + 0.3), y, w: cardW, h,
                fill: { color: C.text1, transparency: 15 }, line: { color: C.accent3, width: 2 },
                valign: 'top', margin: [8, 12, 8, 12], isTextBox: true, objectName: `Card ${i + j + 1}`,
            });
        });
        y += h + 0.2;
    }
    return slide;
}

async function build(slug) {
    CUR_SLUG = slug;
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', slug + '.json'), 'utf8'));
    const pres = new pptxgen();
    pres.layout = 'LAYOUT_16x9';
    pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
    pres.title = deck.title;
    pres.subject = deck.course || 'Training';
    pres.author = 'The Virtual Circle';
    pres.company = 'The Virtual Circle';
    const C = pres.SchemeColor;
    defineLayouts(pres, C);

    let section = 'Introduction';
    pres.addSection({ title: section });
    let n = -1;
    deck.slides.flatMap((s) => splitLong(pres, C, s)).forEach((s) => {
        n += 1;
        const layout = s.layout || (n === 0 ? 'cover' : 'content');
        let slide;
        if (layout === 'cover') {
            slide = pres.addSlide({ masterName: 'VC Cover', sectionTitle: section });
            if (s.kicker) addKicker(slide, C, s.kicker, 0.6, 0.85);
            const t = s.title || deck.title;
            slide.addText(t, { placeholder: 'title', align: 'left', fontSize: titleSize(t, 5.3, 44, 26, 3) });
            if (s.subtitle) slide.addText(s.subtitle, { x: 0.6, y: 3.6, w: 5.3, h: 0.6, fontSize: 18, bold: true, color: C.accent3, margin: 0, isTextBox: true, objectName: 'Subtitle' });
        } else if (layout === 'section') {
            section = s.title || s.kicker || `Part ${n}`;
            pres.addSection({ title: section });
            slide = pres.addSlide({ masterName: 'VC Section', sectionTitle: section });
            if (s.kicker) addKicker(slide, C, s.kicker, 0.6, 1.35);
            const t = s.title || '';
            slide.addText(t, { placeholder: 'title', align: 'left', fontSize: titleSize(t, 8.2, 48, 28, 2) });
            if (s.subtitle) slide.addText(s.subtitle, { x: 0.6, y: 3.8, w: 8.2, h: 0.6, fontSize: 20, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: 'Subtitle' });
        } else {
            slide = addContent(pres, C, s, n, section);
        }
        if (s.notes) slide.addNotes(s.notes);
    });

    fs.mkdirSync(OUT, { recursive: true });
    const file = path.join(OUT, slug + '.pptx');
    await pres.writeFile({ fileName: file });
    if (process.env.APPLY_THEME) await require(process.env.APPLY_THEME).applyTheme(file, THEME);
    console.log(`${file}  (${deck.slides.length} slides)`);
}

(async () => {
    let slugs = process.argv.slice(2);
    if (!slugs.length) slugs = fs.readdirSync(path.join(ROOT, 'data')).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
    for (const slug of slugs) await build(slug);
    if (OVERFLOW.length) console.log(`${OVERFLOW.length} slide(s) may overflow:\n  ` + OVERFLOW.join('\n  '));
})().catch((e) => { console.error(e); process.exit(1); });
