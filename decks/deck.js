/* The Virtual Circle training deck player.
   /decks/deck.html?d=<slug>  loads /decks/data/<slug>.json:
   { "title": "...", "course": "...", "slides": [ {
       "layout": "cover" | "section" | "content" (default),
       "kicker": "...", "title": "...", "subtitle": "...",
       "blocks": [ {"type":"p","text":"..."} | {"type":"h","text":"..."} | {"type":"list","items":["..."]}
                 | {"type":"callout","text":"..."} | {"type":"cards","items":[{"title":"...","text":"..."}]} ],
       "notes": "..." } ] }
   Keys: arrows / space / PageUp-PageDown move, Home/End jump, N notes, F full screen.
   ?s=<n> opens slide n (1-based) and the address keeps up as you move. */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const params = new URLSearchParams(location.search);
    const slug = (params.get('d') || '').replace(/[^a-z0-9-]/gi, '');
    let deck = null, idx = 0;
    if (params.get('embed') === '1') document.body.classList.add('embed');   // inside a Training Directory card's slide window

    function block(b) {
        switch (b.type) {
            case 'h': return `<h3 class="sl-h">${esc(b.text)}</h3>`;
            case 'list': return `<ul class="sl-list">${(b.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
            case 'callout': return `<p class="sl-callout">${esc(b.text)}</p>`;
            case 'cards': return (b.items || []).map((c) => `<div class="sl-card">${c.title ? `<b>${esc(c.title)}</b>` : ''}${esc(c.text || '')}</div>`).join('');
            default: return `<p class="sl-p">${esc(b.text)}</p>`;
        }
    }

    function slideHtml(s, n, total) {
        const layout = s.layout || (n === 0 ? 'cover' : 'content');
        if (layout === 'cover') {
            return `<section class="sl cover">
                <img class="sl-logo" src="/img/virtual-circle-logo.jpg" alt="The Virtual Circle">
                <div class="sl-head">
                    ${s.kicker ? `<div class="sl-kicker">${esc(s.kicker)}</div>` : ''}
                    <h1 class="sl-title" data-fit="1">${esc(s.title || deck.title)}</h1>
                    ${s.subtitle ? `<div class="sl-sub">${esc(s.subtitle)}</div>` : ''}
                    <div class="sl-brand">The Virtual Circle</div>
                </div>
            </section>`;
        }
        const blocks = s.blocks || [];
        const cards = blocks.length && blocks.every((b) => b.type === 'cards');
        return `<section class="sl ${layout === 'section' ? 'section' : ''}">
            <img class="sl-mark" src="/img/virtual-circle-mark.png" alt="The Virtual Circle">
            <div class="sl-head">
                ${s.kicker ? `<div class="sl-kicker">${esc(s.kicker)}</div>` : ''}
                ${s.title ? `<h2 class="sl-title" data-fit="1">${esc(s.title)}</h2>` : ''}
                ${s.subtitle ? `<div class="sl-h">${esc(s.subtitle)}</div>` : ''}
            </div>
            ${layout === 'section' ? '' : `<div class="sl-rule"></div><div class="sl-body${cards ? ' cols' : ''}" data-body="1">${blocks.map(block).join('')}</div>`}
            <div class="sl-num">${n + 1} / ${total}</div>
        </section>`;
    }

    // Shrink a slide's body text step by step until it fits (long slides from the source decks).
    function fit(stage) {
        const body = stage.querySelector('[data-body]');
        if (body) {
            let scale = 1;
            while (body.scrollHeight > body.clientHeight + 2 && scale > 0.55) {
                scale -= 0.05;
                body.style.fontSize = '';
                body.querySelectorAll('.sl-p,.sl-h,.sl-list li,.sl-callout,.sl-card').forEach((el) => {
                    el.style.fontSize = '';
                    const base = parseFloat(getComputedStyle(el).fontSize);
                    el.style.fontSize = Math.round(base * scale) + 'px';
                });
            }
        }
        stage.querySelectorAll('[data-fit]').forEach((t) => {
            let size = parseFloat(getComputedStyle(t).fontSize);
            while (t.scrollHeight > size * 1.1 * 3 + 4 && size > 48) { size -= 4; t.style.fontSize = size + 'px'; }
        });
    }

    function scaleStage() {
        const wrap = $('dk-wrap'), st = $('dk-stage');
        const k = Math.min(wrap.clientWidth / 1920, wrap.clientHeight / 1080);
        st.style.transform = `translate(-50%, -50%) scale(${k})`;
    }

    function show(i) {
        if (!deck) return;
        const total = deck.slides.length;
        idx = Math.max(0, Math.min(total - 1, i));
        const s = deck.slides[idx];
        const st = $('dk-stage');
        st.innerHTML = slideHtml(s, idx, total);
        fit(st);
        $('dk-count').textContent = `${idx + 1} / ${total}`;
        $('dk-prog').style.width = ((idx + 1) / total * 100) + '%';
        $('dk-notes-text').textContent = s.notes || 'No speaker notes for this slide.';
        const u = new URL(location.href); u.searchParams.set('s', idx + 1); history.replaceState(null, '', u);
    }

    function toggleNotes() {
        const n = $('dk-notes'); n.hidden = !n.hidden;
        $('dk-notes-btn').setAttribute('aria-pressed', String(!n.hidden));
        try { localStorage.setItem('vc-deck-notes', n.hidden ? '0' : '1'); } catch (e) { /* storage off */ }
        scaleStage();
    }
    function toggleFull() {
        if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
    }

    $('dk-prev').onclick = () => show(idx - 1);
    $('dk-next').onclick = () => show(idx + 1);
    $('dk-notes-btn').onclick = toggleNotes;
    $('dk-full-btn').onclick = toggleFull;
    $('dk-stage').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); show(idx + (e.clientX < r.left + r.width / 3 ? -1 : 1)); };
    document.addEventListener('keydown', (e) => {
        if (e.target.closest && e.target.closest('input,textarea')) return;
        const k = e.key;
        if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') { e.preventDefault(); show(idx + 1); }
        else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); show(idx - 1); }
        else if (k === 'Home') show(0);
        else if (k === 'End') show(Infinity);
        else if (k === 'n' || k === 'N') toggleNotes();
        else if (k === 'f' || k === 'F') toggleFull();
    });
    window.addEventListener('resize', scaleStage);
    document.addEventListener('fullscreenchange', scaleStage);
    let touchX = null;
    $('dk-wrap').addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
    $('dk-wrap').addEventListener('touchend', (e) => { if (touchX == null) return; const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1)); touchX = null; });

    try { if (localStorage.getItem('vc-deck-notes') === '1') toggleNotes(); } catch (e) { /* storage off */ }
    scaleStage();

    if (!slug) { $('dk-stage').innerHTML = '<div class="dk-empty">No deck chosen. Open one from All decks.</div>'; $('dk-name').textContent = 'Training Decks'; return; }
    fetch(`/decks/data/${slug}.json`, { credentials: 'include' })
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((d) => {
            deck = d;
            if (!Array.isArray(deck.slides) || !deck.slides.length) throw new Error('empty');
            document.title = `${deck.title} · The Virtual Circle`;
            $('dk-name').textContent = deck.course ? `${deck.course} · ${deck.title}` : deck.title;
            show((parseInt(params.get('s'), 10) || 1) - 1);
            // The PowerPoint copy (decks/pptx/<slug>.pptx, from decks/build-pptx.js), when there is one.
            const pptx = `/decks/pptx/${slug}.pptx`;
            fetch(pptx, { method: 'HEAD', credentials: 'include' }).then((r) => {
                if (!r.ok) return;
                const a = $('dk-dl'); a.href = pptx; a.setAttribute('download', `${slug}.pptx`); a.hidden = false;
            }).catch(() => {});
        })
        .catch(() => { $('dk-stage').innerHTML = '<div class="dk-empty">This deck could not be loaded. Go back to All decks and try again.</div>'; $('dk-name').textContent = 'Training Decks'; });
})();
