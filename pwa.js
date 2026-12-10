/* The Virtual Circle VA Bootcamp — installable app.
   Registers the service worker and offers an "Install the app" button:
   - Android / desktop Chrome & Edge: the browser's own install prompt.
   - iPhone / iPad Safari: short "Share → Add to Home Screen" steps.
   - Android without the prompt: a link to the APK when one is published.
   Nothing shows once the site is already running as the installed app. */
(function () {
    'use strict';
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js').catch(function () {});
        });
    }

    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    if (standalone || /[?&]source=app/.test(location.search)) return;

    var ua = navigator.userAgent || '';
    var isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAndroid = /android/i.test(ua);
    var KEY = 'tvc_app_hide';
    function hidden() { try { return Number(localStorage.getItem(KEY) || 0) > Date.now(); } catch (e) { return false; } }
    function hide(days) { try { localStorage.setItem(KEY, String(Date.now() + days * 864e5)); } catch (e) {} }

    // The Android download is offered only when an APK has been put at /downloads/VA-Bootcamp.apk (checked once, quietly).
    var APK = '/downloads/VA-Bootcamp.apk';
    var apkReady = !isAndroid ? Promise.resolve(false) : fetch(APK, { method: 'HEAD', cache: 'no-store' })
        .then(function (r) { var ok = r.ok && !/text\/html/i.test(r.headers.get('Content-Type') || ''); if (ok && !window.TVC_APK_URL) window.TVC_APK_URL = APK; return ok; })
        .catch(function () { return false; });
    var deferred = null;
    var css = '#tvc-app{position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;max-width:420px;margin:0 auto;' +
        'background:#0f1b4d;color:#fff;border:1px solid #c9a227;border-radius:14px;padding:12px 14px;display:flex;gap:12px;' +
        'align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.35);font:14px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
        '#tvc-app img{width:42px;height:42px;border-radius:10px;flex:none}' +
        '#tvc-app .t{flex:1;min-width:0}#tvc-app b{display:block;font-size:15px}' +
        '#tvc-app button{border:0;border-radius:10px;padding:9px 12px;font:600 14px system-ui,sans-serif;cursor:pointer}' +
        '#tvc-app .go{background:#c9a227;color:#0a1124}#tvc-app .x{background:transparent;color:#cbd5e1;padding:6px 8px;font-size:18px}' +
        '#tvc-app ol{margin:6px 0 0 18px;padding:0}';

    function show(html, onGo) {
        if (hidden() || document.getElementById('tvc-app')) return;
        var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
        var d = document.createElement('div'); d.id = 'tvc-app'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Install the app');
        d.innerHTML = '<img src="/img/app/icon-192.png" alt=""><div class="t">' + html + '</div>' +
            (onGo ? '<button type="button" class="go">Install</button>' : '') +
            '<button type="button" class="x" aria-label="Not now">✕</button>';
        document.body.appendChild(d);
        d.querySelector('.x').onclick = function () { hide(14); d.remove(); };
        if (onGo) d.querySelector('.go').onclick = function () { onGo(d); };
    }

    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault(); deferred = e;
        show('<b>Get the app</b>Open your Suites from your home screen.', function (d) {
            d.remove();
            deferred.prompt();
            deferred.userChoice.finally(function () { deferred = null; });
        });
    });
    window.addEventListener('appinstalled', function () { hide(3650); var d = document.getElementById('tvc-app'); if (d) d.remove(); });

    window.addEventListener('load', function () {
        setTimeout(function () {
            if (deferred) return;
            if (isIOS) {
                show('<b>Add to your home screen</b><ol><li>Tap <b style="display:inline">Share</b> ⬆︎ in Safari</li>' +
                    '<li>Choose <b style="display:inline">Add to Home Screen</b></li></ol>', null);
            } else if (isAndroid) {
                apkReady.then(function (ok) { if (ok && !deferred) show('<b>Get the Android app</b>Download and install the app.', function () { location.href = window.TVC_APK_URL; }); });
            }
        }, 2500);
    });

    /* Any element with data-install-app becomes an install button too. */
    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-install-app]');
        if (!b) return;
        e.preventDefault();
        if (deferred) { deferred.prompt(); return; }
        try { localStorage.removeItem(KEY); } catch (er) {}
        if (isIOS) show('<b>Add to your home screen</b><ol><li>Tap <b style="display:inline">Share</b> ⬆︎ in Safari</li><li>Choose <b style="display:inline">Add to Home Screen</b></li></ol>', null);
        else if (window.TVC_APK_URL) location.href = window.TVC_APK_URL;
        else show('<b>Install the app</b>Open this site in Chrome, tap the ⋮ menu, then <b style="display:inline">Install app</b>.', null);
    });
})();
