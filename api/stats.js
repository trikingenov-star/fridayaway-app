// GET /api/stats?key=...   Aggregated, anonymous usage of Fridayaway (only for the owner: needs STATS_KEY).
const { cmd, pipe } = require("./_kv");
module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.query && req.query.social !== undefined) return require("./_social.js")(req, res);
  if (req.query && req.query.digest !== undefined) return require("./_digest.js")(req, res); // short summary for automations, own key (STATS_KEY_AUTO)
  const key = String((req.query && req.query.key) || "");
  if (!process.env.STATS_KEY || key !== process.env.STATS_KEY) return res.status(401).json({ error: "wrong key" });
  // Exclude a device from every statistic, past and future: ?exclude=<uid> (add) or ?exclude=<uid>&undo=1 (remove); ?excluded=1 lists how many
  const okUid = (x) => /^[a-z0-9]{6,40}$/i.test(String(x || ""));
  if (req.query && req.query.exclude !== undefined) {
    const u = String(req.query.exclude); if (!okUid(u)) return res.status(400).json({ error: "bad id" });
    try { await cmd([req.query.undo ? "SREM" : "SADD", "stats:excl", u]); } catch (e) { return res.status(500).json({ error: "could not save" }); }
    let n = 0; try { n = Number(await cmd(["SCARD", "stats:excl"])) || 0; } catch (e) {}
    return res.status(200).json({ ok: true, excluded: !req.query.undo, devices: n });
  }
  let EXTRA = []; try { EXTRA = ((await cmd(["SMEMBERS", "stats:excl"])) || []).filter(okUid); } catch (e) {}
  if (req.query && req.query.excluded) return res.status(200).json({ devices: EXTRA.length });
  // Read events fast: past days are merged once into one summary file each (agg/DAY.json), only today is read file by file
  const subsAll = async () => { try { const h = (await cmd(["HVALS", "subs"])) || []; return h.map((x) => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean); } catch (e) { return []; } };
  if (req.query && req.query.subs) { // Thursday alert sign-ups (latest record per email)
    const recs = await subsAll(); const by = {}; recs.forEach((r) => { if (!by[r.email] || r.at > by[r.email].at) by[r.email] = r; });
    return res.status(200).json({ count: Object.keys(by).length, subscribers: Object.values(by).sort((a, b) => b.at - a.at) });
  }
  // optional period: ?from=YYYY-MM-DD&to=YYYY-MM-DD (days in Italian time); without it, everything
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
  const qf = req.query && isDay(req.query.from) ? req.query.from : "", qt = req.query && isDay(req.query.to) ? req.query.to : qf;
  const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const local = (ts) => new Date(ts).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  let days = ((await cmd(["SMEMBERS", "ev:days"])) || []).sort();
  const allDays = days.slice();
  if (qf) days = days.filter((d) => d >= shift(qf, -1) && d <= shift(qt, 1)); // stored days are UTC: read one extra on each side
  const recs = []; let nfiles = 0;
  for (let i = 0; i < days.length; i += 6) { // a few days per request keeps every reply small
    const part = await pipe(days.slice(i, i + 6).map((d) => ["LRANGE", "ev:" + d, 0, -1]));
    part.forEach((lst) => (lst || []).forEach((x) => { try { recs.push(JSON.parse(x)); nfiles++; } catch (e) {} }));
  }
  const S = {};
  const EXCL = new Set(String(process.env.STATS_EXCLUDE || "").split(",").map((x) => x.trim()).filter(Boolean));
  EXTRA.forEach((x) => EXCL.add(x));
  const exS = {}; { const ex = new Set(EXTRA); recs.forEach((r) => { if (!r.uid || !ex.has(r.uid)) return; const o = exS[r.uid] || (exS[r.uid] = { uid: r.uid, dev: r.dev, os: r.os, country: r.country, sids: new Set(), last: 0, first: r.at, events: 0 }); o.sids.add(r.sid); o.last = Math.max(o.last, r.at); o.first = Math.min(o.first, r.at); o.events += (r.ev || []).length; }); }
  recs.filter((r) => !String(r.sid).startsWith("selftest") && !EXCL.has(r.sid) && !(r.uid && EXCL.has(r.uid))).forEach((r) => { const s = S[r.sid] || (S[r.sid] = { sid: r.sid, uid: r.uid || "", dev: r.dev, os: r.os, country: r.country, first: r.at, iab: r.iab || "", ev: [] }); s.first = Math.min(s.first, r.at); if (r.uid) s.uid = r.uid; s.ev.push(...r.ev); });
  const sessions = Object.values(S).filter((s) => !qf || (local(s.first) >= qf && local(s.first) <= qt));
  const inc = (o, k, n = 1) => { if (k === undefined || k === null || k === "") k = "?"; o[k] = (o[k] || 0) + n; };
  const out = { sessions: sessions.length, events: 0, sources: {}, sourceFunnel: {}, byType: {}, byDay: {}, devices: {}, os: {}, countries: {}, origins: {}, budgets: {}, flyFilter: {},
    funnel: { opened: 0, searched: 0, swiped: 0, openedDetails: 0, pressedBook: 0, openedCheckout: 0 },
    cities: {}, checkouts: [], together: { games: 0, finished: 0, matches: 0 }, swipesPerSession: 0, installs: 0 };
  let swipeTotal = 0;
  sessions.forEach((s) => {
    inc(out.devices, s.dev); inc(out.os, s.os); inc(out.countries, s.country); inc(out.byDay, local(s.first));
    const has = (t) => s.ev.some((e) => e.t === t);
    const op = s.ev.find((e) => e.t === "open"), d0 = (op && op.d) || {};
    const src = d0.g ? d0.g : s.iab ? s.iab + " (in-app browser)" : d0.ref ? (/facebook|fb\.|m\.facebook/.test(d0.ref) ? "facebook (no tag)" : /instagram/.test(d0.ref) ? "instagram (no tag)" : /linkedin|lnkd/.test(d0.ref) ? "linkedin (no tag)" : d0.ref) : "direct / WhatsApp / unknown";
    inc(out.sources, src); const sf = out.sourceFunnel[src] || (out.sourceFunnel[src] = { visits: 0, swiped: 0, time: 0 }); sf.visits++; if (has("swipe")) sf.swiped++;
    const tt = s.ev.filter((e) => e.t === "time").map((e) => (e.d && e.d.s) || 0); sf.time += Math.min(tt.length ? Math.max(...tt) : 0, 1800);
    if (has("open")) out.funnel.opened++; if (has("search")) out.funnel.searched++; if (has("swipe")) out.funnel.swiped++;
    if (has("sheet")) out.funnel.openedDetails++; if (has("book")) out.funnel.pressedBook++; if (has("checkout")) out.funnel.openedCheckout++;
    s.ev.forEach((e) => {
      out.events++; inc(out.byType, e.t); const d = e.d || {};
      if (e.t === "search") { inc(out.origins, d.o); if (d.b) inc(out.budgets, d.b <= 500 ? "≤€500" : d.b <= 800 ? "€501–800" : d.b <= 1200 ? "€801–1200" : ">€1200"); else inc(out.budgets, "no limit"); }
      if (e.t === "ready" && d.ms) { (out._ready = out._ready || []).push(d.ms); if (d.snap) out._readySnap = (out._readySnap || 0) + 1; }
      if (e.t === "alert_signup") out.alertSignups = (out.alertSignups || 0) + 1;
      if (e.t === "fly_filter") inc(out.flyFilter, d.m ? d.m / 60 + "h" : "any");
      if (e.t === "swipe") { swipeTotal++; const c = out.cities[d.c] || (out.cities[d.c] = { saved: 0, skipped: 0, details: 0, book: 0, checkout: 0 }); d.like ? c.saved++ : c.skipped++; }
      if (["sheet", "book", "checkout"].includes(e.t) && d.c) { const c = out.cities[d.c] || (out.cities[d.c] = { saved: 0, skipped: 0, details: 0, book: 0, checkout: 0 }); c[e.t === "sheet" ? "details" : e.t]++; }
      if (e.t === "checkout") out.checkouts.push({ c: d.c, p: d.p, at: e.ts });
      if (e.t === "together_start") out.together.games++;
      if (e.t === "together_end") { out.together.finished++; out.together.matches += d.m || 0; }
      if (e.t === "install") out.installs++;
    });
  });
  /* user path: the first actions of each session (technical/automatic events left out, repeated taps on the same thing count once) */
  const SKIP = new Set(["home_acts_shown", "hotel_gone", "alert_no", "alert_on", "time", "ready", "open", "deal_shown", "vx_shown", "promo_shown", "ob_shown", "signup_shown", "alert_shown", "install_popup", "events_open", "plan_remove", "lang", "theme", "undo", "map_from", "map_on", "sight_open", "hotel_section", "price_fix", "price_diff", "bp_swipe", "bp_more", "install_close", "signup_close", "alert_close", "tutorial_open", "help_open", "sheet_close"]);
  const TABN = { discover: "Discover tab", acts: "Activities tab", together: "Together tab", saved: "Saved tab", profile: "Profile tab", drop: "Drop tab", case: "Case tab" };
  const lab = (e) => { const d = e.d || {}; switch (e.t) {
    case "swipe": return d.like ? "Saved a destination (swipe)" : "Skipped a destination (swipe)";
    case "search": return "Ran a search"; case "sheet": return "Opened a destination"; case "book": return "Pressed Book"; case "checkout": return "Opened checkout";
    case "tab": return TABN[d.t] || ("Tab " + d.t);
    case "hdr": return /^sv|sav|heart|preferiti/i.test(d.b) ? "Header: Saved" : /^t3|top/i.test(d.b) ? "Header: Top 3" : "Header: " + d.b;
    case "pill_open": return "Opened a filter (" + (d.m || "?") + ")"; case "budget_chip": return "Picked a budget"; case "vibe_chip": return "Picked a vibe";
    case "plan_add": return "Added an activity to the plan"; case "plan_tap": return "Tapped an activity"; case "vx_click": case "exp_click": return "Opened an activity link"; case "act_search": return "Searched activities";
    case "map_open": case "map_pin": case "map_save": case "map_search": return "Used the map"; case "reveal": return "Revealed the intro"; case "intro_skip": return "Skipped the intro";
    case "ob_step": case "ob_end": case "ob_skip": return "Onboarding"; case "su_name": case "su_mood": return "Sign-up questions"; case "together_start": return "Started Together";
    case "profile_open": case "profile_edit": case "profile_tag": case "profile_photo": case "account": return "Profile"; case "alert_signup": return "Signed up for the alert"; case "fly_filter": return "Max flight time"; case "install_click": case "install": case "install_choice": return "Install";
    default: return e.t; } };
  const stepAgg = [0, 1, 2, 3, 4].map(() => ({ n: 0, acts: {}, t: 0 })); out.paths = { steps: [], first: {}, sessionsWithAction: 0 };
  sessions.forEach((s) => {
    const evs = s.ev.filter((e) => e.ts).sort((x, y) => x.ts - y.ts); if (!evs.length) return; const t0 = evs[0].ts;
    const seq = []; evs.forEach((e) => { if (SKIP.has(e.t)) return; const l = lab(e); if (seq.length && seq[seq.length - 1].l === l) return; seq.push({ l, sec: Math.round((e.ts - t0) / 1000) }); });
    if (!seq.length) return; out.paths.sessionsWithAction++; inc(out.paths.first, seq[0].l);
    seq.slice(0, 5).forEach((x, i) => { const g = stepAgg[i]; g.n++; inc(g.acts, x.l); g.t += Math.min(x.sec, 1800); });
  });
  out.paths.steps = stepAgg.map((g) => ({ n: g.n, avgSec: g.n ? Math.round(g.t / g.n) : 0, top: Object.entries(g.acts).sort((x, y) => y[1] - x[1]).slice(0, 3) }));
  /* activities: what people add to their plan, by title and by kind (kind guessed from the title) */
  const KIND = [["Food & wine", /wine|vino|tapas|food|cook|taste|tasting|degust|brew|beer|cheese|olive|market|pizza|gastr|chocolate|gelato/i], ["Water & beach", /boat|sail|kayak|snorkel|dive|diving|surf|swim|beach|cruise|jet|paddle|catamaran|dolphin|whale|rafting|barca|vela/i], ["Museums & tickets", /museum|museo|gallery|ticket|skip the line|entry|admission|palace|castle|cathedral|tower|alhambra|sagrada|colosseum|vatican|louvre|tour of the|basilica|abbey/i], ["Outdoor & adventure", /hike|trek|climb|bike|cycle|e-bike|quad|buggy|zip|canyon|volcano|safari|horse|ski|snow|cave|park|trail|via ferrata|camel/i], ["Tours & city", /tour|walking|guided|city|old town|bus|tuk|segway|free walk|day trip|excursion|transfer/i], ["Wellness & shows", /spa|thermal|bath|hammam|massage|show|concert|flamenco|opera|theatre|theater|cabaret|ballet|yoga/i]];
  out.activities = { added: 0, kinds: {}, top: {}, searches: {}, clicksByCity: {} };
  sessions.forEach((s) => s.ev.forEach((e) => { const d = e.d || {};
    if (e.t === "plan_add" && d.k === "act") { out.activities.added++; const t = String(d.a || "").trim(); if (t) { inc(out.activities.top, t); const k = (KIND.find((x) => x[1].test(t)) || ["Other"])[0]; inc(out.activities.kinds, k); } else inc(out.activities.kinds, "Other"); }
    if (e.t === "act_search" && d.q) inc(out.activities.searches, String(d.q).toLowerCase().slice(0, 30));
    if ((e.t === "vx_click" || e.t === "exp_click") && d.c) inc(out.activities.clicksByCity, d.c);
  }));
  { const pr = (o, n) => Object.fromEntries(Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n)); out.activities.top = pr(out.activities.top, 8); out.activities.searches = pr(out.activities.searches, 8); out.activities.clicksByCity = pr(out.activities.clicksByCity, 8); }
  /* time spent: active seconds reported by the app ("time" events); older sessions fall back to first→last event */
  const durs = sessions.map((s) => {
    const t = s.ev.filter((e) => e.t === "time").map((e) => (e.d && e.d.s) || 0);
    let sec = t.length ? Math.max(...t) : (s.ev.length > 1 ? (Math.max(...s.ev.map((e) => e.ts)) - Math.min(...s.ev.map((e) => e.ts))) / 1000 : 0);
    /* a tab left open in the background must not distort the average: one session counts at most 30 minutes */
    return { key: s.uid || s.sid, sec: Math.min(Math.round(sec), 30 * 60), measured: t.length > 0 };
  });
  const users = {}; durs.forEach((d) => { users[d.key] = (users[d.key] || 0) + d.sec; });
  const uv = Object.values(users), sv = durs.map((d) => d.sec).sort((a, b) => a - b);
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
  const buckets = { "< 30 s": 0, "30 s – 2 min": 0, "2 – 5 min": 0, "5 – 15 min": 0, "> 15 min": 0 };
  sv.forEach((x) => buckets[x < 30 ? "< 30 s" : x < 120 ? "30 s – 2 min" : x < 300 ? "2 – 5 min" : x < 900 ? "5 – 15 min" : "> 15 min"]++);
  out.time = { avgPerSession: avg(sv), medianPerSession: sv.length ? sv[Math.floor(sv.length / 2)] : 0, avgPerUser: avg(uv), users: uv.length, measured: durs.filter((d) => d.measured).length, buckets };
  { const dt = {}; sessions.forEach((x, i) => { const k = local(x.first); (dt[k] = dt[k] || []).push(durs[i].sec); }); out.dayTime = Object.fromEntries(Object.entries(dt).map(([k, v]) => [k, avg(v)])); }
  { /* visits that came from Instagram (tagged link or referrer), per day: sessions, average time, swipers */
    const ig = {}; sessions.forEach((x, i) => { const op = x.ev.find((e) => e.t === "open"), d0 = (op && op.d) || {}; const src = String(d0.g || d0.ref || x.iab || "");
      if (!/insta|^ig/i.test(src) && x.iab !== "instagram") return; const k = local(x.first), g = ig[k] || (ig[k] = { n: 0, time: 0, swiped: 0, users: new Set() }); g.n++; g.time += durs[i].sec; g.users.add(x.uid || x.sid); if (x.ev.some((e) => e.t === "swipe")) g.swiped++; });
    out.igByDay = Object.fromEntries(Object.entries(ig).map(([k, g]) => [k, { n: g.n, users: g.users.size, avgTime: g.n ? Math.round(g.time / g.n) : 0, swiped: g.swiped }])); }
  { const U = {}; sessions.forEach((x, i) => { const k = x.uid || x.sid, u = U[k] || (U[k] = { uid: x.uid || "", dev: x.dev, os: x.os, country: x.country, sessions: 0, sec: 0, first: x.first, last: x.first }); u.sessions++; u.sec += durs[i].sec; u.first = Math.min(u.first, x.first); u.last = Math.max(u.last, x.first); });
    out.topUsers = Object.values(U).sort((a, b) => b.sec - a.sec).slice(0, 12).map((u) => ({ ...u, first: new Date(u.first).toISOString(), last: new Date(u.last).toISOString() })); out.excludedDevices = EXTRA.length; out.excludedList = EXTRA.map((u) => { const o = exS[u]; return o ? { uid: u, dev: o.dev, os: o.os, country: o.country, sessions: o.sids.size, events: o.events, first: new Date(o.first).toISOString(), last: new Date(o.last).toISOString() } : { uid: u, sessions: 0, events: 0 }; }).sort((x, y) => String(y.last || "").localeCompare(String(x.last || ""))).slice(0, 30); }
  out.swipesPerSession = sessions.length ? Math.round((swipeTotal / sessions.length) * 10) / 10 : 0;
  if (req.query && req.query.detail === "1") out.list = sessions.map((s, i) => ({ sid: s.sid, uid: s.uid, dev: s.dev, os: s.os, country: s.country, first: new Date(s.first).toISOString(), n: s.ev.length, types: [...new Set(s.ev.map((e) => e.t))].join(","), span: Math.round((Math.max(...s.ev.map((e) => e.ts)) - Math.min(...s.ev.map((e) => e.ts))) / 1000) }));
  Object.values(out.sourceFunnel).forEach((x) => { x.avgTime = x.visits ? Math.round(x.time / x.visits) : 0; delete x.time; });
  /* return rate: a visitor (same browser) who comes back at least 30 minutes after the previous visit; "another day" = visits on 2+ days */
  const byUser = {};
  sessions.forEach((s) => { if (!s.uid) return; const ts = s.ev.map((e) => e.ts).filter(Boolean); if (!ts.length) return; (byUser[s.uid] = byUser[s.uid] || []).push({ a: Math.min(...ts), b: Math.max(...ts) }); });
  let tracked = 0, back = 0, backDay = 0, visits = 0;
  Object.values(byUser).forEach((list) => {
    list.sort((x, y) => x.a - y.a); tracked++;
    const v = [list[0]]; list.slice(1).forEach((x) => { const last = v[v.length - 1]; if (x.a - last.b >= 30 * 60 * 1000) v.push(x); else last.b = Math.max(last.b, x.b); });
    visits += v.length; if (v.length > 1) back++;
    if (new Set(v.map((x) => new Date(x.a + 3600e3).toISOString().slice(0, 10))).size > 1) backDay++;
  });
  out.returning = { users: tracked, returned: back, returnedOtherDay: backDay, rate: tracked ? Math.round((back / tracked) * 100) : 0, rateOtherDay: tracked ? Math.round((backDay / tracked) * 100) : 0, visitsPerUser: tracked ? Math.round((visits / tracked) * 10) / 10 : 0 };
  try { // Thursday alert sign-ups: latest record per email, without the owner's and test devices
    const sr = await subsAll(); const by = {}; sr.forEach((r) => { if (!by[r.email] || r.at > by[r.email].at) by[r.email] = r; });
    out.subscribers = Object.values(by).filter((r) => !r.test && !(r.uid && EXCL.has(r.uid))).length;
  } catch (e) { out.subscribers = 0; }
  { const r = (out._ready || []).sort((x, y) => x - y); out.ready = { n: r.length, median: r.length ? r[Math.floor(r.length / 2)] : 0, instant: out._readySnap || 0 }; delete out._ready; delete out._readySnap; }
  try { out.accounts = Number(await cmd(["SCARD", "accts"])) || 0; } catch (e) { out.accounts = 0; }
  out.period = qf ? { from: qf, to: qt } : null; out.firstDay = allDays.length ? allDays[0] : null;
  out.updated = Date.now(); out.files = nfiles;
  return res.status(200).json(out);
};
