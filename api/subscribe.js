// POST /api/subscribe {email, b, o, a, l, uid, g}          ->  Thursday deals alert sign-up (one file per email address)
// POST /api/subscribe {lead:true, email, mk, l, o, uid, g, sc, picks, saved, moods, bud}  ->  email typed in the sign-up sheet (before the password); mk = said yes to emails;
//      sc/picks (3rd-swipe sheet): stored with the email; send:true (when the visitor leaves the mood step) sends the requested "pick" email once
// GET|POST /api/subscribe?unsub=<email>&t=<token>           ->  unsubscribe link in every marketing email (POST = one-click from the mail app)
const { cmd } = require("./_kv");
const mail = require("./_mail");
const { unsubOk } = mail;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

async function unsubscribe(email) {
  await cmd(["HSET", "unsub", email, String(Date.now())]);
  await cmd(["HDEL", "subs", email]);
  try { const ks = (await cmd(["HKEYS", "watch"])) || []; for (const k of ks) if (String(k).startsWith(email + "|")) await cmd(["HDEL", "watch", k]); } catch (e) {}
  const raw = await cmd(["GET", "acct:" + email]);
  if (raw) { try { const u = JSON.parse(raw); u.mk = false; u.alerts = false; await cmd(["SET", "acct:" + email, JSON.stringify(u)]); } catch (e) {} }
  const lead = await cmd(["HGET", "leads", email]);
  if (lead) { try { const x = JSON.parse(lead); x.mk = false; await cmd(["HSET", "leads", email, JSON.stringify(x)]); } catch (e) {} }
}
const page = (title, msg) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#F4F3FA;font:16px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1A1A2E">
<div style="max-width:420px;padding:32px;background:#fff;border-radius:24px;text-align:center"><div style="font:800 24px/1 inherit;margin-bottom:18px">Friday<span style="color:#FF5A7A">away</span></div>
<h1 style="font-size:22px;margin:0 0 8px">${title}</h1><p style="margin:0 0 20px;color:#3A3850">${msg}</p><a href="https://fridayaway.vercel.app/" style="color:#FF5A7A;font-weight:700">fridayaway.vercel.app</a></div></body>`;

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  const q = req.query || {};
  if (q.unsub) {
    const email = String(q.unsub).trim().toLowerCase().slice(0, 120);
    if (!EMAIL_RE.test(email) || !unsubOk(email, q.t)) { res.setHeader("content-type", "text/html; charset=utf-8"); return res.status(400).send(page("Link not valid", "This unsubscribe link is broken. Reply to any of our emails and we'll remove you by hand.")); }
    try { await unsubscribe(email); } catch (e) { res.setHeader("content-type", "text/html; charset=utf-8"); return res.status(500).send(page("Something went wrong", "Please try the link again in a minute.")); }
    if (req.method === "POST") return res.status(200).json({ ok: true });
    res.setHeader("content-type", "text/html; charset=utf-8");
    return res.status(200).send(page("You're unsubscribed", "You won't get any more deal emails from Fridayaway. Your profile and saved weekends stay as they are."));
  }
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const email = String(b.email || "").trim().toLowerCase().slice(0, 120);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "invalid email" });
  const lang = b.l === "it" || b.l === "es" ? b.l : "en", src = String(b.g || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 40);
  if (b.watch === true) { // price alert on a saved weekend: stored with the email; _mailjob.js checks it each morning and writes only if the price drops
    const code = String(b.code || "").toUpperCase(), f = String(b.f || ""), t = String(b.t || ""), o = String(b.o || "MIL").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "MIL", ad = Math.max(1, Math.min(6, Math.round(+b.a || 1)));
    const D = /^\d{4}-\d{2}-\d{2}$/;
    if (!/^[A-Z]{3}$/.test(code) || mail.city(code) === code || !D.test(f) || !D.test(t)) return res.status(400).json({ error: "bad trip" });
    try {
      let price = Math.round(+b.price || 0), live = false;
      try { const j = JSON.parse((await cmd(["GET", `snap:${o}-${f}-${t}-${ad}`])) || "null"); const m = j && j.results && Math.min(...(j.results[code] || []).map((x) => +x.price_total).filter((v) => v > 0)); if (m && isFinite(m)) { price = Math.round(m); live = true; } } catch (e) {}
      if (!(price >= 20 && price <= 20000)) return res.status(400).json({ error: "bad price" });
      await cmd(["HDEL", "unsub", email]); // asking for an alert is an explicit yes (alerts only; marketing stays as it was)
      await cmd(["HSET", "watch", `${email}|${code}|${f}`, JSON.stringify({ email, code, f, t, a: ad, o, price, lang, at: Date.now(), uid: String(b.uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 40), tracked: live })]);
      return res.status(200).json({ ok: true, tracked: live });
    } catch (e) { return res.status(500).json({ error: "save failed" }); }
  }
  if (b.lead === true) {
    try {
      const old = JSON.parse((await cmd(["HGET", "leads", email])) || "null") || {};
      const rec = { email, at: old.at || Date.now(), seen: Date.now(), lang, origin: String(b.o || old.origin || "MIL").replace(/[^A-Z]/g, "").slice(0, 3), mk: !!b.mk || !!old.mk, src: old.src || src, uid: String(b.uid || old.uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32) };
      if (b.mk) { rec.mkAt = old.mkAt || Date.now(); await cmd(["HDEL", "unsub", email]); }
      // 3rd-swipe sheet: what the visitor did (a = saved 3, b = 2, c = 1, d = 0) and the 3 weekends we promised to email
      const sc = /^[abcd]$/.test(b.sc || "") ? b.sc : null;
      const okCode = (c) => typeof c === "string" && /^[A-Z]{3}$/.test(c) && mail.city(c) !== c;
      const picks = sc && Array.isArray(b.picks) ? b.picks.filter((x) => x && okCode(x.code) && +x.price >= 20 && +x.price <= 6000).slice(0, 3).map((x) => ({ code: x.code, price: Math.round(+x.price) })) : [];
      if (sc) { rec.sc = sc; rec.saved = (Array.isArray(b.saved) ? b.saved : []).filter(okCode).slice(0, 10); rec.moods = (Array.isArray(b.moods) ? b.moods : []).map((m) => String(m).replace(/[^a-z]/g, "").slice(0, 12)).slice(0, 6); rec.bud = Math.max(0, Math.min(5000, Number(b.bud) || 0)); }
      await cmd(["HSET", "leads", email, JSON.stringify(rec)]);
      // the email they asked for ("send my Top 3"): once per address, never blocks the sheet for more than ~3 s
      if (sc && b.send === true && picks.length && mail.canSend()) {
        const lg = JSON.parse((await cmd(["HGET", "mlog", email])) || "{}") || {};
        if (!lg.pick) {
          lg.pick = Date.now(); await cmd(["HSET", "mlog", email, JSON.stringify(lg)]);
          await Promise.race([mail.send(email, "pick", lang, { sc, deals: picks, saved: rec.saved.length }).catch(() => null), new Promise((r) => setTimeout(r, 3000))]);
        }
      }
      return res.status(204).end();
    } catch (e) { return res.status(500).json({ error: "save failed" }); }
  }
  const rec = { email, budget: Math.max(0, Math.min(5000, Number(b.b) || 0)), origin: String(b.o || "MIL").replace(/[^A-Z]/g, "").slice(0, 3), adults: Math.max(1, Math.min(4, Number(b.a) || 1)),
    lang, source: src, uid: String(b.uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32), at: Date.now(), consent: true, test: b.t === true };
  if (b.unsub === true) { try { await cmd(["HDEL", "subs", email]); return res.status(204).end(); } catch (e) { return res.status(500).json({ error: "save failed" }); } }
  try {
    await cmd(["HSET", "subs", email, JSON.stringify(rec)]);
    await cmd(["HDEL", "unsub", email]);
    return res.status(204).end();
  } catch (e) { return res.status(500).json({ error: "save failed" }); }
};
