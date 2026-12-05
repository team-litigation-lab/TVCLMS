/* Build PowerPoint (.pptx) training decks in The Virtual Circle style from the deck JSON files.

     node decks/build-pptx.js                       # every decks/data/*.json (not index.json)
     node decks/build-pptx.js lien-negotiator-role-part-1   # one or more slugs

   Writes decks/pptx/<slug>.pptx. Needs pptxgenjs (npm install pptxgenjs).
   Set APPLY_THEME=<pptx skill>/scripts/apply_theme.js to write the theme colors into each deck.

   Design: modern and restrained, deep blue dominant. A full-bleed deep-blue cover with the Virtual Circle logo
   inside thin hairline rings (one gold); deep-blue section dividers with quiet lavender hairline rings and the
   part number in gold; light-yellow content pages with big bold navy Cambria titles, bold Calibri body text,
   small blue square bullets, a small logo mark top right and a quiet footer. Kickers are small caps labels led
   by a short gold rule. Callouts are deep-blue panels; cards are lavender tints.
   Background images: decks/pptx-assets/bg-cover.jpg and bg-section.jpg (one per layout, shared by every slide).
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

const HEAD_FONT = 'Cambria', BODY_FONT = 'Calibri';
const THEME = {
    name: 'The Virtual Circle',
    headFontFace: HEAD_FONT,
    bodyFontFace: BODY_FONT,
    colors: {
        dk1: '0B1F5E', lt1: 'FFFFFF', dk2: '1E40AF', lt2: 'FEF9C3',
        accent1: 'F5C451', accent2: '7C3AED', accent3: 'A78BFA', accent4: '2563EB',
        accent5: 'E0A43A', accent6: 'DDD6FE', hlink: '2563EB', folHlink: '7C3AED',
    },
};
// colors with no theme slot
const LAVENDER = 'EDE9FE', CREAM = 'FFFDF0';

// Slide is 10" x 5.625".
const W = 10, H = 5.625;
const MIN_READABLE = 14;   // body text below this many points makes a slide split into "(continued)" parts
const MAX_BODY = 28;       // biggest body size
const BODY_X = 0.6, BODY_W = 8.8, BODY_BOTTOM = 5.0;
const TITLE_W = 8.1;
const LH = 1.22;           // line height (Calibri / Cambria single spacing), in ems
const SECTION_W = 6.6, SECTION_TITLE_H = 1.8, SECTION_TITLE_BOTTOM = 3.3, SECTION_LONG_TITLE_BOTTOM = 2.3, SECTION_TEXT_BOTTOM = 4.45;

// ---- text measuring: advance widths (1/1000 em) of Calibri Bold and Cambria Bold for ASCII 32..126 ----
const WIDTHS = {
    body: '226,326,438,498,507,729,705,233,312,312,498,498,258,306,267,430,507,507,507,507,507,507,507,507,507,507,276,276,498,498,498,463,898,606,561,529,630,488,459,637,631,267,331,547,423,874,659,676,532,686,563,473,495,653,591,906,551,520,478,325,430,325,498,498,300,494,537,418,537,503,316,474,537,246,255,480,246,813,537,538,537,537,355,399,347,537,473,745,459,474,397,344,475,344,498',
    head: '220,335,422,618,543,976,740,251,408,408,453,592,232,311,230,505,533,458,507,508,553,520,538,494,556,534,280,280,592,592,592,452,921,653,634,551,664,559,534,586,719,358,340,680,541,845,686,647,593,647,640,473,587,695,632,959,616,587,554,368,505,368,592,371,184,525,568,450,570,513,335,508,600,308,297,589,311,891,604,530,573,559,454,444,365,609,519,779,525,521,464,393,320,393,592',
};
const EXTRA = { '’': 258, '‘': 258, '“': 435, '”': 435, '–': 500, '—': 1000, '…': 772, ' ': 226 };
const TABLE = {};
Object.keys(WIDTHS).forEach((k) => { TABLE[k] = WIDTHS[k].split(',').map(Number); });
function charW(ch, font) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return TABLE[font][c - 32];
    if (EXTRA[ch]) return EXTRA[ch];
    if (c === 0xFE0F || c === 0x200D || c === 0x20E3 || (c >= 0x0300 && c < 0x0370)) return 0;   // joiners, variation selectors, combining marks
    if (c >= 0xD800 || ch.length > 1 || (c >= 0x2190 && c <= 0x2BFF)) return 1250;   // arrows, symbols, emoji: wide
    return 600;   // anything else: assume a wide letter
}
function wordW(word, size, font, spacing = 0) {
    let w = 0;
    for (const ch of word) w += charW(ch, font);
    return w * size / 1000 + spacing * word.length;
}
// How many lines `text` wraps to at `size` points in a box `width` inches wide (greedy, like PowerPoint).
function lines(text, size, width, font = 'body') {
    const room = width * 72 * 0.96;   // a little slack: PowerPoint and LibreOffice do not wrap identically
    const space = charW(' ', font) * size / 1000;
    let total = 0;
    String(text || '').split('\n').forEach((para) => {
        let n = 1, cur = 0;
        para.split(/\s+/).filter(Boolean).forEach((word) => {
            let ww = wordW(word, size, font);
            if (cur > 0 && cur + space + ww <= room) { cur += space + ww; return; }
            if (cur > 0) n += 1;
            while (ww > room) { n += 1; ww -= room; }   // a word longer than the line breaks mid-word
            cur = ww;
        });
        total += n;
    });
    return Math.max(1, total);
}
const lineH = (size) => size * LH / 72;
const pad = (l, t, r, b) => [l, r, b, t];   // pptxgenjs text margin order is [left, right, bottom, top], in points

function titleSize(text, width, maxSize, minSize, maxLines) {
    for (let s = maxSize; s > minSize; s -= 2) if (lines(text, s, width, 'head') <= maxLines) return s;
    return minSize;
}

function brand(color, x, y, w) {
    return { text: { text: 'THE VIRTUAL CIRCLE', options: { x, y, w, h: 0.3, fontSize: 11, bold: true, fontFace: BODY_FONT, charSpacing: 4, color, valign: 'middle', margin: 0 } } };
}
function defineLayouts(pres, C) {
    pres.defineSlideMaster({
        title: 'VC Cover',
        background: { path: path.join(ASSETS, 'bg-cover.jpg') },
        objects: [
            { image: { path: path.join(ASSETS, 'logo-round.png'), x: 6.05, y: 1.31, w: 3.0, h: 3.0, altText: 'The Virtual Circle logo' } },
            { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 1.5, w: 4.7, h: 2.1, bold: true, fontFace: HEAD_FONT, color: C.background1, valign: 'middle', align: 'left', margin: 0 }, text: '' } },
            brand(C.accent3, 0.6, 4.85, 4.0),
        ],
    });
    // section dividers: the title sits on a fixed baseline (anchored at its bottom), the part number and kicker
    // above it and the subtitle below; "VC Section Long" lifts the title for a long subtitle
    [['VC Section', SECTION_TITLE_BOTTOM], ['VC Section Long', SECTION_LONG_TITLE_BOTTOM]].forEach(([name, bottom]) => pres.defineSlideMaster({
        title: name,
        background: { path: path.join(ASSETS, 'bg-section.jpg') },
        objects: [
            { image: { path: path.join(ASSETS, 'mark-round.png'), x: 0.6, y: 4.78, w: 0.42, h: 0.42, altText: 'The Virtual Circle logo' } },
            brand(C.accent3, 1.15, 4.84, 4.0),
            { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: bottom - SECTION_TITLE_H, w: SECTION_W, h: SECTION_TITLE_H, bold: true, fontFace: HEAD_FONT, color: C.background1, valign: 'bottom', align: 'left', margin: 0 }, text: '' } },
        ],
    }));
    pres.defineSlideMaster({
        title: 'VC Content',
        background: { color: CREAM },
        objects: [
            { image: { path: path.join(ASSETS, 'mark-round.png'), x: 8.92, y: 0.3, w: 0.48, h: 0.48, altText: 'The Virtual Circle logo' } },
            { placeholder: { options: { name: 'title', type: 'title', x: BODY_X, y: 0.75, w: TITLE_W, h: 1.15, bold: true, fontFace: HEAD_FONT, color: C.text1, valign: 'top', align: 'left', margin: 0 }, text: '' } },
            brand(C.text2, BODY_X, 5.12, 4.0),
        ],
        slideNumber: { x: 8.9, y: 5.12, w: 0.5, h: 0.3, fontSize: 11, bold: true, fontFace: BODY_FONT, color: C.text1, align: 'right', valign: 'middle', margin: 0 },
    });
}

// kicker: small caps label led by a short gold rule
function addKicker(slide, C, text, x, y, color) {
    const label = String(text).toUpperCase();
    const w = Math.min(8.0, wordW(label, 14, 'body', 3) / 72 + 0.1);
    slide.addShape('rect', { x, y: y + 0.165, w: 0.38, h: 0.03, fill: { color: C.accent1 }, line: { type: 'none' }, objectName: 'Kicker rule' });
    slide.addText(label, {
        x: x + 0.52, y, w, h: 0.36, fontSize: 14, bold: true, fontFace: BODY_FONT, charSpacing: 3, color, valign: 'middle', margin: 0,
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
        else if (b.type === 'callout' && String(b.text || '').split('\n').length >= 6) {
            // a long multi-line callout (a letter, an address block) may run over two slides, cut between lines
            const ls = String(b.text).split('\n'), h = Math.ceil(ls.length / 2);
            items.push({ ...b, text: ls.slice(0, h).join('\n'), flow: true }, { ...b, text: ls.slice(h).join('\n'), flow: true });
        } else items.push(b);
    });
    const tail = items.filter((b) => b.type === 'callout' && !b.flow), body = items.filter((b) => b.type !== 'callout' || b.flow);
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

const BULLET_IN = (size) => size * 1.15 / 72;
const paraGap = (size) => Math.round(size * 0.38);
function paraHeight(paras, size, width) {
    return paras.reduce((h, p, i) => {
        const sz = p.kind === 'h' ? size + 2 : size;
        const w = p.kind === 'li' ? width - BULLET_IN(size) : width;
        return h + lines(p.text, sz, w) * lineH(sz) + (i < paras.length - 1 ? paraGap(size) / 72 : 0);
    }, 0);
}

// callouts: deep-blue panel, light-yellow text, a gold hairline frame
const CALLOUT_PAD_L = 0.25, CALLOUT_PAD_R = 0.25, CALLOUT_PAD_V = 9;   // inches, inches, points
const calloutTextW = () => BODY_W - CALLOUT_PAD_L - CALLOUT_PAD_R;
const calloutBoxH = (c, size) => lines(c.text, size, calloutTextW()) * lineH(size) + (2 * CALLOUT_PAD_V) / 72 + 0.06;
function drawCallout(slide, C, c, size, y, h, i) {
    slide.addText(c.text, {
        shape: 'rect', x: BODY_X, y, w: BODY_W, h,
        fill: { color: C.text1 }, line: { color: C.accent1, width: 0.75 },
        fontSize: size, bold: true, fontFace: BODY_FONT, color: C.background2, valign: 'middle',
        margin: pad(CALLOUT_PAD_L * 72, CALLOUT_PAD_V, CALLOUT_PAD_R * 72, CALLOUT_PAD_V),
        isTextBox: true, objectName: `Callout ${i + 1}`,
    });
}

// cards: lavender tint, blue title, navy text
const CARD_PAD_H = 11, CARD_PAD_V = 9;   // points
const CARD_GAP = 0.25;
const cardTextW = (cardW) => cardW - (2 * CARD_PAD_H) / 72;
const cardH = (c, size, cardW) => (c.title ? lines(c.title, size + 1, cardTextW(cardW)) * lineH(size + 1) + 3 / 72 : 0)
    + (c.text ? lines(c.text, size, cardTextW(cardW)) * lineH(size) : 0) + (2 * CARD_PAD_V) / 72 + 0.06;

// probe = true: lay the slide out without drawing it, and only answer whether its text fits.
function addContent(pres, C, s, n, sectionTitle, probe) {
    const slide = probe ? { addText() {}, addShape() {} } : pres.addSlide({ masterName: 'VC Content', sectionTitle });
    const top = 0.75;   // the title placeholder's fixed spot; the kicker sits above it
    if (s.kicker && !probe) addKicker(slide, C, s.kicker, BODY_X, 0.3, C.text2);
    const title = s.title || '';
    // one line at 28pt or more beats two lines at 36pt: the body gets the room
    let tSize = titleSize(title, TITLE_W, 36, 28, 1);
    if (lines(title, tSize, TITLE_W, 'head') > 1) tSize = titleSize(title, TITLE_W, 32, 24, 2);
    const tLines = lines(title, tSize, TITLE_W, 'head');
    slide.addText(title, { placeholder: 'title', align: 'left', fontSize: tSize });
    let y = top + tLines * tSize * 1.17 / 72 + 0.22;
    if (s.subtitle) {
        const sl = lines(s.subtitle, 18, BODY_W);
        slide.addText(s.subtitle, { x: BODY_X, y, w: BODY_W, h: sl * lineH(18) + 0.02, fontSize: 18, bold: true, fontFace: BODY_FONT, color: C.text2, margin: 0, valign: 'top', isTextBox: true, objectName: 'Subtitle' });
        y += sl * lineH(18) + 0.15;
    }
    const blocks = s.blocks || [];
    const callouts = blocks.filter((b) => b.type === 'callout');
    const cards = blocks.filter((b) => b.type === 'cards').flatMap((b) => b.items || []);
    const paras = bodyParagraphs(blocks);
    const avail = BODY_BOTTOM - y;
    const GAP = 0.4, COL_W = (BODY_W - GAP) / 2;
    const BLOCK_GAP = 0.2;

    const calloutH = (sz) => callouts.reduce((h, c) => h + calloutBoxH(c, sz) + BLOCK_GAP, 0);
    const cardLayout = (cols) => ({ cols, w: (BODY_W - (cols - 1) * CARD_GAP) / cols });
    const cardsH = (sz, L) => {
        let h = 0;
        for (let i = 0; i < cards.length; i += L.cols) h += Math.max(...cards.slice(i, i + L.cols).map((c) => cardH(c, sz, L.w))) + CARD_GAP;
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
        if (cols === 1) return paraHeight(paras, sz, BODY_W) + 0.08;
        const k = splitAt(sz);
        return Math.max(paraHeight(paras.slice(0, k), sz, COL_W), paraHeight(paras.slice(k), sz, COL_W)) + 0.08;
    };
    const textBlockH = (sz, cols) => (paras.length ? textH(sz, cols) + BLOCK_GAP : 0);
    const fits = (sz, cols, L) => textBlockH(sz, cols) + calloutH(sz) + (cards.length ? cardsH(sz, L) : 0) - BLOCK_GAP <= avail;
    const fitSize = (cols, L, floor) => { let sz = MAX_BODY; while (sz > floor && !fits(sz, cols, L)) sz -= 1; return sz; };

    // Pick one size for the whole slide: the biggest that fits text, callouts and cards together.
    // Cards go two (or three) across; a long run of short items goes in two columns, so it stays big.
    let L = cardLayout(cards.length > 1 ? 2 : 1);
    if (cards.length >= 3 && cards.length % 3 === 0) {
        const L3 = cardLayout(3);
        if (fitSize(1, L3, 11) > fitSize(1, L, 11)) L = L3;
    }
    let cols = 1, size = fitSize(1, L, 11);
    if (paras.length >= 4 && !cards.length) {
        const s2 = fitSize(2, L, 9);
        // two columns when that keeps the text clearly bigger, or when one column cannot hold it at all
        if (s2 >= size + 3 || (!fits(size, 1, L) && (fits(s2, 2, L) || s2 >= size))) { cols = 2; size = s2; }
    }
    if (probe) return fits(size, cols, L) && size >= MIN_READABLE;   // smaller than this: split the slide instead
    if (!fits(size, cols, L)) OVERFLOW.push(`${CUR_SLUG} slide ${n + 1} (${size}pt)`);

    const runsOf = (list) => list.map((p, i) => {
        const last = i === list.length - 1;
        const base = { fontSize: p.kind === 'h' ? size + 2 : size, bold: true, fontFace: BODY_FONT, paraSpaceAfter: last ? 0 : paraGap(size), breakLine: !last };
        if (p.kind === 'h') return { text: p.text, options: { ...base, color: C.text2 } };
        if (p.kind === 'li') return { text: p.text, options: { ...base, color: C.text1, bullet: { code: '25A0', indent: Math.round(size * 1.15) } } };
        return { text: p.text, options: { ...base, color: C.text1 } };
    });
    // callouts are pinned to the bottom of the slide (when there are no cards); the text gets the room above them
    const cH = calloutH(size);
    if (paras.length) {
        const h = textH(size, cols);
        if (cols === 1) {
            slide.addText(runsOf(paras), { x: BODY_X, y, w: BODY_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body' });
        } else {
            const k = splitAt(size);
            slide.addText(runsOf(paras.slice(0, k)), { x: BODY_X, y, w: COL_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body left' });
            slide.addText(runsOf(paras.slice(k)), { x: BODY_X + COL_W + GAP, y, w: COL_W, h, valign: 'top', margin: 0, isTextBox: true, objectName: 'Body right' });
        }
        y += h + BLOCK_GAP;
    }
    let cy = Math.max(y, BODY_BOTTOM - cH + BLOCK_GAP);
    callouts.forEach((c, i) => {
        const h = calloutBoxH(c, size);
        if (!cards.length) { drawCallout(slide, C, c, size, cy, h, i); cy += h + BLOCK_GAP; }
        else { drawCallout(slide, C, c, size, y, h, i); y += h + BLOCK_GAP; }
    });
    for (let i = 0; i < cards.length; i += L.cols) {
        const row = cards.slice(i, i + L.cols);
        const h = Math.max(...row.map((c) => cardH(c, size, L.w)));
        row.forEach((c, j) => {
            const k = i + j;
            const runs = [];
            if (c.title) runs.push({ text: c.title, options: { bold: true, fontSize: size + 1, fontFace: BODY_FONT, color: C.text2, paraSpaceAfter: 3, breakLine: !!c.text } });
            if (c.text) runs.push({ text: c.text, options: { bold: true, fontSize: size, fontFace: BODY_FONT, color: C.text1 } });
            slide.addText(runs, {
                shape: 'rect', x: BODY_X + j * (L.w + CARD_GAP), y, w: L.w, h,
                fill: { color: LAVENDER }, line: { type: 'none' },
                valign: 'top', margin: pad(CARD_PAD_H, CARD_PAD_V, CARD_PAD_H, CARD_PAD_V), isTextBox: true, objectName: `Card ${k + 1}`,
            });
        });
        y += h + CARD_GAP;
    }
    return slide;
}

// pptxgenjs cannot color or size a bullet apart from its text: make every square bullet blue and a little smaller.
async function blueBullets(file) {
    let JSZip;
    try { JSZip = require('jszip'); } catch (e) { return; }   // comes with pptxgenjs; without it bullets keep the text color
    const zip = await JSZip.loadAsync(fs.readFileSync(file));
    const names = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    for (const f of names) {
        const xml = await zip.file(f).async('string');
        const out = xml.split('<a:buSzPct val="100000"/><a:buChar char="&#x25A0;"/>').join('<a:buClr><a:schemeClr val="accent4"/></a:buClr><a:buSzPct val="80000"/><a:buChar char="&#x25A0;"/>');
        if (out !== xml) zip.file(f, out);
    }
    fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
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

    let section = 'Introduction', part = 0;
    pres.addSection({ title: section });
    let n = -1;
    const all = deck.slides.flatMap((s) => splitLong(pres, C, s));
    all.forEach((s) => {
        n += 1;
        const layout = s.layout || (n === 0 ? 'cover' : 'content');
        let slide;
        if (layout === 'cover') {
            slide = pres.addSlide({ masterName: 'VC Cover', sectionTitle: section });
            if (s.kicker) addKicker(slide, C, s.kicker, 0.6, 1.0, C.accent6);
            const t = s.title || deck.title;
            // two lines as big as 44pt, else three lines at up to 38pt (the title box holds three of those)
            let cs = titleSize(t, 4.7, 44, 34, 2);
            if (lines(t, cs, 4.7, 'head') > 2) cs = titleSize(t, 4.7, 38, 24, 3);
            slide.addText(t, { placeholder: 'title', align: 'left', fontSize: cs });
            if (s.subtitle) {
                const sz = lines(s.subtitle, 18, 4.7) <= 2 ? 18 : 16;
                slide.addText(s.subtitle, { x: 0.6, y: 3.72, w: 4.7, h: 0.72, fontSize: sz, bold: true, fontFace: BODY_FONT, color: C.accent6, margin: 0, valign: 'top', isTextBox: true, objectName: 'Subtitle' });
            }
        } else if (layout === 'section') {
            section = s.title || s.kicker || `Part ${n}`;
            part += 1;
            pres.addSection({ title: section });
            const t = s.title || '';
            let ts = titleSize(t, SECTION_W, 44, 28, 2);
            if (lines(t, ts, SECTION_W, 'head') > 2) ts = titleSize(t, SECTION_W, 30, 24, 3);
            const tH = lines(t, ts, SECTION_W, 'head') * ts * 1.17 / 72;
            // subtitle: biggest size (20 down to 14) that fits under the title; a long one gets the lifted layout
            const SUB_W = 6.0, subH = (sz) => lines(s.subtitle, sz, SUB_W) * lineH(sz);
            let bottom = SECTION_TITLE_BOTTOM, ss = 20;
            if (s.subtitle) {
                while (ss > 14 && subH(ss) > SECTION_TEXT_BOTTOM - bottom - 0.15) ss -= 1;
                if (subH(ss) > SECTION_TEXT_BOTTOM - bottom - 0.15) {
                    bottom = SECTION_LONG_TITLE_BOTTOM; ss = 20;
                    while (ss > 14 && subH(ss) > SECTION_TEXT_BOTTOM - bottom - 0.15) ss -= 1;
                    if (subH(ss) > SECTION_TEXT_BOTTOM - bottom - 0.15) OVERFLOW.push(`${CUR_SLUG} slide ${n + 1} (section subtitle)`);
                }
            }
            slide = pres.addSlide({ masterName: bottom === SECTION_TITLE_BOTTOM ? 'VC Section' : 'VC Section Long', sectionTitle: section });
            // above the title: the part number in gold, then the kicker; a closing slide (thank you, questions) has no number
            const closing = n === all.length - 1 || /^(thank|questions|q\s*&\s*a|wrap|closing)/i.test(t);
            let top = bottom - tH - 0.2;
            if (s.kicker) { top -= 0.45; addKicker(slide, C, s.kicker, 0.6, Math.max(0.3, top), C.accent6); }
            if (!closing && top - 0.8 >= 0.3) {
                slide.addText(String(part).padStart(2, '0'), {
                    x: 0.6, y: top - 0.8, w: 2.0, h: 0.7, fontSize: 40, bold: true, fontFace: HEAD_FONT, color: C.accent1,
                    align: 'left', valign: 'bottom', margin: 0, isTextBox: true, objectName: 'Part number',
                });
            }
            slide.addText(t, { placeholder: 'title', align: 'left', fontSize: ts });
            if (s.subtitle) slide.addText(s.subtitle, { x: 0.6, y: bottom + 0.15, w: SUB_W, h: subH(ss) + 0.04, fontSize: ss, bold: true, fontFace: BODY_FONT, color: C.accent6, margin: 0, valign: 'top', isTextBox: true, objectName: 'Subtitle' });
        } else {
            slide = addContent(pres, C, s, n, section);
        }
        if (s.notes) slide.addNotes(s.notes);
    });

    fs.mkdirSync(OUT, { recursive: true });
    const file = path.join(OUT, slug + '.pptx');
    await pres.writeFile({ fileName: file });
    await blueBullets(file);
    if (process.env.APPLY_THEME) await require(process.env.APPLY_THEME).applyTheme(file, THEME);
    console.log(`${file}  (${deck.slides.length} slides in, ${n + 1} out)`);
}

(async () => {
    let slugs = process.argv.slice(2);
    if (!slugs.length) slugs = fs.readdirSync(path.join(ROOT, 'data')).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
    for (const slug of slugs) await build(slug);
    if (OVERFLOW.length) console.log(`${OVERFLOW.length} slide(s) may overflow:\n  ` + OVERFLOW.join('\n  '));
    else console.log('OVERFLOW: none');
})().catch((e) => { console.error(e); process.exit(1); });
