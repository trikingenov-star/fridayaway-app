// Daily email run (Vercel Cron -> /api/prewarm?job=mail, ~09:00 Rome). Decides who gets which email today, at most one each.
// Only people who said yes to emails (mk) get anything, except the welcome email, which account.js sends at sign-up.
//   finish   email typed in the sign-up sheet, no profile after 20 h (once): "your saved weekends will disappear" with them; not sent to 3rd-swipe leads who saved nothing
//   profile  profile older than 2 days without name or home airport             (once)
//   weekly   Thursdays: top 3 saved weekends with this morning's prices, or else the 3 cheapest deals (within the budget of Thursday-alert subscribers)
//   xmas     4–18 Dec: 3 cheap weekends for two; newyear 26–30 Dec: 3 cheap New Year weekends (once per campaign)
// Never more than one marketing email per person in 2 days, and never more than DAY_CAP emails a run.
const { cmd, pipe } = require("./_kv");
const mail = require("./_mail");
const H = 3600e3, DAY_CAP = Math.max(1, Math.min(400, Number(process.env.MAIL_DAY_CAP) || 150)); // Gmail: ~500/day; welcome emails come on top

const romeNow = () => (/^\d{4}-\d{2}-\d{2}$/.test(process.env.MAIL_TODAY || "") ? new Date(process.env.MAIL_TODAY + "T09:00:00") : new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Rome" }))); // MAIL_TODAY: tests only
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const nextWeekend = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7 || 7)); const f = d.toISOString().slice(0, 10); d.setUTCDate(d.getUTCDate() + 2); return [f, d.toISOString().slice(0, 10)]; };
const CAMPAIGNS = [
  { id: "xmas-2026", type: "xmas", from: "2026-12-04", to: "2026-12-18", adults: 2 },
  { id: "newyear-2026", type: "newyear", from: "2026-12-26", to: "2026-12-30", adults: 1 }, // "next weekend" is then 1–3 Jan
];

async function prices(adults) { // cheapest flight + hotel per city for next weekend from Milan (prewarm.js), {code: price}
  const [f, t] = nextWeekend(), out = {};
  for (const a of [adults, 1]) {
    try {
      const j = JSON.parse((await cmd(["GET", `snap:MIL-${f}-${t}-${a}`])) || "null");
      if (j && j.results) { for (const [c, list] of Object.entries(j.results)) { const m = Math.min(...(list || []).map((x) => +x.price_total).filter((v) => v > 0)); if (isFinite(m)) out[c] = Math.round(m); } return out; }
    } catch (e) {}
  }
  return out;
}

async function plan(opts) {
  const now = Date.now(), rome = romeNow(), today = ymd(rome), thursday = rome.getDay() === 4;
  const [leadsRaw, subsRaw, unsubRaw, logRaw, emails] = await pipe([["HGETALL", "leads"], ["HGETALL", "subs"], ["HGETALL", "unsub"], ["HGETALL", "mlog"], ["SMEMBERS", "accts"]]);
  const hash = (arr) => { const o = {}; for (let i = 0; i + 1 < (arr || []).length; i += 2) { try { o[arr[i]] = JSON.parse(arr[i + 1]); } catch (e) { o[arr[i]] = arr[i + 1]; } } return o; };
  const leads = hash(leadsRaw), subs = hash(subsRaw), unsub = hash(unsubRaw), log = hash(logRaw);
  const accts = {};
  const list = (emails || []).slice(0, 2000);
  for (let i = 0; i < list.length; i += 100) {
    const got = await pipe(list.slice(i, i + 100).map((e) => ["GET", "acct:" + e]));
    got.forEach((raw) => { try { const u = JSON.parse(raw); if (u && u.email) accts[u.email] = u; } catch (e) {} });
  }
  const camp = CAMPAIGNS.find((c) => today >= c.from && today <= c.to);
  const p1 = await prices(1), p2 = camp ? await prices(camp.adults) : p1;
  const cheapest = (p, n, budget) => Object.entries(p).filter(([, v]) => !budget || v <= budget).sort((a, b) => a[1] - b[1]).slice(0, n).map(([code, price]) => ({ code, price }));
  const people = new Set([...Object.keys(leads), ...Object.keys(subs), ...Object.keys(accts)]);
  const out = [];
  for (const email of people) {
    const u = accts[email], lead = leads[email], sub = subs[email], lg = log[email] || {};
    if (unsub[email]) continue;
    const mk = !!((u && u.mk) || (lead && lead.mk) || (sub && sub.consent && !sub.test));
    if (!mk) continue;
    const lang = (u && u.lang) || (lead && lead.lang) || (sub && sub.lang) || "en";
    const lastMk = Math.max(0, ...Object.entries(lg).filter(([k]) => k !== "welcome").map(([, v]) => +v || 0));
    const fq = (u && u.np && u.np.fq) || "2w"; if (fq === "0") continue; // notifications paused in the profile
    if (now - lastMk < (fq === "1w" ? 164 : 44) * H) continue; // at most one deal email every 2 days (or one a week if chosen)
    let pick = null;
    if (!u && lead && !lg.finish && now - (lead.seen || lead.at) > 20 * H && !(lead.sc && !(lead.saved || []).length)) {
      const deals = (lead.saved || []).filter((c) => p1[c]).slice(0, 3).map((code) => ({ code, price: p1[code] }));
      pick = { type: "finish", key: "finish", data: { deals } };
    }
    else if (u && !lg.profile && now - (u.at || now) > 48 * H && (!u.first || !u.home)) pick = { type: "profile", key: "profile", data: { first: u.first } };
    if (!pick && thursday && !lg["wk" + today]) {
      const saved = u ? (u.saved || []).map((s) => s.code).filter((c) => p1[c]).slice(0, 3).map((code) => ({ code, price: p1[code] })) : [];
      const deals = saved.length ? saved : cheapest(p1, 3, sub && sub.budget);
      if (deals.length) pick = { type: "weekly", key: "wk" + today, data: { deals, saved: !!saved.length, min: Math.min(...deals.map((d) => d.price)) } };
    }
    if (!pick && camp && !lg[camp.id]) {
      const deals = cheapest(p2, 3);
      if (deals.length) pick = { type: camp.type, key: camp.id, data: { deals } };
    }
    if (pick) out.push({ email, lang, ...pick });
  }
  const order = { finish: 0, profile: 1, weekly: 2, xmas: 3, newyear: 3 };
  out.sort((a, b) => order[a.type] - order[b.type]);
  return { today, thursday, campaign: camp ? camp.id : null, prices: Object.keys(p1).length, people: people.size, sends: out.slice(0, opts && opts.cap ? opts.cap : DAY_CAP), skippedOverCap: Math.max(0, out.length - DAY_CAP) };
}

