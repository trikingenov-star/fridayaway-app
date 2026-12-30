// GET /api/snapshot?o=MIL&f=..&t=..&a=1   prices pre-calculated overnight (see prewarm.js), or 404
// GET /api/snapshot?kind=promos            active lastminute.com IT offers from Awin (needs AWIN_TOKEN); ?health=1 for a status check
// GET /api/snapshot?kind=deals&o=MIL&a=1   usual (median) cheapest price per city from the nightly history, for "below usual" badges
// GET /api/snapshot?kind=wx                real weather forecast per destination, about 9 days (see _wx.js)
// GET /api/snapshot?kind=exp&c=LIS&n=Lisbon     top Viator experiences (needs VIATOR_API_KEY)
// (one file on purpose: the Vercel Hobby plan allows at most 12 serverless functions)
const { cmd } = require("./_kv");
const snapHandler = async (req, res) => {
  const q = req.query || {};
  const o = String(q.o || "").toUpperCase(), f = String(q.f || ""), t = String(q.t || ""), a = String(q.a || "");
  if (!/^[A-Z]{3}$/.test(o) || !/^\d{4}-\d{2}-\d{2}$/.test(f) || !/^\d{4}-\d{2}-\d{2}$/.test(t) || !/^[1-4]$/.test(a)) return res.status(400).json({ error: "bad request" });
  try {
    const raw = await cmd(["GET", `snap:${o}-${f}-${t}-${a}`]);
    if (!raw) { res.setHeader("cache-control", "s-maxage=300"); return res.status(404).json({ error: "none" }); }
    const j = JSON.parse(raw);
    if (!j || Date.now() - j.at > 30 * 3600e3) { res.setHeader("cache-control", "s-maxage=300"); return res.status(404).json({ error: "old" }); }
    res.setHeader("cache-control", "public, s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json({ results: j.results, at: j.at });
  } catch (e) { return res.status(500).json({ error: "snapshot failed" }); }
};
const PUB = "3161068", MID = 12374;
const clip = (s, n) => String(s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const promosHandler = async (req, res) => {
  const q = req.query || {};
  const token = process.env.AWIN_TOKEN;
  res.setHeader("cache-control", "s-maxage=3600, stale-while-revalidate=21600");
  if (!token) { res.setHeader("cache-control", "s-maxage=300"); return res.status(200).json({ promos: [], off: true }); }
  try {
    const r = await fetch(`https://api.awin.com/publisher/${PUB}/promotions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ filters: { advertiserIds: [MID], membership: "joined", status: "active", type: "all", regionCodes: ["IT"] }, pagination: { page: 1, pageSize: 50 } }),
    });
    if (!r.ok) throw new Error("Awin HTTP " + r.status);
    const j = await r.json();
    if (q.all) return res.status(200).json({ total: (j.data || []).length, all: (j.data || []).slice(0, 30).map((p) => ({ title: clip(p.title, 90), desc: clip(p.description, 120), code: clip(p.voucher && p.voucher.code, 30), end: p.endDate || "" })) });
    const now = Date.now(), seen = new Set(), promos = [];
    for (const p of j.data || []) {
      const end = p.endDate ? Date.parse(p.endDate) : 0;
      if (end && end < now) continue;
      const code = clip(p.voucher && p.voucher.code, 40);
      const title = clip(p.title, 90); if (!title) continue;
      const num = (x) => (x ? +x.replace(/[.,]/g, "") : 0), txt = `${p.title} ${p.description} ${p.terms}`;
      const min = num((txt.match(/(?:a partire da|da|from|over)\s*(?:€|eur)?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)/i) || [])[1]), off = num((txt.match(/(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:€|eur)\s*(?:di sconto|off|discount)/i) || [])[1]);
      const key = (code || title).toLowerCase(); if (seen.has(key)) continue; seen.add(key);
      promos.push({ id: String(p.promotionId || key).slice(0, 24), title, desc: clip(p.description, 160), terms: clip(p.terms, 200), code, min, off, end: end ? new Date(end).toISOString().slice(0, 10) : "" });
    }
    promos.sort((a, b) => (b.code ? 1 : 0) - (a.code ? 1 : 0));
    if (q.health) return res.status(200).json({ ok: true, count: promos.length, withCode: promos.filter((p) => p.code).length });
    return res.status(200).json({ promos: promos.slice(0, 5) });
  } catch (e) {
    res.setHeader("cache-control", "s-maxage=60");
    return res.status(200).json({ promos: [], error: String(e.message || e).slice(0, 80) });
  }
};

const dealsHandler = async (req, res) => {
  const q = req.query || {}, o = String(q.o || "MIL").toUpperCase(), a = String(q.a || "1");
  if (!/^[A-Z]{3}$/.test(o) || !/^[1-4]$/.test(a)) return res.status(400).json({ error: "bad request" });
  try {
    const hist = JSON.parse((await cmd(["GET", `ph:${o}-${a}`])) || "{}") || {};
    const out = {};
    for (const [c, h] of Object.entries(hist)) {
      const v = h.map((x) => x[1]).filter((x) => x > 0).sort((x, y) => x - y); if (!v.length) continue;
      out[c] = { usual: v[Math.floor(v.length / 2)], n: v.length };
    }
    res.setHeader("cache-control", "public, s-maxage=3600, stale-while-revalidate=21600");
    return res.status(200).json({ deals: out });
  } catch (e) { res.setHeader("cache-control", "s-maxage=60"); return res.status(200).json({ deals: {} }); }
};

/* GET /api/snapshot?kind=exp&c=LIS&n=Lisbon&l=it   top Viator experiences for a destination (needs VIATOR_API_KEY).
   Works with a sandbox or a production key: production is tried first, sandbox on 401/403 (or force with VIATOR_ENV). ?health=1 adds debug info. */
const VX_BASE = { prod: "https://api.viator.com/partner", sandbox: "https://api.sandbox.viator.com/partner" };
let vxEnv = null, vxDest = null;
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
async function vxCall(env, path, lang, body) {
  const r = await fetch(VX_BASE[env] + path, { method: body ? "POST" : "GET", headers: { "exp-api-key": process.env.VIATOR_API_KEY, accept: "application/json;version=2.0", "accept-language": lang === "it" ? "it-IT" : "en-US", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  return { s: r.status, j };
}
async function vx(path, lang, body, dbg) {
  const forced = String(process.env.VIATOR_ENV || "").toLowerCase();
  const order = forced.startsWith("prod") ? ["prod"] : forced.startsWith("sand") ? ["sandbox"] : vxEnv ? [vxEnv] : ["prod", "sandbox"];
  let last;
  for (const env of order) {
    last = await vxCall(env, path, lang, body); dbg.push(env + " " + path + " " + last.s);
    if (last.s >= 200 && last.s < 300) { vxEnv = env; return { env, j: last.j }; }
    if (last.s !== 401 && last.s !== 403) break;
  }
  const e = new Error("viator " + (last ? last.s : "?")); e.body = last && last.j; throw e;
}
async function vxDestId(c, n, dbg) {
  const k = `vd:${c}`;
  const hit = await cmd(["GET", k]).catch(() => null); if (hit) return hit;
  if (!vxDest) {
    let list = [];
    try { const { j } = await vx("/destinations", "en", null, dbg); list = (j && j.destinations) || []; } catch (e) { dbg.push("v2 destinations failed"); }
    if (!list.length) { const { j } = await vx("/v1/taxonomy/destinations", "en", null, dbg); list = ((j && j.data) || []).map((d) => ({ destinationId: d.destinationId, name: d.destinationName, type: d.destinationType, iataCodes: d.iataCode ? [d.iataCode] : [] })); }
    vxDest = list;
  }
  const rank = { CITY: 0, REGION: 1, COUNTRY: 3 }, pick = (arr) => arr.sort((a, b) => (rank[a.type] ?? 2) - (rank[b.type] ?? 2))[0];
  let d = pick(vxDest.filter((x) => (x.iataCodes || x.iataCode && [x.iataCode] || []).includes(c)));
  const names = [n.split(/\s*[(&]/)[0], (n.match(/\(([^)]+)\)/) || [])[1]].filter(Boolean).map(norm);
  for (const nm of names) { if (d) break; d = pick(vxDest.filter((x) => norm(x.name) === nm)); }
  const id = d ? String(d.destinationId) : "";
  if (id) await cmd(["SET", k, id, "EX", 30 * 86400]).catch(() => {});
  return id;
}

/* affiliate tracking: Tiqets credits a sale only when the link carries ?partner=<our partner id> (TIQETS_PARTNER);
   added when the API's product_url does not already have it, with a campaign per city */
function tqAff(u, c) {
  try { const x = new URL(u); const pid = String(process.env.TIQETS_PARTNER || "").replace(/[^a-z0-9_-]/gi, "");
    if (pid && !x.searchParams.get("partner")) x.searchParams.set("partner", pid);
    if (!x.searchParams.get("campaign")) x.searchParams.set("campaign", "fa_tq_" + c);
    return x.toString(); } catch (e) { return u; }
}
/* Tiqets (Distributor/Partner API v2). Needs TIQETS_API_TOKEN (Authorization: Token <key>).
   Merged into the same carousel as Viator; any failure just returns [] so Viator keeps working. */
const TQ_BASE = "https://api.tiqets.com/v2";
function tqImg(im) {
  if (!im) return "";
  if (typeof im === "string") return /^https:\/\//.test(im) ? im : "";
  const urls = [];
  (function walk(v, k) {
    if (!v) return;
    if (typeof v === "string") { if (/^https:\/\//.test(v) && /\.(jpe?g|png|webp)(\?|$)|images?\.|cdn|tiqets/i.test(v)) urls.push([k, v]); return; }
    if (Array.isArray(v)) return v.forEach((x) => walk(x, k));
    if (typeof v === "object") Object.keys(v).forEach((kk) => walk(v[kk], kk));
  })(im, "");
  const pref = urls.find(([k]) => /medium|large|default|url/i.test(k)) || urls[0];
  return pref ? pref[1] : "";
}
async function tqOg(id, url, dbg) {
  const k = "tqog:" + id;
  try { const hit = await cmd(["GET", k]); if (hit) return hit === "-" ? "" : hit; } catch (e) {}
  let img = "";
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; FridayawayBot/1.0; +https://fridayaway.vercel.app)", accept: "text/html" }, signal: AbortSignal.timeout(4500), redirect: "follow" });
    if (!r.ok) dbg.push("tiqets og " + r.status);
    else {
      const t = (await r.text()).slice(0, 250000);
      const m = t.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i) || t.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
      if (m && /^https:\/\//.test(m[1])) img = m[1].replace(/&amp;/g, "&");
      else dbg.push("tiqets og none");
    }
  } catch (e) { dbg.push("tiqets og err " + String(e.message).slice(0, 60)); }
  try { await cmd(["SET", k, img || "-", "EX", img ? 30 * 86400 : 3600]); } catch (e) {}
  return img;
}
/* coordinates in any of the shapes the partner APIs use: {lat,lng} {latitude,longitude} [lat,lon] */
function ll(o) {
  if (!o || typeof o !== "object") return null;
  const a = Array.isArray(o) ? o : null, la = a ? +a[0] : +(o.lat != null ? o.lat : o.latitude), lo = a ? +a[1] : +(o.lng != null ? o.lng : o.lon != null ? o.lon : o.longitude);
  return isFinite(la) && isFinite(lo) && (la || lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [+la.toFixed(5), +lo.toFixed(5)] : null;
}
const tqLL = (p, d) => ll(p.geolocation) || ll(d.geolocation) || ll(p.location) || ll(d.location) || ll(p.coordinates) || ll(d.coordinates) || ll(p.venue && p.venue.geolocation) || ll(d.venue && d.venue.geolocation) || ll(p) || ll(d);
async function tqItems(c, n, l, dbg) {
  const key = (process.env.TIQETS_API_TOKEN||process.env.TIQETS_KEY);
  if (!key) { dbg.push("tiqets: no key"); return []; }
  const city = n.split(/\s*[(&]/)[0];
  try {
    const qs = new URLSearchParams({ city_name: city, lang: l, currency: "EUR", page_size: "12", page: "1" });
    const r = await fetch(TQ_BASE + "/products?" + qs, { headers: { Authorization: "Token " + key, accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) { dbg.push("tiqets " + r.status); return []; }
    const j = await r.json();
    const list = ((j && j.products) || []).filter((p) => p && p.id && p.title && /^https:\/\/([a-z0-9-]+\.)*tiqets\.com\//.test(String(p.product_url || ""))).slice(0, 8);
    const H = { Authorization: "Token " + key, accept: "application/json" };
    const det = await Promise.all(list.map((p) => tqImg(p.images) ? null : fetch(TQ_BASE + "/products/" + p.id + "?" + new URLSearchParams({ lang: l, currency: "EUR" }), { headers: H, signal: AbortSignal.timeout(5000) }).then((x) => x.ok ? x.json() : null).catch(() => null)));
    if (det[0]) dbg.push("tiqets detail " + JSON.stringify(det[0]).slice(0, 900));
    dbg.push("tiqets list keys=" + Object.keys(list[0] || {}).join(","));
    const num = (v) => +(v && typeof v === "object" ? (v.amount != null ? v.amount : v.value) : v) || 0;
    const ogs = await Promise.all(list.map((p, i) => (tqImg(p.images) || tqImg(((det[i] && (det[i].product || det[i])) || {}).images)) ? "" : tqOg(p.id, p.product_url, dbg)));
    return list.map((p, i) => {
      const d = (det[i] && (det[i].product || det[i])) || {};
      const rt = p.ratings || d.ratings || {};
      const img = tqImg(p.images) || tqImg(d.images) || ogs[i] || tqImg(d.image) || tqImg(d.image_url) || tqImg(p.image_url);
      const pr = num(p.price) || num(p.from_price) || num(d.price) || num(d.from_price) || num(p.prices) || 0;
      const g = tqLL(p, d);
      return { id: "tq" + String(p.id), t: clip(p.title, 90), img, p: Math.round(pr), r: +rt.average || 0, n: +rt.total || 0, u: tqAff(String(p.product_url), c), s: "tq", ...(g ? { la: g[0], lo: g[1] } : {}) };
    }).slice(0, 8);
  } catch (e) { dbg.push("tiqets err " + String(e.message).slice(0, 80)); return []; }
}
/* Viator's search results carry no coordinates: ask the product details (one bulk call) for the meeting point, then the locations (one bulk call) for its coordinates */
async function vxCoords(items, l, dbg) {
  try {
    const codes = items.map((x) => x.id).filter(Boolean).slice(0, 60); if (!codes.length) return;
    /* /products/bulk is 403 on this account: ask each product on its own (GET /products/{code}), in parallel */
    const got = await Promise.all(codes.slice(0, 16).map((c) => vx("/products/" + encodeURIComponent(c), l, null, dbg).then((r) => r.j).catch(() => null)));
    const list = got.filter(Boolean);
    const refOf = (p) => {
      const st = p && p.logistics && p.logistics.start; const a = (Array.isArray(st) ? st : []).map((x) => x && x.location && (x.location.ref || x.location.reference)).filter(Boolean)[0]; if (a) return a;
      const it = p && p.itinerary && (p.itinerary.itineraryItems || []); const b = (it || []).map((x) => x && x.pointOfInterestLocation && x.pointOfInterestLocation.location && (x.pointOfInterestLocation.location.ref || x.pointOfInterestLocation.location.reference)).filter(Boolean)[0];
      return b || "";
    };
    const refs = {}; list.forEach((p) => { const r = refOf(p); if (r && p.productCode) refs[p.productCode] = r; });
    dbg.push("vx coords refs " + Object.keys(refs).length + "/" + list.length);
    const uniq = [...new Set(Object.values(refs))].slice(0, 200); if (!uniq.length) return;
    const lb = await vx("/locations/bulk", l, { locations: uniq }, dbg);
    const locs = (lb.j && (lb.j.locations || lb.j.data)) || (Array.isArray(lb.j) ? lb.j : []);
    const at = {}; locs.forEach((x) => { const g = ll(x.center) || ll(x.coordinates) || ll(x); const r = x.provider ? x.reference || x.ref : x.ref || x.reference; if (g && r) at[r] = g; });
    let n = 0; items.forEach((x) => { const g = at[refs[x.id]]; if (g) { x.la = g[0]; x.lo = g[1]; n++; } });
    dbg.push("vx coords +" + n);
  } catch (e) { dbg.push("vx coords err " + String(e.message).slice(0, 60)); }
}
/* GET /api/snapshot?kind=geo&q=<hotel name>&n=<city>&la=<city lat>&lo=<city lon>   where a hotel is (OpenStreetMap by name; lastminute gives no coordinates).
   Only a match within 35 km of the city centre is accepted; cached 90 days (a miss 7 days). */
const dKm = (a, b, c, d) => { const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r * Math.cos((a + c) / 2 * r); return Math.sqrt(x * x + y * y) * 6371; };
const geoHandler = async (req, res) => {
  const q = req.query || {}, name = String(q.q || "").slice(0, 120), city = String(q.n || "").slice(0, 60), la = +q.la, lo = +q.lo;
  if (!name || !city || !isFinite(la) || !isFinite(lo)) return res.status(400).json({ error: "bad request" });
  const k = "geo:" + norm(name + " " + city);
  res.setHeader("cache-control", "public, s-maxage=86400, stale-while-revalidate=604800");
  try { const hit = await cmd(["GET", k]); if (hit) return res.status(200).json(JSON.parse(hit)); } catch (e) {}
  const near = (g) => g && isFinite(g[0]) && isFinite(g[1]) && dKm(la, lo, g[0], g[1]) < 35;
  let out = {}; const H = { "user-agent": "Fridayaway/1.0 (https://fridayaway.vercel.app)", accept: "application/json" };
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=4&q=" + encodeURIComponent(name + ", " + city), { headers: H, signal: AbortSignal.timeout(5000) });
    const j = r.ok ? await r.json() : []; const m = (j || []).map((x) => [+x.lat, +x.lon]).find(near); if (m) out = { la: +m[0].toFixed(5), lo: +m[1].toFixed(5) };
  } catch (e) {}
  if (!out.la) {
    try {
      const r = await fetch("https://photon.komoot.io/api/?limit=4&lat=" + la + "&lon=" + lo + "&q=" + encodeURIComponent(name + " " + city), { headers: H, signal: AbortSignal.timeout(5000) });
      const j = r.ok ? await r.json() : {}; const m = ((j && j.features) || []).map((f) => f.geometry && f.geometry.coordinates ? [+f.geometry.coordinates[1], +f.geometry.coordinates[0]] : null).find(near); if (m) out = { la: +m[0].toFixed(5), lo: +m[1].toFixed(5) };
    } catch (e) {}
  }
  try { await cmd(["SET", k, JSON.stringify(out), "EX", out.la ? 90 * 86400 : 7 * 86400]); } catch (e) {}
  return res.status(200).json(out);
};
const expHandler = async (req, res) => {
  const q = req.query || {}, c = String(q.c || "").toUpperCase(), n = String(q.n || "").slice(0, 60), l = q.l === "it" ? "it" : "en", dbg = [];
  if (!/^[A-Z]{3}$/.test(c) || !n) return res.status(400).json({ error: "bad request" });
  if (!process.env.VIATOR_API_KEY && !(process.env.TIQETS_API_TOKEN||process.env.TIQETS_KEY)) return res.status(200).json({ items: [], off: true });
  const ck = `vx10:${c}:${l}`;
  try {
    if (!q.health) { const hit = await cmd(["GET", ck]).catch(() => null); if (hit) { res.setHeader("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400"); return res.status(200).json(JSON.parse(hit)); } }
    const tqP = tqItems(c, n, l, dbg);
    const hasVx = !!process.env.VIATOR_API_KEY;
    const dest = hasVx ? await vxDestId(c, n, dbg).catch(() => "") : "";
    if (!dest && !hasVx) { const t = await tqP; res.setHeader("cache-control", t.length ? "public, s-maxage=3600" : "s-maxage=300"); return res.status(200).json({ items: t, ...(q.health ? { dbg } : {}) }); }
    if (!dest) { const t = await tqP; res.setHeader("cache-control", "s-maxage=3600"); return res.status(200).json({ items: t, err: t.length ? undefined : "no destination", ...(q.health ? { dbg } : {}) }); }
    const { env, j } = await vx("/products/search", l, { filtering: { destination: dest }, sorting: { sort: "DEFAULT" }, pagination: { start: 1, count: 10 }, currency: "EUR" }, dbg);
    const mapVx = (p) => {
      const im = (p.images || []).find((x) => x.isCover) || (p.images || [])[0] || {};
      const v = (im.variants || []).filter((x) => x.width >= 300).sort((a, b) => a.width - b.width)[0] || (im.variants || []).slice(-1)[0] || {};
      const big = (im.variants || []).slice().sort((a, b) => b.width - a.width)[0] || {};
      const rv = p.reviews || {}, pr = p.pricing && p.pricing.summary || {};
      let u = String(p.productUrl || ""); if (u) u += (u.includes("?") ? "&" : "?") + "campaign=fa_vx_" + c;
      return { _d: (p.destinations || []).map((d) => String(d && (d.ref || d.destinationId || d.id) || d)), id: String(p.productCode || ""), t: clip(p.title, 90), img: v.url || "", big: big.url || "", p: Math.round(pr.fromPrice || 0), r: +rv.combinedAverageRating || 0, n: rv.totalReviews || 0, u };
    };
    const okVx = (x) => x.u && x.img && /^https:\/\//.test(x.u);
    const items = ((j && j.products) || []).map(mapVx).filter(okVx).slice(0, 8);
    /* themed extras: the default top 10 rarely has these, so ask Viator by keyword in the same destination, in parallel */
    const THEMES = [
      ["surf", /surf|nazar|kite|wave|paddle/i], ["skydiving", /skydiv|sky ?div|parachut|paraglid|paramotor/i], ["quad atv buggy", /quad|\batv\b|buggy/i],
      ["jet ski", /jet ?ski/i], ["kayak paddle board", /kayak|paddle|canoe|\bsup\b/i], ["dolphin whale boat", /dolphin|whale|boat|catamaran|sail/i],
      ["hot air balloon", /balloon/i], ["wine tasting", /wine|vino|winery/i], ["cooking class", /cooking|class|food|tapas/i],
      ["zipline canyoning climbing", /zip|canyon|climb|via ferrata|bungee/i], ["horse riding", /horse|cavallo|ride/i], ["spa hot springs", /spa|thermal|hot spring|bath/i],
      ["hiking trekking nature", /hik|trek|nature|trail|national park|waterfall|volcano|mountain|cave|safari/i], ["guided walking tour", /guided|walking tour|city tour|food tour|sightseeing/i],
      ["football stadium tour", /stadium|football|soccer|match|derby/i], ["white water rafting", /raft|canyoning/i], ["concert live music show", /concert|live music|opera|flamenco|fado|musical|festival|show/i]
    ];
    const have = new Set(items.map((x) => x.id));
    const extra = await Promise.all(THEMES.map(([term, rx]) => vx("/search/freetext", l, { searchTerm: term, productFiltering: { destination: dest }, productSorting: { sort: "DEFAULT" }, searchTypes: [{ searchType: "PRODUCTS", pagination: { start: 1, count: 6 } }], currency: "EUR" }, [])
      .then((f) => { const r = ((f.j && f.j.products && f.j.products.results) || []).map(mapVx).filter(okVx); if (!dbg.some((d) => d.startsWith("sample"))) dbg.push("sample dests " + JSON.stringify((r[0] || {})._d) + " want " + dest); return r.filter((x) => rx.test(x.t) && x._d.includes(String(dest))).slice(0, 3); }).catch((e) => { dbg.push(term + " err " + String(e.message).slice(0, 40)); return []; })));
    let added = 0; extra.forEach((arr) => arr.forEach((x) => { if (!have.has(x.id)) { have.add(x.id); items.push(x); added++; } }));
    dbg.push("themes +" + added);
    await vxCoords(items, l, dbg);
    const tq = await tqP;
    const merged = []; for (let i = 0; i < 46 && merged.length < 52; i++) { if (items[i]) merged.push(items[i]); if (tq[i]) merged.push(tq[i]); }
    merged.forEach((x) => { delete x._d; });
    const out = { items: merged, env, dest, tq: tq.length };
    items.length = 0; merged.forEach((x) => items.push(x));
    if (items.length) await cmd(["SET", ck, JSON.stringify(out), "EX", 3 * 86400]).catch(() => {});
    res.setHeader("cache-control", items.length ? "public, s-maxage=3600, stale-while-revalidate=86400" : "s-maxage=300");
    const aff = (out.items || []).reduce((a, x) => { const u = String(x.u || ""); if (x.s === "tq") { a.tq++; if (/[?&]partner=/.test(u)) a.tqOk++; } else { a.vx++; if (/[?&]pid=/.test(u) && /[?&]mcid=/.test(u)) a.vxOk++; } return a; }, { vx: 0, vxOk: 0, tq: 0, tqOk: 0 });
    return res.status(200).json(q.health ? { ...out, dbg, raw: (j && j.totalCount), aff } : out);
  } catch (e) {
    res.setHeader("cache-control", "s-maxage=120");
    return res.status(200).json({ items: [], err: String(e.message), ...(q.health ? { dbg, body: e.body && JSON.stringify(e.body).slice(0, 300) } : {}) });
  }
};

/* GET /api/snapshot?kind=img&u=<url>   same-origin copy of a photo (Unsplash or hotel images only),
   so /post.html can draw it on a canvas and export PNG slides. */
const IMG_HOSTS = new Set(["images.unsplash.com", "cdn.pixabay.com", "hotels.staticroot.com"]);
const imgOk = (h) => IMG_HOSTS.has(h) || /(^|\.)tacdn\.com$|(^|\.)tripadvisor\.com$|(^|\.)viator\.com$/.test(h);
const imgHandler = async (req, res) => {
  let u;
  try { u = new URL(String(req.query.u || "")); } catch (e) { return res.status(400).end("bad url"); }
  if (u.protocol !== "https:" || !imgOk(u.hostname)) return res.status(400).end("host not allowed");
  try {
    const r = await fetch(u.href, { headers: { "user-agent": "fridayaway/1.0" } });
    const ct = r.headers.get("content-type") || "";
    if (!r.ok || !ct.startsWith("image/")) return res.status(502).end("upstream " + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4000000) return res.status(413).end("too big");
    res.setHeader("content-type", ct);
    res.setHeader("cache-control", "public, s-maxage=2592000, max-age=86400");
    return res.status(200).send(buf);
  } catch (e) { return res.status(502).end("fetch failed"); }
};

module.exports = (req, res) => {
  const k = String((req.query && req.query.kind) || "");
  if (k === "img") return imgHandler(req, res);
  if (k === "promos") return promosHandler(req, res);
  if (k === "deals") return dealsHandler(req, res);
  if (k === "exp") return expHandler(req, res);
  if (k === "geo") return geoHandler(req, res);
  if (k === "wx") return require("./_wx.js")(req, res);
  return snapHandler(req, res);
};
