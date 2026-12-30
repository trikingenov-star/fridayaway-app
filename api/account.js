// POST /api/account {action, ...}  ->  Fridayaway user accounts (email + password), stored in Redis.
// actions: register {email,password} | login {email,password} | google {credential} | me {token} | logout {token}
// GET /api/account?cfg=1 -> {google: "<Google OAuth client id>"} (empty when GOOGLE_CLIENT_ID is not set: the Google button stays hidden)
//          save {token, saved:[{code,j}]} | alerts {token, on, b, o, a, l} | profile {token, first?, last?, birth? (YYYY-MM-DD), home? (3-letter city code), tags?, av?, np? {pa, fq: 2w|1w|0}} | mk {token, on} | delete {token}
const { cmd, pipe } = require("./_kv");
const mail = require("./_mail");
const crypto = require("crypto");
const DAY = 86400, SESS_TTL = 180 * DAY;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const scrypt = (pw, salt) => new Promise((ok, ko) => crypto.scrypt(pw, salt, 64, (e, k) => (e ? ko(e) : ok(k.toString("hex")))));
const pub = (u) => ({ email: u.email, saved: u.saved || [], alerts: !!u.alerts, at: u.at, first: u.first || "", last: u.last || "", birth: u.birth || "", home: u.home || "", mk: !!u.mk, tags: u.tags || [], av: u.av || "", np: u.np || null });
const langOf = (l) => (l === "it" || l === "es" ? l : "en");
// welcome email right after a new profile (never blocks sign-up for more than ~3 s, and never fails it)
async function welcome(u) {
  if (!mail.canSend()) return;
  try {
    await Promise.race([mail.send(u.email, "welcome", u.lang, { first: u.first }).then((r) => r.ok && cmd(["HSET", "mlog", u.email, JSON.stringify({ welcome: Date.now() })])), new Promise((r) => setTimeout(r, 3000))]);
  } catch (e) {}
}
const cleanName = (v) => String(v || "").replace(/[<>&"\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
const cleanSaved = (list) => (Array.isArray(list) ? list : []).slice(0, 80)
  .map((s) => ({ code: String((s && s.code) || "").replace(/[^A-Z]/g, "").slice(0, 3), j: Math.max(0, Math.min(40, Number(s && s.j) || 0)) }))
  .filter((s) => s.code.length === 3);

async function getUser(email) { const raw = await cmd(["GET", "acct:" + email]); try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
const putUser = (u) => cmd(["SET", "acct:" + u.email, JSON.stringify(u)]);
// a session remembers the profile's "sv" (session version): when sv changes, every older session stops working.
// Stored as "email sv" (an email never contains a space); sessions made before this have only the email = version 0.
async function newSession(u) { const t = crypto.randomBytes(24).toString("hex"); await cmd(["SET", "sess:" + t, u.email + " " + (u.sv || 0), "EX", SESS_TTL]); return t; }
async function fromToken(token) {
  const t = String(token || "").replace(/[^a-f0-9]/g, ""); if (t.length !== 48) return null;
  const v = await cmd(["GET", "sess:" + t]); if (!v) return null;
  const [email, sv] = String(v).split(" ");
  const u = await getUser(email); return u && (Number(sv) || 0) === (u.sv || 0) ? { u, t } : null;
}

const GID = process.env.GOOGLE_CLIENT_ID || "";
// Google Identity Services ID token -> verified email (checked by Google's tokeninfo endpoint)
async function googleEmail(cred) {
  if (!GID || !cred || String(cred).length > 4096) return null;
  const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(cred));
  if (!r.ok) return null;
  const j = await r.json().catch(() => ({}));
  const okIss = j.iss === "accounts.google.com" || j.iss === "https://accounts.google.com";
  if (j.aud !== GID || !okIss || String(j.email_verified) !== "true" || !(Number(j.exp) * 1000 > Date.now())) return null;
  const email = String(j.email || "").trim().toLowerCase().slice(0, 120);
  return EMAIL_RE.test(email) ? email : null;
}

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method === "GET") return res.status(200).json({ google: GID });
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const action = String(b.action || "");
  try {
    if (action === "google") {
      const email = await googleEmail(b.credential);
      if (!email) return res.status(401).json({ error: "google" });
      let u = await getUser(email), fresh = false;
      if (!u) {
        u = { email, google: true, at: Date.now(), sv: Date.now(), saved: cleanSaved(b.saved), alerts: false, src: String(b.g || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 40), lang: langOf(b.l), mk: !!b.mk, mkAt: b.mk ? Date.now() : 0 };
        fresh = true;
        await cmd(["SET", "acct:" + email, JSON.stringify(u), "NX"]); u = (await getUser(email)) || u;
        await cmd(["SADD", "accts", email]);
      } else {
        const add = cleanSaved(b.saved).filter((s) => !(u.saved || []).some((x) => x.code === s.code));
        // we never check that an email + password sign-up owns the address, but Google does: from now on only Google opens this profile
        // (whoever set the old password, and every device signed in before, is out)
        const pwd = !!u.hash; if (pwd) { delete u.hash; delete u.salt; u.sv = Math.max(Date.now(), (u.sv || 0) + 1); }
        if (pwd || add.length || !u.google || (b.mk && !u.mk)) { u.google = true; u.saved = (u.saved || []).concat(add).slice(0, 80); if (b.mk && !u.mk) { u.mk = true; u.mkAt = Date.now(); } await putUser(u); }
      }
      if (fresh) await welcome(u);
      return res.status(200).json({ token: await newSession(u), user: pub(u) });
    }
    if (action === "register" || action === "login") {
      const email = String(b.email || "").trim().toLowerCase().slice(0, 120), pw = String(b.password || "");
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "email" });
      if (pw.length < 6 || pw.length > 200) return res.status(400).json({ error: "password" });
      // brute-force guard: at most 10 failed attempts per email every 15 minutes
      const fails = Number(await cmd(["GET", "fail:" + email])) || 0;
      if (fails >= 10) return res.status(429).json({ error: "wait" });
      let u = await getUser(email);
      if (action === "register") {
        if (u) return res.status(409).json({ error: "exists" });
        const salt = crypto.randomBytes(16).toString("hex");
        u = { email, salt, hash: await scrypt(pw, salt), at: Date.now(), sv: Date.now(), saved: cleanSaved(b.saved), alerts: false, src: String(b.g || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 40), lang: langOf(b.l), mk: !!b.mk, mkAt: b.mk ? Date.now() : 0 , first: cleanName(b.first || ""), last: cleanName(b.last || "") };
        const ok = await cmd(["SET", "acct:" + email, JSON.stringify(u), "NX"]);
        if (!ok) return res.status(409).json({ error: "exists" });
        await cmd(["SADD", "accts", email]);
        await welcome(u);
      } else {
        if (u && !u.hash) return res.status(401).json({ error: "google" }); // profile made with Google: no password
        const good = u && crypto.timingSafeEqual(Buffer.from(await scrypt(pw, u.salt), "hex"), Buffer.from(u.hash, "hex"));
        if (!good) { await pipe([["INCR", "fail:" + email], ["EXPIRE", "fail:" + email, 900]]); return res.status(401).json({ error: u ? "wrong" : "nouser" }); }
        // saves made before logging in on this device are merged into the account
        const add = cleanSaved(b.saved).filter((s) => !(u.saved || []).some((x) => x.code === s.code));
        if (add.length) { u.saved = (u.saved || []).concat(add).slice(0, 80); await putUser(u); }
      }
      return res.status(200).json({ token: await newSession(u), user: pub(u) });
    }
    const s = await fromToken(b.token);
    if (!s) return res.status(401).json({ error: "session" });
    if (action === "me") return res.status(200).json({ user: pub(s.u) });
    if (action === "delete") { // the person deletes their profile: account, sessions, email lists and send log
      const e = s.u.email;
      await cmd(["DEL", "acct:" + e]); await cmd(["SREM", "accts", e]); await cmd(["DEL", "sess:" + s.t]);
      try { for (const k of (await cmd(["HKEYS", "watch"])) || []) if (String(k).startsWith(e + "|")) await cmd(["HDEL", "watch", k]); } catch (x) {} // price alerts
      await cmd(["HDEL", "leads", e]); await cmd(["HDEL", "subs", e]); await cmd(["HDEL", "mlog", e]); await cmd(["HDEL", "unsub", e]);
      return res.status(204).end();
    }
    if (action === "logout") { await cmd(["DEL", "sess:" + s.t]); return res.status(204).end(); }
    if (action === "save") { s.u.saved = cleanSaved(b.saved); await putUser(s.u); return res.status(204).end(); }
    if (action === "alerts") {
      s.u.alerts = !!b.on; await putUser(s.u);
      if (s.u.alerts) {
        const rec = { email: s.u.email, budget: Math.max(0, Math.min(5000, Number(b.b) || 0)), origin: String(b.o || "MIL").replace(/[^A-Z]/g, "").slice(0, 3), adults: Math.max(1, Math.min(4, Number(b.a) || 1)),
          lang: b.l === "it" || b.l === "es" ? b.l : "en", source: "account", uid: String(b.uid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32), at: Date.now(), consent: true, test: b.t === true };
        await cmd(["HSET", "subs", s.u.email, JSON.stringify(rec)]);
      } else await cmd(["HDEL", "subs", s.u.email]);
      return res.status(200).json({ user: pub(s.u) });
    }
    if (action === "mk") { // yes/no to deal emails (profile switch)
      s.u.mk = !!b.on; if (s.u.mk) { s.u.mkAt = Date.now(); await cmd(["HDEL", "unsub", s.u.email]); } else await cmd(["HSET", "unsub", s.u.email, String(Date.now())]);
      if (b.l) s.u.lang = langOf(b.l);
      await putUser(s.u); return res.status(200).json({ user: pub(s.u) });
    }
    if (action === "profile") {
      if (b.first !== undefined) s.u.first = cleanName(b.first);
      if (b.last !== undefined) s.u.last = cleanName(b.last);
      if (b.birth !== undefined) {
        const d = String(b.birth || ""), y = Number(d.slice(0, 4));
        s.u.birth = /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) && y >= 1920 && y <= new Date().getFullYear() ? d : "";
      }
      if (b.home !== undefined) s.u.home = String(b.home || "").replace(/[^A-Z]/g, "").slice(0, 3);
      if (Array.isArray(b.tags)) s.u.tags = b.tags.map((t) => String(t).replace(/[^a-z0-9_-]/gi, "").slice(0, 24)).filter(Boolean).slice(0, 20);
      if (b.av !== undefined) s.u.av = String(b.av || "").replace(/[<>&"]/g, "").slice(0, 8);
      if (b.np && typeof b.np === "object") s.u.np = { pa: b.np.pa !== false, fq: ["2w", "1w", "0"].includes(b.np.fq) ? b.np.fq : "2w" }; // notification settings: price alerts on/off, how often
      await putUser(s.u);
      return res.status(200).json({ user: pub(s.u) });
    }
    return res.status(400).json({ error: "action" });
  } catch (e) { return res.status(500).json({ error: "server" }); }
};
