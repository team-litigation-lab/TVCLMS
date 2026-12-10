// Digital Asset Links: tells Android that the VA Bootcamp app (package com.thevirtualcircle.vabootcamp) belongs to
// this site, so the app opens the site full screen with no browser bar.
// UPLOAD_KEY is the fingerprint of the key the APK is signed with (public, safe to publish).
// When the app goes on Google Play, Play signs it with its own key: add that fingerprint (Play Console →
// Setup → App signing → SHA-256) to the Worker variable APP_SHA256, comma-separated, without a code change.
export const PACKAGE = 'com.thevirtualcircle.vabootcamp';
export const UPLOAD_KEY = 'D7:CA:73:56:6B:12:95:4D:06:99:CF:45:C1:C7:38:70:B9:53:B9:88:20:CB:F1:74:C8:FA:56:21:5A:37:43:0B';

export function fingerprints(env) {
    const extra = String((env && env.APP_SHA256) || '').split(',').map((s) => s.trim().toUpperCase())
        .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
    return [...new Set([UPLOAD_KEY, ...extra])];
}

export async function onRequestGet({ env }) {
    const body = [{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: fingerprints(env) },
    }];
    return new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' },
    });
}
