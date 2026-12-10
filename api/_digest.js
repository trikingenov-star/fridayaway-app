// (served through /api/stats?digest=1&key=...; this file is not a separate function because the Hobby plan allows 12)
// GET /api/stats?digest=1&key=...   Short daily summary of the stats (yesterday, the day before, last 7 days vs the 7 before), meant for an automation (Make).
// Needs STATS_KEY_AUTO (a separate key just for automations); it can read nothing else.
const stats = (req, res) => require("./stats.js")(req, res); // lazy: stats.js loads this file too
const { cmd } = require("./_kv");
const rome = (d) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const get = (from, to) => new Promise((resolve) => {
  const res = { setHeader() {}, status() { return this; }, json(o) { resolve(o); return this; } };
  Promise.resolve(stats({ query: { key: process.env.STATS_KEY, from, to } }, res)).catch(() => resolve(null));
});
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
function brief(j) {
  if (!j || j.error) return null;
  const f = j.funnel || {}, top = (o, n) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => k + " " + v);
  const cities = Object.entries(j.cities || {}).map(([c, v]) => ({ c, saved: v.saved, skipped: v.skipped, opened: v.details, book: v.book })).sort((a, b) => b.saved + b.opened - (a.saved + a.opened)).slice(0, 5);
  return {
    sessions: j.sessions, users: (j.time && j.time.users) || 0, swipeRatePct: pct(f.swiped, f.opened), avgSessionSec: (j.time && j.time.avgPerSession) || 0, medianSessionSec: (j.time && j.time.medianPerSession) || 0,
    swipesPerSession: j.swipesPerSession || 0, funnel: { opened: f.opened || 0, searched: f.searched || 0, swiped: f.swiped || 0, openedDetails: f.openedDetails || 0, pressedBook: f.pressedBook || 0, checkout: f.openedCheckout || 0 },
    shortUnder30sPct: pct(((j.time && j.time.buckets) || {})["< 30 s"] || 0, j.sessions), returnedPct: (j.returning && j.returning.rate) || 0,
    installs: j.installs || 0, accountsTotal: j.accounts || 0, thursdaySignupsTotal: j.subscribers || 0, sources: top(j.sources, 5), countries: top(j.countries, 4), topCities: cities,
  };
}
async function build() {
  const today = rome(new Date()), y = shift(today, -1), y2 = shift(today, -2);
  const [d1, d0, w1, w0] = await Promise.all([get(y, y), get(y2, y2), get(shift(today, -7), y), get(shift(today, -14), shift(today, -8))]);
  const out = { day: y, yesterday: brief(d1), dayBefore: brief(d0), last7: brief(w1), previous7: brief(w0), generated: new Date().toISOString() };
  const a = out.yesterday || {}, b = out.last7 || {};
  out.text = `Fridayaway ${y}: ${a.sessions || 0} sessioni, ${a.users || 0} utenti, ${a.swipeRatePct || 0}% ha fatto almeno uno swipe, ${a.shortUnder30sPct || 0}% sotto i 30 s. Prenota premuto: ${(a.funnel || {}).pressedBook || 0}. Ultimi 7 giorni: ${b.sessions || 0} sessioni, ${b.swipeRatePct || 0}% swipe.`;
  return out;
}
// computes the summary and keeps one snapshot per day (history), so trends can be compared later
async function snapshot() { const out = await build(); try { await cmd(["SET", "digest:" + out.day, JSON.stringify({ day: out.day, ...out.yesterday, text: out.text }), "EX", 400 * 86400]); } catch (e) {} return out; }
module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  const q = req.query || {}, key = String(q.key || "");
  if (!process.env.STATS_KEY_AUTO || key !== process.env.STATS_KEY_AUTO) return res.status(401).json({ error: "wrong key" });
  if (!process.env.STATS_KEY) return res.status(500).json({ error: "stats not configured" });
  if (q.history) { // ?history=30 -> the last N saved daily snapshots, oldest first
    const n = Math.min(Math.max(parseInt(q.history, 10) || 14, 1), 120), days = []; const t = rome(new Date());
    for (let i = n; i >= 1; i--) days.push(shift(t, -i));
    let vals = []; try { vals = await Promise.all(days.map((d) => cmd(["GET", "digest:" + d]).catch(() => null))); } catch (e) {}
    return res.status(200).json({ days: vals.map((v) => { try { return JSON.parse(v); } catch (e) { return null; } }).filter(Boolean) });
  }
  return res.status(200).json(await snapshot());
};
// daily summary email to the team (replaces the Make scenario). DIGEST_TO = comma-separated recipients (default: Daniele)
function fmt(label, b) {
  if (!b) return label + ": no data";
  const f = b.funnel || {};
  return `${label}: ${b.sessions} sessions, ${b.users} users, swipe ${b.swipeRatePct}%, avg ${b.avgSessionSec}s (median ${b.medianSessionSec}s), under 30s ${b.shortUnder30sPct}%, returned ${b.returnedPct}%\n  funnel: opened ${f.opened}, searched ${f.searched}, swiped ${f.swiped}, details ${f.openedDetails}, book ${f.pressedBook}, checkout ${f.checkout}\n  sources: ${(b.sources || []).join(", ") || "-"}\n  top cities: ${(b.topCities || []).map((c) => `${c.c} (saved ${c.saved}, opened ${c.opened})`).join(", ") || "-"}`;
}
async function email(out) {
  const mail = require("./_mail"); if (!mail.canSend()) return { ok: false, off: true };
  const to = String(process.env.DIGEST_TO || "daniele00casale@gmail.com").split(",").map((x) => x.trim()).filter(Boolean);
  const text = [`Yesterday (${out.day}): ${(out.yesterday || {}).sessions || 0} sessions`, "", fmt("Yesterday", out.yesterday), "", fmt("Day before", out.dayBefore), "", fmt("Last 7 days", out.last7), "", fmt("Previous 7 days", out.previous7), "", out.text].join("\n");
  const html = "<pre style=\"font:14px/1.5 monospace;white-space:pre-wrap\">" + text.replace(/[&<>]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[m]) + "</pre>";
  return mail.sendPlain(to, `Fridayaway – daily summary ${out.day}`, text, html);
}
module.exports.snapshot = snapshot;
module.exports.email = email;