/* Price alerts: for every saved weekend with an alert, compare this morning's cheapest price (snapshot of the next weekend, made by prewarm.js)
   or, for other airports, dates and group sizes, the price found by watchPrices() at ~05:00 UTC) with the price when it was saved. Sends only if it fell by max(10 EUR, 3%), at most one alert per weekend every 2 days; dates in the past are dropped. */
const cheapestOf = (list) => { const m = Math.min(...(list || []).map((x) => +x.price_total).filter((v) => v > 0)); return isFinite(m) ? Math.round(m) : 0; };
const snapKey = (w) => `snap:${w.o}-${w.f}-${w.t}-${w.a}`, wpKey = (w) => `wp:${w.o}-${w.code}-${w.f}-${w.t}-${w.a}`;
async function watchPrices(budgetMs) { // one live search per airport + city + dates + people, soonest trips first; stops in time for the 60 s limit
  const t0 = Date.now(), max = budgetMs || 40000, today = ymd(romeNow()), snaps = {}, need = new Map(), unsub = new Set();
  const [raw, ur] = await pipe([["HGETALL", "watch"], ["HGETALL", "unsub"]]);
  for (let i = 0; i + 1 < (ur || []).length; i += 2) unsub.add(ur[i]);
  for (let i = 0; i + 1 < (raw || []).length; i += 2) {
    let w; try { w = JSON.parse(raw[i + 1]); } catch (e) { continue; }
    if (!w || !w.email || unsub.has(w.email) || w.f < today || w.a > 4 || w.o === w.code || need.has(wpKey(w))) continue;
    const k = snapKey(w); if (snaps[k] === undefined) { try { snaps[k] = JSON.parse((await cmd(["GET", k])) || "null"); } catch (e) { snaps[k] = null; } }
    if (snaps[k] && snaps[k].results && cheapestOf(snaps[k].results[w.code])) continue; // already in the nightly snapshot
    need.set(wpKey(w), w);
  }
  const { callTool, pool } = require("./_mcp"), list = [...need.values()].sort((x, y) => (x.f < y.f ? -1 : x.f > y.f ? 1 : 0)), n = { needed: list.length, found: 0, none: 0, failed: 0, late: 0 };
  await pool(list, 15, async (w) => {
    if (Date.now() - t0 > max) { n.late++; return; }
    try {
      const r = await callTool("search_flight_and_hotel_package", { origin: w.o, destination: w.code, date_from: w.f, date_to: w.t, adults: String(w.a), max_results: 6, lang: "it", sort: "recommended" });
      if (r.error) { n.failed++; return; }
      const m = cheapestOf(r.payload && r.payload.products_summary); if (!m) { n.none++; return; }
      await cmd(["SET", wpKey(w), String(m), "EX", 12 * 3600]); n.found++;
    } catch (e) { n.failed++; }
  });
  return { ...n, ms: Date.now() - t0 };
}
async function watches(dry) {
  const raw = (await cmd(["HGETALL", "watch"])) || [], unsub = {}; const ur = (await cmd(["HGETALL", "unsub"])) || []; for (let i = 0; i + 1 < ur.length; i += 2) unsub[ur[i]] = 1;
  const today = ymd(romeNow()), out = [], cache = {}, acc = {};
  for (let i = 0; i + 1 < raw.length; i += 2) {
    let w; try { w = JSON.parse(raw[i + 1]); } catch (e) { continue; }
    if (!w || !w.email) continue;
    if (w.f < today) { if (!dry) await cmd(["HDEL", "watch", raw[i]]); continue; }
    if (unsub[w.email]) continue;
    if (!(w.email in acc)) { try { acc[w.email] = JSON.parse((await cmd(["GET", "acct:" + w.email])) || "null"); } catch (e) { acc[w.email] = null; } }
    const np = acc[w.email] && acc[w.email].np; if (np && (np.pa === false || np.fq === "0")) continue; // price alerts switched off / paused in the profile
    const k = snapKey(w);
    if (cache[k] === undefined) { try { cache[k] = JSON.parse((await cmd(["GET", k])) || "null"); } catch (e) { cache[k] = null; } }
    const j = cache[k]; let now = j && j.results ? cheapestOf(j.results[w.code]) : 0;
    if (!now) { try { now = Math.round(+(await cmd(["GET", wpKey(w)])) || 0); } catch (e) {} }
    if (!now) continue;
    if (!w.tracked) { // the saved price was the visitor's chosen hotel, this one is the cheapest hotel: start comparing from here, or the first email would announce a drop that never happened
      if (!dry) { w.price = Math.min(w.price, now); w.tracked = true; await cmd(["HSET", "watch", raw[i], JSON.stringify(w)]); }
      continue;
    }
    if (now <= w.price - Math.max(10, Math.round(w.price * 0.03)) && Date.now() - (w.notified || 0) > 44 * H) out.push({ key: raw[i], w, now });
  }
  return out;
}
async function sendWatches(dry) {
  const list = await watches(dry), cap = 60;
  if (dry || !mail.canSend()) return { planned: list.length, sent: 0 };
  let sent = 0;
  for (const x of list.slice(0, cap)) {
    const r = await mail.send(x.w.email, "drop", x.w.lang, { code: x.w.code, was: x.w.price, now: x.now }).catch(() => ({ ok: false }));
    if (r.ok) { sent++; x.w.price = x.now; x.w.notified = Date.now(); await cmd(["HSET", "watch", x.key, JSON.stringify(x.w)]); } else if (r.status === 429) break;
    await new Promise((ok) => setTimeout(ok, 300));
  }
  return { planned: list.length, sent };
}

