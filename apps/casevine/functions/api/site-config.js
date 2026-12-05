// GET /api/site-config → { portalUrl, courseDomain, refreshScript }
// CASEVINE is a standalone platform: no other site's address is written into the code. Where the Training Portal and
// the course sites live comes from this project's variables (Cloudflare → Settings → Variables), read by the page
// through site-config.js:
//   PORTAL_URL            the Training Portal (the "tvclms" Worker), e.g. https://tvclms.example.workers.dev
//                         sign-in tickets, its Training Hub, its simulators. Blank: no Portal links are shown.
//   COURSE_DOMAIN         the course sites, each at https://<name>.<COURSE_DOMAIN>/ (as the Portal builds them).
//                         Blank: no course links, and no course may talk to the CMS (course-bridge.js).
//   PORTAL_REFRESH_SCRIPT optional: the Portal's "refresh everyone" script, a path on PORTAL_URL (default /tvc-refresh.js;
//                         set it to "off" to load none).
// Nothing here is secret: it is the same for everyone and is sent before sign-in.
import { siteConfig } from '../_site.js';

export async function onRequestGet({ env }) {
    return new Response(JSON.stringify(siteConfig(env)), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
    });
}
