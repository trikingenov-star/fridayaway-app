// Runs every night (Vercel Cron, see vercel.json): pre-calculates next weekend's flight + hotel prices
// from Milan for 1 and 2 adults and saves them, so the app can show the cards instantly (/api/snapshot).
const { cmd } = require("./_kv");
const { callTool, pool } = require("./_mcp");
const CODES = "BCN,LIS,VLC,AGP,PMO,NAP,CAG,ATH,OPO,TFS,PRG,BUD,VIE,PAR,SPU,AMS,CPH,MAD,SVQ,PMI,IBZ,MAH,ALC,BIO,GRX,LPA,ACE,FUE,FAO,FNC,LYS,MRS,NCE,BOD,LON,EDI,DUB,BRU,BER,MUC,HAM,STO,OSL,HEL,REK,RIX,TLL,WAW,KRK,GDN,DBV,ZAD,ZAG,TIA,BEG,SOF,OTP,JTR,JMK,HER,RHO,CFU,SKG,MLA,LCA,IST,ADB,RAK,ROM,CTA,BRI,BDS,OLB,AHO,SUF".split(",");
const nextWeekend = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7 || 7)); const f = d.toISOString().slice(0, 10); d.setUTCDate(d.getUTCDate() + 2); return [f, d.toISOString().slice(0, 10)]; };
module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  const ua = String(req.headers["user-agent"] || ""), q = req.query || {};
  // test send: /api/prewarm?mailtest=weekly&l=it -> sends that email with sample data to our own inbox only
  // (MAIL_REPLY_TO, default fridayawayapp@gmail.com); at most one every 20 seconds
  if (q.mailtest) {
    const mail = require("./_mail"); if (!mail.TYPES.includes(q.mailtest)) return res.status(404).json({ types: mail.TYPES });
    try { const { cmd } = require("./_kv"); const ok = await cmd(["SET", "mailtest:lock", "1", "NX", "EX", "20"]); if (!ok) return res.status(429).json({ error: "wait 20 s" }); } catch (e) {}
    const to = process.env.MAIL_REPLY_TO || "fridayawayapp@gmail.com";
    const deals = [{ code: "ADB", price: 149 }, { code: "NAP", price: 206 }, { code: "LIS", price: 231 }];
    const r = await mail.send(to, q.mailtest, String(q.l || "en"), { first: "Bora", deals, saved: true, min: 149, sc: /^[abcd]$/.test(q.sc || "") ? q.sc : "a" }).catch((e) => ({ ok: false, error: String(e) }));
    return res.status(r.ok ? 200 : 500).json({ ...r, to, via: mail.via() });
  }
  // email previews with sample data (no personal data): /api/prewarm?preview=weekly&l=it
  if (q.preview) {
    const mail = require("./_mail"); if (!mail.TYPES.includes(q.preview)) return res.status(404).json({ types: mail.TYPES });
    const deals = [{ code: "ADB", price: 149 }, { code: "NAP", price: 206 }, { code: "LIS", price: 231 }];
    res.setHeader("content-type", "text/html; charset=utf-8");
    return res.status(200).send(mail.render(q.preview, String(q.l || "en"), { first: "Bora", deals, saved: true, min: 149, sc: /^[abcd]$/.test(q.sc || "") ? q.sc : "a" }, "preview@example.com").html);
  }
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" with every cron call once CRON_SECRET is set in the project. While it is missing
  // we still accept Vercel's user agent, so the nightly prices and emails do not stop.
  const SEC = process.env.CRON_SECRET || "";
  if (!SEC) console.warn("CRON_SECRET is not set: add it in Vercel > Settings > Environment Variables");
  const allowed = (SEC ? req.headers.authorization === `Bearer ${SEC}` : /vercel-cron/i.test(ua)) || (process.env.STATS_KEY && q.key === process.env.STATS_KEY);
  if (!allowed) return res.status(401).json({ error: "not allowed" });
  if (q.job === "watch") { // prices for alerts outside the nightly snapshot (other airports, dates or 3-4 people), used by the morning email run
    let cleaned = null; try { cleaned = await require("./_clean").clean(); } catch (e) { cleaned = { error: String(e.message || e).slice(0, 200) }; } // data past the periods in the privacy policy
    try { return res.status(200).json({ ...(await require("./_mailjob").watchPrices(35000)), cleaned }); } catch (e) { return res.status(500).json({ error: String(e.message || e).slice(0, 200) }); }
  }
  if (q.job === "mail") { // daily emails (see _mailjob.js); ?dry=1 lists who would get what, without sending
    if (q.dry !== "1") { try { const dg = require("./_digest"); const snap = await dg.snapshot(); const k = "digest:sent:" + snap.day; const first = await cmd(["SET", k, "1", "NX", "EX", 3 * 86400]).catch(() => "OK"); if (first) await dg.email(snap).catch(() => {}); } catch (e) {} } // also keep one stats snapshot per day (history for trends) and email the daily summary once
    try { return res.status(200).json(await require("./_mailjob").run({ dry: q.dry === "1" })); } catch (e) { return res.status(500).json({ error: String(e.message || e) }); }
  }
  const [f, t] = nextWeekend(), o = String(q.o || "MIL").toUpperCase(), t0 = Date.now(), done = {};
  for (const a of String(q.a || "1").split(",").slice(0, 1)) {
    const results = {};
    const rows = await pool(CODES, 25, async (d) => {
      if (d === o) return [d, []];
      if (Date.now() - t0 > 48000) return [d, null];
      const r = await callTool("search_flight_and_hotel_package", { origin: o, destination: d, date_from: f, date_to: t, adults: a, max_results: 6, lang: "it", sort: "recommended" });
      return [d, r.error ? null : (r.payload && r.payload.products_summary) || []];
    });
    rows.forEach((x) => { if (x && x[1]) results[x[0]] = x[1]; });
    const n = Object.keys(results).length;
    if (n >= 20) await cmd(["SET", `snap:${o}-${f}-${t}-${a}`, JSON.stringify({ at: Date.now(), o, f, t, a, results }), "EX", 129600]);
    if (n >= 20) { // price history for "lower than usual" badges: cheapest flight + hotel per city, one point per night, last 28 nights
      try {
        const hk = `ph:${o}-${a}`, day = new Date().toISOString().slice(0, 10);
        let hist = {}; try { hist = JSON.parse((await cmd(["GET", hk])) || "{}") || {}; } catch (e) { hist = {}; }
        for (const [c, list] of Object.entries(results)) {
          const m = Math.min(...list.map((x) => +x.price_total).filter((v) => v > 0)); if (!isFinite(m)) continue;
          const h = (hist[c] || []).filter((x) => x[0] !== day); h.push([day, Math.round(m)]); hist[c] = h.slice(-28);
        }
        await cmd(["SET", hk, JSON.stringify(hist)]);
      } catch (e) {}
    }
    done[a] = n;
  }
  return res.status(200).json({ ok: true, from: f, to: t, cities: done, ms: Date.now() - t0 });
};
