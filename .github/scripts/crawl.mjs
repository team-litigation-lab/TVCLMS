// 🕷️ Site crawler: opens every page at desktop and phone size and reports what is broken.
//
//   node .github/scripts/crawl.mjs                          crawl a local copy of this repo (static files only; no API)
//   node .github/scripts/crawl.mjs https://your-portal.example   crawl the live site (pages + signed-out API probes)
//   options: --out=<dir> (default crawl-report)  --max=<pages> (default 250)  --external (also check links to other sites)
//            --phone-only / --desktop-only
//
// Per page, per screen size: HTTP status, JavaScript errors (console + uncaught), failed requests on this site, broken
// images, sideways scrolling on a phone, missing <title> / viewport / app manifest, duplicate element ids.
// Per link (on this site): it must open, and not fall through to the "page not found → home page" fallback (a soft 404).
// Live only: every GET /api/<name> signed out must answer 2xx/3xx/4xx, never 5xx.
// Writes <out>/crawl-report.md and crawl-report.json; exits 1 when anything is an error (warnings don't fail it).
// Needs Playwright (CI installs it; locally: npm i playwright && npx playwright install chromium).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
// (require, not import: it honours NODE_PATH, so a Playwright installed outside the repo is found)
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const flag = (k) => args.includes('--' + k);
const OUT = opt('out', 'crawl-report'), MAX = Number(opt('max', 250)), EXTERNAL = flag('external');
const target = args.find((a) => /^https?:\/\//.test(a));
const ROOT = process.cwd();
const VIEWS = [
    !flag('phone-only') && { name: 'desktop', viewport: { width: 1440, height: 900 } },
    !flag('desktop-only') && { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' }
].filter(Boolean);

// ---- local mode: serve the repo the way the Worker serves its assets (missing paths fall back to the home page)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.apk': 'application/vnd.android.package-archive', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
const IGNORED = (() => { try { return fs.readFileSync(path.join(ROOT, '.assetsignore'), 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')); } catch (e) { return []; } })();
const ignored = (rel) => IGNORED.some((g) => g.startsWith('*.') ? rel.endsWith(g.slice(1)) : rel === g || rel.startsWith(g + '/'));
// _redirects, as Cloudflare applies it: "from to [status]", from may end in * (a splat)
const REDIRECTS = (() => { try { return fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    .map((l) => { const [from, to, st] = l.split(/\s+/); return { from, to, st: Number(st) || 302 }; }); } catch (e) { return []; } })();
function redirectFor(p) {
    for (const r of REDIRECTS) {
        if (r.from.endsWith('*') ? p.startsWith(r.from.slice(0, -1)) : p === r.from) return r;
    }
    return null;
}
function startLocal() {
    const server = http.createServer((req, res) => {
        const u = new URL(req.url, 'http://x');
        const rd = redirectFor(u.pathname);
        if (rd) { res.writeHead(rd.st, { Location: rd.to.replace(':splat', '') }); return res.end(); }
        let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        if (rel.startsWith('api/')) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"success":false,"error":"local crawl: no API"}'); }
        let f = path.join(ROOT, rel);
        if (rel === '' || (fs.existsSync(f) && fs.statSync(f).isDirectory())) { rel = path.posix.join(rel, 'index.html'); f = path.join(ROOT, rel); }
        if (!fs.existsSync(f) && fs.existsSync(f + '.html')) { rel += '.html'; f += '.html'; }
        if (!f.startsWith(ROOT) || !fs.existsSync(f) || ignored(rel)) { rel = 'index.html'; f = path.join(ROOT, rel); }   // the SPA fallback
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
        res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(f));
    });
    return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

const issues = [];   // { level: 'error'|'warn', page, view, kind, detail }
const add = (level, page, view, kind, detail) => issues.push({ level, page, view, kind, detail: String(detail).slice(0, 400) });
const hash = (b) => crypto.createHash('sha1').update(b).digest('hex');

(async () => {
    const local = !target ? await startLocal() : null;
    const BASE = (target || local.base).replace(/\/+$/, '');
    const origin = new URL(BASE).origin;
    const browser = await chromium.launch();
    const req = (await browser.newContext()).request;

    // the fallback's fingerprint: what a path that doesn't exist answers with
    const fb = await req.get(BASE + '/__crawl-missing-' + Date.now() + '.html', { failOnStatusCode: false, maxRedirects: 0 });
    const FALLBACK = fb.ok() ? hash(await fb.body()) : null;

    // seeds: the home page, plus every page in the repo (when crawling this repo's own site)
    const queue = ['/'], seen = new Set(['/']);
    let repoPages = [];
    try { repoPages = execSync("git ls-files '*.html'", { cwd: ROOT }).toString().split('\n').filter((f) => f && !ignored(f)).map((f) => '/' + f); } catch (e) { /* not a git checkout */ }
    for (const p of repoPages) if (!seen.has(p)) { seen.add(p); queue.push(p); }
    const links = new Map();   // url → first page that links it
    const pagesDone = [];

    while (queue.length && pagesDone.length < MAX) {
        const p = queue.shift();
        for (const v of VIEWS) {
            const ctx = await browser.newContext({ viewport: v.viewport, isMobile: !!v.isMobile, hasTouch: !!v.hasTouch, deviceScaleFactor: v.deviceScaleFactor || 1, userAgent: v.userAgent, serviceWorkers: 'block' });
            const page = await ctx.newPage();
            const errs = [];
            page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
            page.on('pageerror', (e) => add('error', p, v.name, 'js-error', e.message));
            page.on('requestfailed', (r) => {
                const u = r.url(), same = u.startsWith(origin), why = (r.failure() || {}).errorText || '';
                if (/ERR_ABORTED/.test(why)) return;   // navigations away, cancelled media: not a fault
                add(same ? 'error' : 'warn', p, v.name, same ? 'request-failed' : 'third-party-request-failed', u + ' ' + why);
            });
            page.on('response', (r) => {
                const u = r.url(); if (!u.startsWith(origin)) return;
                const s = r.status(), api = new URL(u).pathname.startsWith('/api/');
                if (s >= 500) add('error', p, v.name, 'server-error', s + ' ' + u);
                else if (s >= 400 && !(api && (s === 401 || s === 403 || s === 404))) add(api ? 'warn' : 'error', p, v.name, 'http-' + s, u);
            });
            let resp = null;
            try { resp = await page.goto(BASE + p, { waitUntil: 'load', timeout: 30000 }); } catch (e) { add('error', p, v.name, 'load-failed', e.message.split('\n')[0]); await ctx.close(); continue; }
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(600);
            const st = resp ? resp.status() : 0;
            const finalPath = new URL(page.url()).pathname;
            const toSignIn = finalPath.startsWith('/api/') && (st === 401 || st === 403);   // sent to sign in: right for a visitor
            if (st >= 400 && !toSignIn) add('error', p, v.name, 'page-http-' + st, BASE + p);
            // a page that only forwards somewhere else (a sign-in launcher, another site): nothing of its own to check
            const isHtml = /text\/html/i.test(await page.evaluate(() => document.contentType).catch(() => ''));
            if (!isHtml || (finalPath !== p && finalPath.startsWith('/api/')) || new URL(page.url()).origin !== origin) { await ctx.close(); continue; }
            const info = await page.evaluate(() => {
                const ids = {}, dup = [];
                document.querySelectorAll('[id]').forEach((e) => { ids[e.id] = (ids[e.id] || 0) + 1; if (ids[e.id] === 2) dup.push(e.id); });
                const wide = [];
                if (document.documentElement.scrollWidth > window.innerWidth + 1) {
                    for (const e of document.body.querySelectorAll('*')) {
                        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
                        if (r.right > window.innerWidth + 1 && r.width > 0 && cs.position !== 'fixed' && cs.visibility !== 'hidden') {
                            wide.push((e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')) + ' (' + Math.round(r.right) + 'px)');
                            if (wide.length >= 4) break;
                        }
                    }
                }
                return {
                    title: document.title.trim(),
                    viewport: !!document.querySelector('meta[name="viewport"]'),
                    manifest: !!document.querySelector('link[rel="manifest"]'),
                    overflow: document.documentElement.scrollWidth - window.innerWidth, wide,
                    brokenImgs: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src') && !i.closest('[hidden]')).map((i) => i.currentSrc || i.src).slice(0, 10),
                    dup: dup.slice(0, 10),
                    hrefs: [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/.test(h))
                };
            });
            for (const e of errs) if (!/Failed to load resource/.test(e)) add('error', p, v.name, 'console-error', e);
            if (!info.title) add('warn', p, v.name, 'no-title', '');
            if (!info.viewport) add('error', p, v.name, 'no-viewport-meta', '');
            if (!info.manifest && v.name === 'desktop' && finalPath.endsWith('.html')) add('warn', p, v.name, 'no-app-manifest', '');
            if (v.name === 'phone' && info.overflow > 1) add('error', p, v.name, 'sideways-scroll', `${info.overflow}px too wide: ${info.wide.join(', ')}`);
            for (const s of info.brokenImgs) add('error', p, v.name, 'broken-image', s);
            if (info.dup.length && v.name === 'desktop') add('warn', p, v.name, 'duplicate-ids', info.dup.join(', '));
            if (v.name === VIEWS[0].name) for (const h of info.hrefs) {
                const u = new URL(h); u.hash = '';
                const key = u.href;
                if (!links.has(key)) links.set(key, p);
                if (u.origin === origin && /(\.html|\/)$/.test(u.pathname) && !seen.has(u.pathname)) { seen.add(u.pathname); queue.push(u.pathname); }
            }
            await ctx.close();
        }
        pagesDone.push(p);
    }

    // links: each must open; links on this site must not land on the not-found fallback
    let linkCount = 0;
    for (const [u, from] of links) {
        const same = u.startsWith(origin);
        if (!same && !EXTERNAL) continue;
        if (/^mailto:|^tel:/.test(u)) continue;
        linkCount++;
        try {
            const r = await req.get(u, { failOnStatusCode: false, timeout: 20000 });
            const s = r.status();
            const landed = new URL(r.url());
            if (s >= 400 && !(same && (new URL(u).pathname.startsWith('/api/') || landed.pathname.startsWith('/api/')) && s < 500)) add(same ? 'error' : 'warn', from, '-', 'broken-link-' + s, u);
            else if (same && FALLBACK && r.ok()) {
                const pth = new URL(u).pathname;
                if (pth !== '/' && pth !== '/index.html' && hash(await r.body()) === FALLBACK) add('error', from, '-', 'soft-404-link', u + ' (opens the home page: the file does not exist)');
            }
        } catch (e) { add(same ? 'error' : 'warn', from, '-', 'link-failed', u + ' ' + e.message.split('\n')[0]); }
    }

    // live: the API, signed out, must never answer 5xx
    let apiCount = 0;
    if (target) {
        let names = [];
        try { names = fs.readdirSync(path.join(ROOT, 'functions/api')).filter((f) => /\.js$/.test(f) && !f.startsWith('_')).map((f) => f.replace(/\.js$/, '')); } catch (e) { /* no functions here */ }
        for (const n of names) {
            apiCount++;
            try {
                const r = await req.get(BASE + '/api/' + n, { failOnStatusCode: false, timeout: 20000 });
                if (r.status() >= 500) add(r.status() === 501 ? 'warn' : 'error', '/api/' + n, '-', 'api-' + r.status(), (await r.text()).slice(0, 200));
            } catch (e) { add('error', '/api/' + n, '-', 'api-failed', e.message.split('\n')[0]); }
        }
    }
    await browser.close();
    if (local) local.server.close();

    // report
    const errors = issues.filter((i) => i.level === 'error'), warns = issues.filter((i) => i.level === 'warn');
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'crawl-report.json'), JSON.stringify({ base: BASE, local: !target, pages: pagesDone, links: linkCount, apis: apiCount, issues }, null, 1));
    const row = (i) => `| ${i.level === 'error' ? '❌' : '⚠️'} | \`${i.page}\` | ${i.view} | ${i.kind} | ${i.detail.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`;
    const md = [`# Crawl report`, ``, `- Site: ${target ? BASE : 'local copy of this repo (static files; API not run)'}`,
        `- Pages: ${pagesDone.length} × ${VIEWS.map((v) => v.name).join(' + ')} · links checked: ${linkCount}${target ? ` · API endpoints probed: ${apiCount}` : ''}`,
        `- **${errors.length} error(s), ${warns.length} warning(s)**`, ``,
        ...(issues.length ? [`| | Page | View | What | Detail |`, `|---|---|---|---|---|`, ...errors.map(row), ...warns.map(row)] : ['Nothing to report. ✅'])].join('\n');
    fs.writeFileSync(path.join(OUT, 'crawl-report.md'), md + '\n');
    console.log(md.split('\n').slice(0, 6).join('\n'));
    const kinds = {}; for (const i of issues) kinds[i.level + ' ' + i.kind] = (kinds[i.level + ' ' + i.kind] || 0) + 1;
    for (const [k, n] of Object.entries(kinds).sort()) console.log(`  ${k}: ${n}`);
    console.log(`\nFull report: ${path.join(OUT, 'crawl-report.md')}`);
    process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
