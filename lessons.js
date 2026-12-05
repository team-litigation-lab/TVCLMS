/* 📖 The Virtual Circle lessons, written out on lesson cards.
   Every training lesson (decks/data/<slug>.json) is read right on its card, as text: no slides, no Canva.
   VCLessons.open(trackKey, trackTitle) opens a track's lesson cards (decks/data/index.json "track"); pressing a card
   writes its whole lesson out inside it: the parts, each point with its explanation, lists, tips and comparison
   boxes. A PowerPoint copy (decks/pptx/<slug>.pptx) stays available on the card for trainers.
   Lesson JSON: { title, course, slides: [ { layout: cover | section | content, kicker, title, subtitle,
   blocks: [ p | h | list | callout | cards ], notes } ] } (see decks/deck.js). */
(function () {
    'use strict';
    if (window.VCLessons) return;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const slugOk = (s) => /^[a-z0-9-]+$/.test(String(s || ''));
    let index = null, sheet = null, lastFocus = null;
    const cache = {};

    async function getIndex() {
        if (index) return index;
        const r = await fetch('/decks/data/index.json', { credentials: 'include', cache: 'no-store' });
        if (!r.ok) throw new Error('index ' + r.status);
        const list = await r.json();
        index = Array.isArray(list) ? list.filter((d) => d && slugOk(d.slug)) : [];
        return index;
    }
    async function getLesson(slug) {
        if (cache[slug]) return cache[slug];
        const r = await fetch('/decks/data/' + slug + '.json', { credentials: 'include', cache: 'no-store' });
        if (r.status === 403) { const e = new Error('locked'); e.locked = true; throw e; }
        if (!r.ok) throw new Error('lesson ' + r.status);
        return (cache[slug] = await r.json());
    }
    function lessonsFor(trackKey) {
        return (index || []).filter((d) => d.track === trackKey)
            .sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { numeric: true }));
    }
    function countFor(trackKey) { return lessonsFor(trackKey).length; }

    function block(b) {
        switch (b && b.type) {
            case 'h': return `<h5 class="vl-h">${esc(b.text)}</h5>`;
            case 'list': return `<ul class="vl-list">${(b.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
            case 'callout': return `<p class="vl-tip"><span class="vl-tip-tag">Key point</span>${esc(b.text)}</p>`;
            case 'cards': return `<div class="vl-boxes">${(b.items || []).map((c) =>
                `<div class="vl-box">${c.title ? `<b>${esc(c.title)}</b>` : ''}${c.text ? `<span>${esc(c.text)}</span>` : ''}</div>`).join('')}</div>`;
            default: return b && b.text ? `<p class="vl-p">${esc(b.text)}</p>` : '';
        }
    }
    // The whole lesson as reading text: the cover is its introduction, each section starts a part, each content
    // slide is one point (its heading, what it says, and the explanation that went with it).
    function lessonHtml(d) {
        const out = [];
        let part = 0;
        (d.slides || []).forEach((s, i) => {
            const layout = s.layout || (i === 0 ? 'cover' : 'content');
            const notes = s.notes ? `<p class="vl-explain">${esc(s.notes)}</p>` : '';
            const body = (s.blocks || []).map(block).join('');
            if (layout === 'cover') {
                out.push(`<div class="vl-intro">${s.subtitle ? `<p class="vl-sub">${esc(s.subtitle)}</p>` : ''}${body}${notes}</div>`);
            } else if (layout === 'section') {
                part += 1;
                out.push(`<h3 class="vl-part"><span>Part ${part}</span>${esc(s.title)}</h3>${s.subtitle ? `<p class="vl-sub">${esc(s.subtitle)}</p>` : ''}${body}${notes}`);
            } else {
                out.push(`<section class="vl-point"><h4>${esc(s.title || '')}</h4>${body}${notes}</section>`);
            }
        });
        return out.join('');
    }

    function cardHtml(d, i) {
        return `<article class="vl-card" data-slug="${esc(d.slug)}">
            <button type="button" class="vl-card-head" aria-expanded="false" aria-controls="vl-body-${i}">
                <span class="vl-num">${i + 1}</span>
                <span class="vl-card-title"><b>${esc(d.title)}</b><small>${esc(d.course || '')}${d.slides ? ` · ${d.slides} points` : ''}</small></span>
                <span class="vl-open" aria-hidden="true">Read lesson</span>
            </button>
            <div class="vl-body" id="vl-body-${i}" hidden></div>
        </article>`;
    }

    async function toggle(card) {
        const head = card.querySelector('.vl-card-head'), body = card.querySelector('.vl-body');
        const opening = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', String(opening));
        head.querySelector('.vl-open').textContent = opening ? 'Close lesson' : 'Read lesson';
        card.classList.toggle('open', opening);
        body.hidden = !opening;
        if (!opening || body.dataset.done) return;
        body.innerHTML = '<p class="vl-wait">Loading the lesson…</p>';
        const slug = card.dataset.slug;
        try {
            const d = await getLesson(slug);
            const ppt = (index.find((x) => x.slug === slug) || {}).pptx;
            body.innerHTML = lessonHtml(d) + `<div class="vl-foot">
                <button type="button" class="vl-btn" data-act="close">Close lesson</button>
                ${ppt ? `<a class="vl-btn ghost" href="/decks/pptx/${esc(slug)}.pptx" download>Download as PowerPoint</a>` : ''}</div>`;
            body.dataset.done = '1';
        } catch (e) {
            body.innerHTML = e.locked ? '<p class="vl-wait">🔒 This lesson is locked. Unlock it from the Training Hub: pay for this lesson, its whole training, or the Full Suite.</p>'
                : '<p class="vl-wait">This lesson could not be loaded. Check your connection and sign-in, then try again.</p>';
        }
    }

    function build() {
        sheet = document.createElement('div');
        sheet.id = 'vl-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'vl-title');
        sheet.innerHTML = `<div class="vl-panel">
            <header class="vl-top"><img src="/img/virtual-circle-mark.png" alt="" width="40" height="40">
                <div><small>The Virtual Circle VA Bootcamp · Lessons</small><h2 id="vl-title"></h2></div>
                <button type="button" class="vl-x" data-act="exit" aria-label="Close lessons">✕</button></header>
            <div class="vl-list-wrap"></div></div>`;
        sheet.addEventListener('click', (ev) => {
            const t = ev.target;
            if (t === sheet || t.closest('[data-act="exit"]')) return close();
            const c = t.closest('[data-act="close"]');
            if (c) { const card = c.closest('.vl-card'); toggle(card); card.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
            const h = t.closest('.vl-card-head'); if (h) toggle(h.closest('.vl-card'));
        });
        document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sheet.classList.contains('open')) close(); });
        document.body.appendChild(sheet);
    }

    // onlySlugs: the lessons to show when only some of a training's lessons are unlocked (each paid for on its own)
    async function open(trackKey, trackTitle, onlySlugs) {
        lastFocus = document.activeElement;
        if (!sheet) build();
        sheet.querySelector('#vl-title').textContent = trackTitle || 'Lessons';
        const wrap = sheet.querySelector('.vl-list-wrap');
        wrap.innerHTML = '<p class="vl-wait">Loading lessons…</p>';
        sheet.classList.add('open'); document.documentElement.classList.add('vl-lock');
        sheet.querySelector('.vl-x').focus();
        try {
            await getIndex();
            const list = lessonsFor(trackKey).filter((d) => !Array.isArray(onlySlugs) || onlySlugs.includes(d.slug));
            wrap.innerHTML = list.length ? list.map(cardHtml).join('') : '<p class="vl-wait">No lessons on this track yet.</p>';
            if (list.length === 1) toggle(wrap.querySelector('.vl-card'));
        } catch (e) {
            wrap.innerHTML = '<p class="vl-wait">The lessons could not be loaded. Check your connection and sign-in, then try again.</p>';
        }
    }
    function close() {
        if (!sheet) return;
        sheet.classList.remove('open'); document.documentElement.classList.remove('vl-lock');
        if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    window.VCLessons = { open, close, load: getIndex, countFor, lessonsFor: async (k) => { await getIndex(); return lessonsFor(k); } };
})();
