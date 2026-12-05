// Where the rest of The Virtual Circle VA Bootcamp lives, from this project's variables (see api/site-config.js).
// Nothing is built in: a blank variable switches that link off.
const trim = (v) => String(v == null ? '' : v).trim();

// https://host[:port][/path] with no trailing slash, or '' (http:// only for a local Portal while testing)
export function portalBase(env) {
    const v = trim(env && env.PORTAL_URL).replace(/\/+$/, '');
    if (!v) return '';
    try {
        const u = new URL(v);
        if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return '';
        return v;
    } catch (e) { return ''; }
}

// a bare domain such as "courses.example.com" (a scheme, dots or slashes around it are dropped), or ''
export function courseDomain(env) {
    const v = trim(env && env.COURSE_DOMAIN).toLowerCase().replace(/^https?:\/\//, '').replace(/^\.+|[./]+$/g, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) ? v : '';
}

export function siteConfig(env) {
    const portalUrl = portalBase(env);
    let refresh = trim(env && env.PORTAL_REFRESH_SCRIPT) || '/tvc-refresh.js';
    if (/^off$/i.test(refresh) || !portalUrl) refresh = '';
    else if (!refresh.startsWith('/')) refresh = '/' + refresh;
    return { portalUrl, courseDomain: courseDomain(env), refreshScript: refresh };
}