async function run(opts) {
  const p = await plan(opts);
  let wr = { planned: 0, sent: 0 }; try { wr = await sendWatches(!!(opts && opts.dry)); } catch (e) {}
  if (opts && opts.dry) return { dry: true, alerts: wr.planned, canSend: mail.canSend(), via: mail.via(), ...p, sends: p.sends.map((s) => ({ email: s.email.replace(/^(.).*(@.*)$/, "$1***$2"), type: s.type, lang: s.lang })) };
  if (!mail.canSend()) return { off: true, reason: "GMAIL_APP_PASSWORD (or RESEND_API_KEY + MAIL_FROM) not set", would: p.sends.length };
  let sent = 0, failed = 0;
  for (const s of p.sends) {
    const r = await mail.send(s.email, s.type, s.lang, s.data).catch((e) => ({ ok: false, error: String(e) }));
    if (r.ok) {
      sent++;
      const lg = JSON.parse((await cmd(["HGET", "mlog", s.email])) || "{}") || {};
      lg[s.key] = Date.now(); await cmd(["HSET", "mlog", s.email, JSON.stringify(lg)]);
    } else { failed++; if (r.status === 429) break; }
    await new Promise((ok) => setTimeout(ok, 300)); // gentle pace for Gmail / Resend
  }
  await cmd(["LPUSH", "mailruns", JSON.stringify({ at: Date.now(), sent, failed, planned: p.sends.length })]); await cmd(["LTRIM", "mailruns", 0, 60]);
  return { sent, failed, planned: p.sends.length, campaign: p.campaign, alerts: wr };
}

module.exports = { run, plan, watchPrices, CAMPAIGNS };
