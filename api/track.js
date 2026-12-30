// POST /api/track  {sid, ev:[{t, ts, d}]}
// Product statistics: what people do inside Fridayaway. Sent only after the visitor said yes (see "statistics consent" in index.html).
// No names, emails or IP addresses here, but the visitor id is also saved next to the email of people who sign up, so it is personal data. Kept 14 months (_clean.js).
// Each flush from a browser becomes one small JSON file in the project's Vercel Blob store.
const { cmd, pipe, ready, names } = require("./_kv");
const TYPES = new Set(["account", "account_delete", "act_all", "act_below", "act_detail", "act_open", "act_search", "alert_close", "alert_manage", "alert_no", "alert_off", "alert_on", "alert_shown", "alert_signup", "book", "book_step", "bp_more", "bp_open", "bp_swipe", "budget_chip", "car_click", "cheapest_dates", "cheapest_pick", "checkout", "deal_shown", "esim_click", "events_open", "exp_click", "fdates_chip", "fdates_toggle", "fly_filter", "hdr", "help_open", "home_acts_shown", "hotel_gone", "hotel_section", "hotel_switch", "install", "install_choice", "install_click", "install_close", "install_popup", "intro_open", "intro_skip", "intro_slide", "lang", "mail_pref", "map_from", "map_on", "map_open", "map_pin", "map_save", "map_search", "notif_open", "notif_pref", "ob_end", "ob_shown", "ob_skip", "ob_step", "open", "pill_open", "plan_add", "plan_open", "plan_remove", "plan_tap", "price_detail", "price_diff", "price_fix", "profile_edit", "profile_open", "profile_photo", "profile_tag", "promo_copy", "promo_open", "promo_shown", "ready", "reveal", "search", "sheet", "sight_open", "signup_close", "signup_email", "signup_shown", "su_mood", "su_name", "svkeep", "swipe", "tab", "theme", "time", "together_end", "together_start", "tour_end", "tour_start", "tutorial_open", "undo", "vibe_chip", "vx_click", "vx_shown"]);
const clean = (d) => {
  if (!d || typeof d !== "object") return undefined;
  const o = {};
  Object.keys(d).slice(0, 14).forEach((k) => {
    const v = d[k];
    if (typeof v === "number" && isFinite(v)) o[k.slice(0, 16)] = Math.round(v * 100) / 100;
    else if (typeof v === "boolean") o[k.slice(0, 16)] = v;
    else if (typeof v === "string") o[k.slice(0, 16)] = v.slice(0, 40);
    else if (Array.isArray(v)) o[k.slice(0, 16)] = v.slice(0, 8).map((x) => String(x).slice(0, 16));
  });
  return o;
};
module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method === "GET" && req.query && req.query.health) {
    // Health check without any user data: how many event batches were stored per day in the last 7 days
    const out = {}; const now = Date.now();
    if (!ready()) return res.status(500).json({ error: "database not configured", seenVariables: names() }); // names only, never values
    try {
      const days = Array.from({ length: 7 }, (_, i) => new Date(now - i * 864e5).toISOString().slice(0, 10));
      const n = await pipe(days.map((d) => ["LLEN", "ev:" + d]));
      days.forEach((d, i) => (out[d] = { files: n[i] }));
      return res.status(200).json(out);
    } catch (e) { return res.status(500).json({ error: String(e.message || e).slice(0, 200) }); }
  }
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  if (b.excl) { // a device excludes ITSELF (opened the app with ?me=1): all its past and future events leave the stats
    const u = String(b.uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32);
    if (u.length < 6) return res.status(400).json({ error: "no id" });
    try { await cmd(["SADD", "stats:excl", u]); return res.status(204).end(); } catch (e) { return res.status(500).json({ error: "could not save" }); }
  }
  const sid = String(b.sid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32);
  if (!sid) return res.status(400).json({ error: "no session" });
  const ev = (Array.isArray(b.ev) ? b.ev : []).slice(0, 300).filter((e) => e && TYPES.has(e.t))
    .map((e) => ({ t: e.t, ts: Number(e.ts) || Date.now(), d: clean(e.d) }));
  if (!ev.length) return res.status(204).end();
  const ua = String(req.headers["user-agent"] || "");
  if (/HeadlessChrome|Playwright|Puppeteer|bot|crawler|spider/i.test(ua)) return res.status(204).end();
  const uid = String(b.uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32);
  const rec = { sid, uid, at: Date.now(), dev: /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop", os: /iPhone|iPad|Mac OS/i.test(ua) ? "Apple" : /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows" : "other", country: String(req.headers["x-vercel-ip-country"] || ""), iab: /Instagram/i.test(ua) ? "instagram" : /FBAN|FBAV|FB_IAB/i.test(ua) ? "facebook" : /TikTok|musical_ly|BytedanceWebview/i.test(ua) ? "tiktok" : /LinkedInApp/i.test(ua) ? "linkedin" : "", ev };
  try {
    const day = new Date().toISOString().slice(0, 10);
    await pipe([["RPUSH", "ev:" + day, JSON.stringify(rec)], ["SADD", "ev:days", day]]);
    return res.status(204).end();
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e).slice(0, 200) });
  }
};
