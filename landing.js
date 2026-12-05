// The landing page's motion (index.html, landing.css): the endless niche marquee, the hero's
// "Train in: …" ticker, the niche spotlight that walks across the niche cards, scroll reveals,
// and pausing every loop while its section is off screen. Nothing here is needed to read or use
// the page: without it, everything shows, standing still. prefers-reduced-motion turns it all off.
(function () {
    'use strict';
    var root = document.documentElement;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var IO = 'IntersectionObserver' in window;

    // Marquees: repeat the row once (the copy is hidden from screen readers) so the -50% loop is seamless.
    Array.prototype.forEach.call(document.querySelectorAll('.lp-marquee'), function (m) {
        var track = m.querySelector('.lp-track');
        if (!track || track.dataset.doubled) return;
        Array.prototype.slice.call(track.children).forEach(function (li) {
            var c = li.cloneNode(true);
            c.setAttribute('aria-hidden', 'true'); c.setAttribute('data-clone', '');
            track.appendChild(c);
        });
        track.dataset.doubled = '1';
        // the same speed whatever the row's length: about 70px a second
        m.style.setProperty('--lp-dur', Math.max(30, Math.round(track.scrollWidth / 2 / 70)) + 's');
        if (!still) m.classList.add('is-ready');
    });

    if (!still) root.classList.add('lp-js');

    // Scroll reveals.
    var reveals = document.querySelectorAll('[data-reveal]');
    if (still || !IO) {
        Array.prototype.forEach.call(reveals, function (el) { el.classList.add('is-in'); });
    } else {
        var rio = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); rio.unobserve(e.target); } });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
        Array.prototype.forEach.call(reveals, function (el) { rio.observe(el); });
    }

    // Loops pause while their section is off screen; the timers below check `visible`.
    var visible = new WeakMap();
    var sections = document.querySelectorAll('[data-loop]');
    if (IO) {
        var lio = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                visible.set(e.target, e.isIntersecting);
                e.target.classList.toggle('lp-paused', !e.isIntersecting);
            });
        }, { threshold: 0 });
        Array.prototype.forEach.call(sections, function (s) { visible.set(s, true); lio.observe(s); });
    }
    var on = function (el) { var s = el && el.closest('[data-loop]'); return !document.hidden && (!s || visible.get(s) !== false); };

    if (still) return;

    // "Train in: …" — one niche at a time.
    var word = document.getElementById('lp-word');
    if (word) {
        var words = (word.getAttribute('data-words') || '').split('|').filter(Boolean), wi = 0;
        if (words.length > 1) setInterval(function () {
            if (!on(word)) return;
            wi = (wi + 1) % words.length;
            word.classList.remove('swap'); void word.offsetWidth;
            word.textContent = words[wi]; word.classList.add('swap');
        }, 2200);
    }

    // The niche spotlight: one card at a time lights up, in turn.
    var niches = document.querySelectorAll('.lp-niche');
    if (niches.length) {
        var ni = -1;
        setInterval(function () {
            if (!on(niches[0])) return;
            if (ni >= 0) niches[ni].classList.remove('is-lit');
            ni = (ni + 1) % niches.length;
            niches[ni].classList.add('is-lit');
        }, 1600);
    }
})();
