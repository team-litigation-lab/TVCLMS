// 🔄 The refresh signal for the program sites (lsh-refresh.js): when an admin last pressed "Refresh everyone's Portal and programs"
// (Master Control; api/site-state.js REFRESH_ALL writes it). Public and readable from any site, as it says only that moment: each open
// program page asks every 30 seconds and reloads the latest version of itself when it changes.
export async function onRequestGet({ env }) {
    let refreshAll = null;
    try { refreshAll = (await env.TRAINING_DB.prepare("SELECT value FROM site_settings WHERE key = 'refresh_all'").first('value')) || null; } catch (e) { /* no setting yet */ }
    return new Response(JSON.stringify({ success: true, refreshAll }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
}
export function onRequestOptions() {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
}
