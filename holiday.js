// 🎄 A Christmas look for the Portal, temporary: falling snow, a green tinsel garland with twinkling lights along the very
// top of every Portal page, and a Christmas stocking at each end of the footer. It takes itself off on 5 January 2027 (midnight, Manila time) with no deploy needed: after then this file
// does nothing, and it can be deleted with its line in portal-nav.js. Nothing here takes a click or moves the page:
// both layers sit over it with pointer-events off. No snow for anyone whose computer asks for less motion; none inside a
// simulator opened in a frame, and none when printing.
(function () {
    const UNTIL = Date.parse('2027-01-04T16:00:00Z');   // 5 Jan 2027, 00:00 in Manila (UTC+8)
    if (!(Date.now() < UNTIL)) return;
    try { if (window.self !== window.top) return; } catch (e) { return; }
    function start() {
        if (document.getElementById('xmas-lights')) return;
        const st = document.createElement('style');
        st.textContent = `
        #xmas-lights { position: fixed; top: 0; left: 0; right: 0; height: 18px; z-index: 9990; pointer-events: none; overflow: visible; }
        /* the garland: a green tinsel rope dipping a little between the edges */
        #xmas-lights .xg { position: absolute; left: 0; right: 0; top: -2px; height: 6px; border-bottom: 5px solid #166534;
            filter: drop-shadow(0 2px 2px rgba(0,0,0,.45)); }
        #xmas-lights .xg::after { content: ""; position: absolute; inset: auto 0 -6px 0; height: 6px; border-radius: inherit;
            background: repeating-linear-gradient(90deg, #15803d 0 5px, #22c55e 5px 8px, #14532d 8px 12px); -webkit-mask: linear-gradient(#000, #000); }
        #xmas-lights i { position: absolute; width: 8px; height: 12px; margin-left: -5px; border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%; background: var(--c);
            box-shadow: 0 0 7px 2px var(--c); animation: xmasTwinkle 1.6s ease-in-out infinite; animation-delay: var(--d); }
        #xmas-lights i::before { content: ""; position: absolute; top: -3px; left: 1.5px; width: 5px; height: 4px; border-radius: 1px; background: #2f3b33; }
        @keyframes xmasTwinkle { 0%, 100% { opacity: 1; } 50% { opacity: .4; box-shadow: 0 0 3px 0 var(--c); } }
        @keyframes xmasSway { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
        /* the stockings, one at each end of the footer (its text is centred, so the ends are empty) */
        .xmas-sock { position: fixed; bottom: 1px; width: 42px; height: 62px; z-index: 9990; pointer-events: none; filter: drop-shadow(0 4px 4px rgba(0,0,0,.35));
            transform-origin: top center; animation: xmasSway 5s ease-in-out infinite; }
        .xmas-sock.l { left: 4px; } .xmas-sock.r { right: 4px; transform: scaleX(-1); animation-name: xmasSwayR; }
        @keyframes xmasSwayR { 0%, 100% { transform: scaleX(-1) rotate(-5deg); } 50% { transform: scaleX(-1) rotate(5deg); } }
        @media (max-width: 700px) { .xmas-sock { display: none; } }
        #xmas-snow { position: fixed; inset: 0; z-index: 9989; pointer-events: none; overflow: hidden; }
        #xmas-snow b { position: absolute; top: -12px; left: var(--x); width: var(--s); height: var(--s); border-radius: 50%; background: #fff; opacity: var(--o);
            box-shadow: 0 0 4px rgba(255,255,255,.8); animation: xmasFall var(--t) linear infinite; animation-delay: var(--d); }
        @keyframes xmasFall { 0% { transform: translate3d(0, -12px, 0); } 50% { transform: translate3d(var(--w), 50vh, 0); } 100% { transform: translate3d(0, 102vh, 0); } }
        @media (prefers-reduced-motion: reduce) { #xmas-snow { display: none; } #xmas-lights i, .xmas-sock { animation: none; } }
        @media print { #xmas-snow, #xmas-lights, .xmas-sock { display: none !important; } }`;
        document.head.appendChild(st);
        const COLORS = ['#ef4444', '#f5c451', '#22c55e', '#3b82f6', '#5b3fc4'];
        const lights = document.createElement('div'); lights.id = 'xmas-lights'; lights.setAttribute('aria-hidden', 'true');
        lights.innerHTML = '<div class="xg"></div>';
        const n = Math.ceil(window.innerWidth / 40);
        for (let i = 0; i < n; i++) {
            const b = document.createElement('i');
            const x = (i + .5) / n;
            b.style.cssText = `left:${x * 100}%;top:${2 + (i % 2) * 2}px;--c:${COLORS[i % COLORS.length]};--d:${(i % 4) * .4}s`;
            lights.appendChild(b);
        }
        // a Christmas stocking: red with a white furry cuff and a heel and toe patch
        const sock = (side) => { const d = document.createElement('div'); d.className = 'xmas-sock ' + side; d.setAttribute('aria-hidden', 'true');
            d.innerHTML = '<svg viewBox="0 0 34 50" width="42" height="62"><path d="M7 10 H25 V30 Q25 34 28 36 Q34 40 31 46 Q28 50 20 49 L12 47 Q4 45 5 37 Q6 32 7 28 Z" fill="#c81e1e"/>'
                + '<path d="M20 49 Q28 50 31 46 Q34 40 28 36 Q25 41 20 42 Z" fill="#fffdf0" opacity=".9"/><path d="M5 37 Q4 45 12 47 L13 40 Q8 39 5 37 Z" fill="#fffdf0" opacity=".9"/>'
                + '<rect x="4" y="2" width="24" height="10" rx="4" fill="#fffdf0"/><circle cx="9" cy="7" r="1.3" fill="#e2e8f0"/><circle cx="16" cy="6" r="1.3" fill="#e2e8f0"/><circle cx="23" cy="8" r="1.3" fill="#e2e8f0"/>'
                + '<path d="M11 20 l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.8-2.1-1.9 2.8-.3z" fill="#f5c451"/></svg>';
            return d; };
        const snow = document.createElement('div'); snow.id = 'xmas-snow'; snow.setAttribute('aria-hidden', 'true');
        const flakes = window.innerWidth < 700 ? 22 : 45;
        for (let i = 0; i < flakes; i++) {
            const f = document.createElement('b');
            const r = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
            f.style.cssText = `--x:${(r(1) * 100).toFixed(1)}%;--s:${(2 + r(2) * 4).toFixed(1)}px;--o:${(.45 + r(3) * .5).toFixed(2)};--t:${(9 + r(4) * 11).toFixed(1)}s;--d:-${(r(5) * 20).toFixed(1)}s;--w:${((r(6) - .5) * 60).toFixed(0)}px`;
            snow.appendChild(f);
        }
        document.body.appendChild(snow); document.body.appendChild(lights); document.body.appendChild(sock('l')); document.body.appendChild(sock('r'));
    }
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
