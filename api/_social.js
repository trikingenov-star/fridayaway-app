// Scheduled social posts: the generator page saves a carousel + a time, an automation (Make) asks for the one that is due and publishes it.
// Called through /api/stats?social=<op> (no extra serverless function). Keys: STATS_KEY (the owner's page) or SOCIAL_KEY (the automation).
const kv = require("./_kv.js");
const crypto = require("crypto");
const J = (res, code, o) => { res.setHeader("cache-control", "no-store"); return res.status(code).json(o); };
module.exports = async function social(req, res) {
  const q = req.query || {}, op = String(q.social || "");
  try {
    if (op === "img") { // public on purpose: Instagram/LinkedIn download the pictures from here; ids are random and unguessable
      const id = String(q.id || "").replace(/[^a-f0-9]/g, ""), n = +q.n || 0;
      const b = id && await kv.cmd(["GET", `sq:img:${id}:${n}`]);
      if (!b) return res.status(404).end();
      res.setHeader("content-type", "image/jpeg"); res.setHeader("cache-control", "public, max-age=86400");
      return res.status(200).send(Buffer.from(b, "base64"));
    }
    const key = String(q.key || "");
    const owner = process.env.STATS_KEY && key === process.env.STATS_KEY, bot = process.env.SOCIAL_KEY && key === process.env.SOCIAL_KEY;
    if (!owner && !bot) return J(res, 401, { error: "wrong key" });
    const body = typeof req.body === "string" ? (() => { try { return JSON.parse(req.body) } catch (e) { return {} } })() : (req.body || {});
    const get = async (id) => { const v = await kv.cmd(["GET", `sq:post:${id}`]); return v ? JSON.parse(v) : null; };
    const put = (p) => kv.cmd(["SET", `sq:post:${p.id}`, JSON.stringify(p), "EX", 60 * 86400]);
    if (op === "add" && owner) {
      const when = +body.when; if (!when || when < Date.now() - 60000) return J(res, 400, { error: "orario non valido" });
      const n = Math.min(10, Math.max(1, +body.n || 0)); const id = crypto.randomBytes(8).toString("hex");
      const p = { id, when, n, caption: String(body.caption || "").slice(0, 2200), ig: body.ig !== false, li: !!body.li, liAs: String(body.liAs || ""), title: String(body.title || "").slice(0, 80), status: "uploading", created: Date.now() };
      await put(p); return J(res, 200, { id });
    }
    if (op === "upload" && owner) {
      const id = String(q.id || "").replace(/[^a-f0-9]/g, ""), n = +q.n, p = id && await get(id); if (!p || !(n >= 1 && n <= p.n)) return J(res, 400, { error: "bad id" });
      const b = String(body.data || "").replace(/^data:image\/\w+;base64,/, ""); if (b.length < 1000 || b.length > 3000000) return J(res, 400, { error: "image size" });
      await kv.cmd(["SET", `sq:img:${id}:${n}`, b, "EX", 60 * 86400]); return J(res, 200, { ok: 1 });
    }
    if (op === "commit" && owner) {
      const id = String(q.id || ""), p = await get(id); if (!p) return J(res, 404, { error: "not found" });
      for (let i = 1; i <= p.n; i++) if (!(await kv.cmd(["EXISTS", `sq:img:${id}:${i}`]))) return J(res, 400, { error: "manca la slide " + i });
      p.status = "scheduled"; await put(p); await kv.cmd(["ZADD", "sq:idx", p.when, id]); await kv.cmd(["ZADD", "sq:pend", p.when, id]); return J(res, 200, { ok: 1 });
    }
    if (op === "list" && owner) {
      const ids = await kv.cmd(["ZREVRANGE", "sq:idx", 0, 39]) || []; const out = [];
      for (const id of ids) { const p = await get(id); if (p) out.push(p); }
      return J(res, 200, { posts: out.map((p) => ({ id: p.id, when: p.when, title: p.title, n: p.n, status: p.status, ig: p.ig, li: p.li, error: p.error || "", permalink: p.permalink || "" })) });
    }
    if (op === "del" && owner) {
      const id = String(q.id || ""), p = await get(id); if (!p) return J(res, 404, { error: "not found" }); if (p.status === "sending") return J(res, 409, { error: "sta uscendo" });
      await kv.cmd(["ZREM", "sq:idx", id]); await kv.cmd(["ZREM", "sq:pend", id]); await kv.cmd(["DEL", `sq:post:${id}`]); for (let i = 1; i <= p.n; i++) await kv.cmd(["DEL", `sq:img:${id}:${i}`]); return J(res, 200, { ok: 1 });
    }
    if (op === "retry" && owner) { // put a failed (or stuck "sending") post back in the queue
      const id = String(q.id || ""), p = await get(id); if (!p) return J(res, 404, { error: "not found" });
      if (p.status !== "failed" && p.status !== "sending") return J(res, 409, { error: "non serve" });
      p.status = "scheduled"; p.error = ""; await put(p); await kv.cmd(["ZADD", "sq:pend", p.when, id]); return J(res, 200, { ok: 1 });
    }
    if (op === "due") { // the automation: the earliest post whose time has come; it is marked "sending" at once so it can never go out twice
      const ids = await kv.cmd(["ZRANGEBYSCORE", "sq:pend", "-inf", Date.now(), "LIMIT", 0, 30]) || []; const net = q.net === "ig" || q.net === "li" ? q.net : ""; // each network has its own automation
      for (const id of ids) { const p = await get(id); if (!p || p.status !== "scheduled") { await kv.cmd(["ZREM", "sq:pend", id]); continue; } if (net && !p[net]) continue;
        p.status = "sending"; await put(p); await kv.cmd(["ZREM", "sq:pend", id]);
        const base = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
        const o = { found: true, id, caption: p.caption, ig: p.ig, li: p.li, liAs: p.liAs, n: p.n }; for (let i = 1; i <= 10; i++) o["img" + i] = i <= p.n ? `${base}/api/stats?social=img&id=${id}&n=${i}` : "";
        return J(res, 200, o); }
      return J(res, 200, { found: false });
    }
    if (op === "done") {
      const p = await get(String(q.id || "")); if (!p) return J(res, 404, { error: "not found" });
      p.status = String(q.status) === "ok" ? "published" : "failed"; p.error = String(q.error || "").slice(0, 300); p.permalink = String(q.link || "").slice(0, 300); await put(p); return J(res, 200, { ok: 1 });
    }
    return J(res, 400, { error: "unknown op" });
  } catch (e) { return J(res, 500, { error: String(e.message || e).slice(0, 120) }); }
};
