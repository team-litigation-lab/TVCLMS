// The installable app: manifest, icons, service worker, Android asset links, and every page wired to them.
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { onRequestGet, fingerprints, PACKAGE, UPLOAD_KEY } from '../../functions/.well-known/assetlinks.json.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };

const man = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
ok(man.name && man.short_name && man.start_url && man.display === 'standalone', 'manifest has name, start_url and standalone display');
ok(man.icons.some(i => i.sizes === '512x512') && man.icons.some(i => i.sizes === '192x192'), 'manifest has 192 and 512 icons');
for (const i of man.icons) ok(existsSync(i.src.replace(/^\//, '')), 'icon file exists: ' + i.src);
ok(existsSync('sw.js') && existsSync('offline.html') && existsSync('pwa.js'), 'sw.js, offline.html and pwa.js exist');
const sw = readFileSync('sw.js', 'utf8');
ok(!/\/api\//.test(sw.match(/PRECACHE[^\]]*\]/s)?.[0] || ''), 'the service worker precaches no API');

const pages = execSync("git ls-files '*.html'").toString().split('\n').filter(f => f && !f.startsWith('apps/') && f !== 'offline.html');
const missing = pages.filter(f => { const s = readFileSync(f, 'utf8'); return !s.includes('/manifest.webmanifest') || !s.includes('/pwa.js'); });
ok(missing.length === 0, 'every page links the manifest and pwa.js' + (missing.length ? ': ' + missing.join(', ') : ''));

const res = await onRequestGet({ env: {} });
const body = await res.json();
ok(res.headers.get('Content-Type') === 'application/json', 'assetlinks is served as JSON');
ok(body[0].target.package_name === PACKAGE && body[0].target.sha256_cert_fingerprints[0] === UPLOAD_KEY, 'assetlinks names the app and its signing key');
const play = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
ok(fingerprints({ APP_SHA256: play.toLowerCase() + ', junk' }).join() === [UPLOAD_KEY, play].join(), 'APP_SHA256 adds the Play key and ignores junk');
const gradle = readFileSync('apps/android/app/build.gradle', 'utf8');
ok(gradle.includes("applicationId '" + PACKAGE + "'"), 'the Android app id matches assetlinks');
ok(!/storePassword\s+'/.test(gradle), 'no keystore password is written in the Android build');

console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
