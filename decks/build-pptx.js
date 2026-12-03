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
const BODY_X = 0.6, BODY_W = 8.8, BODY_BOTTOM = 5.05;

function lines(text, size, width, em = 0.5) {
    const perLine = Math.max(8, (width * 72) / (size * em));    // bold Arial, ~0.5em per character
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
    return paras.reduce((h, p) => h + lines(p.text, size, p.kind === 'li' ? width - 0.35 : width) * size * 1.2 / 72 + size * 0.45 / 72, 0);
}

function addContent(pres, C, s, n, sectionTitle) {
    const slide = pres.addSlide({ masterName: 'VC Content', sectionTitle });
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
    let size = 24;
    const cardCols = cards.length > 1 ? 2 : 1;
    const cardW = (BODY_W - (cardCols - 1) * 0.3) / cardCols;
    const need = (sz) => {
        let h = paras.length ? paraHeight(paras, sz, BODY_W) + 0.1 : 0;
        callouts.forEach((c) => { h += lines(c.text, sz, BODY_W - 0.5) * sz * 1.2 / 72 + 0.4 + 0.15; });
        for (let i = 0; i < cards.length; i += cardCols) {
            const row = cards.slice(i, i + cardCols);
            h += Math.max(...row.map((c) => (c.title ? lines(c.title, sz, cardW - 0.4) * sz * 1.2 / 72 : 0) + lines(c.text, sz * 0.9, cardW - 0.4) * sz * 0.9 * 1.2 / 72)) + 0.35 + 0.2;
        }
        return h;
    };
    while (size > 12 && need(size) > avail) size -= 1;

    if (paras.length) {
        const runs = paras.map((p, i) => {
            const last = i === paras.length - 1;
            const base = { fontSize: p.kind === 'h' ? size + 2 : size, bold: true, paraSpaceAfter: Math.round(size * 0.45), breakLine: !last };
            if (p.kind === 'h') return { text: p.text, options: { ...base, color: C.accent1 } };
            if (p.kind === 'li') return { text: p.text, options: { ...base, color: C.background1, bullet: { code: '25CF', indent: 26 } } };
            return { text: p.text, options: { ...base, color: C.background1 } };
        });
        const h = Math.min(avail, paraHeight(paras, size, BODY_W) + 0.1);
        slide.addText(runs, { x: BODY_X, y, w: BODY_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body' });
        y += h + 0.1;
    }
    callouts.forEach((c, i) => {
        const h = lines(c.text, size, BODY_W - 0.5) * size * 1.2 / 72 + 0.4;
        slide.addText(c.text, {
            shape: 'roundRect', rectRadius: 0.12, x: BODY_X, y, w: BODY_W, h,
            fill: { color: C.accent6 }, line: { color: C.accent1, width: 2.5 },
            fontSize: size, bold: true, color: C.text1, valign: 'middle', margin: [6, 14, 6, 14],
            isTextBox: true, objectName: `Callout ${i + 1}`,
        });
        y += h + 0.15;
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
    deck.slides.forEach((s, n) => {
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
})().catch((e) => { console.error(e); process.exit(1); });
