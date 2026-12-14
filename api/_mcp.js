// Shared MCP client for the public lastminute.com server (Streamable HTTP).
// One session per warm serverless instance, re-opened automatically when it expires.

const ENDPOINT = process.env.LM_MCP_URL || "https://mcp.lastminute.com/mcp";
const PROTOCOL = "2025-03-26";
let shared = null; // { sid, at }

async function rpc(body, sid) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": PROTOCOL,
  };
  if (sid) headers["mcp-session-id"] = sid;
  const r = await fetch(ENDPOINT, { method: "POST", headers, body: JSON.stringify(body) });
  const newSid = r.headers.get("mcp-session-id") || sid;
  const text = await r.text();
  if (!r.ok) {
    const err = new Error(`MCP HTTP ${r.status}: ${text.slice(0, 200)}`);
    err.status = r.status;
    throw err;
  }
  if (!text) return { msg: null, sid: newSid };
  let msg = null;
  if ((r.headers.get("content-type") || "").includes("text/event-stream")) {
    for (const block of text.split(/\n\n/)) {
      const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      if (!data) continue;
      try { const m = JSON.parse(data); if (m.id === body.id || m.result || m.error) msg = m; } catch (e) {}
    }
  } else {
    try { msg = JSON.parse(text); } catch (e) {}
  }
  return { msg, sid: newSid };
}

async function openSession() {
  const { msg, sid } = await rpc({
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "fridayaway", version: "2.0" } },
  });
  if (msg && msg.error) throw new Error("initialize failed: " + JSON.stringify(msg.error).slice(0, 200));
  try { await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }, sid); } catch (e) {}
  return sid;
}

let opening = null;
async function sharedSid(force) {
  if (!force && shared && Date.now() - shared.at < 20 * 60 * 1000) return shared.sid;
  if (!opening) opening = openSession().then((sid) => { shared = { sid, at: Date.now() }; return sid; }).finally(() => { opening = null; });
  return opening;
}

function toPayload(result) {
  if (!result) return null;
  const txt = (result.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  if (txt) { try { return JSON.parse(txt); } catch (e) {} }
  if (result.structuredContent) return result.structuredContent.result ?? result.structuredContent;
  return txt ? { text: txt } : null;
}

// lastminute.com renamed generate_booking_link -> create_cart. Callers keep the old name; we try the new one first,
// fall back to the old one, and normalise the answer to { booking_url, booking_summary, ... }.
const URL_KEYS = ["booking_url", "checkout_url", "checkout_link", "payment_url", "cart_url", "checkout_url", "deeplink", "deep_link", "url", "link", "redirect_url", "booking_link"];
function normCart(p) {
  if (!p || typeof p !== "object") return p;
  if (!p.booking_url) {
    const hit = (o) => { for (const k of URL_KEYS) if (typeof o[k] === "string" && /^https?:\/\//.test(o[k])) return o[k]; return ""; };
    let u = hit(p);
    if (!u) for (const v of Object.values(p)) if (v && typeof v === "object" && !Array.isArray(v)) { u = hit(v); if (u) break; }
    if (u) p.booking_url = u;
  }
  if (!p.booking_summary) p.booking_summary = p.summary || p.cart_summary || p.cart || {};
  return p;
}
const isUnknown = (r) => r && r.error && /unknown tool|tool.{0,60}not found|no such tool|unrecognized tool|invalid tool/i.test(r.error.message || "");
async function callTool(tool, args, sid) {
  if (args && typeof args.pricing_id === "string" && args.pricing_id.includes("~")) {
    const [pid, rate] = args.pricing_id.split("~");
    args = Object.assign({}, args, { pricing_id: pid });
    if (tool === "get_alternative_flights" && !args.rate_id) args.rate_id = rate;
  }
  if (tool === "generate_booking_link") {
    let r = await callTool1("create_cart", args, sid);
    if (isUnknown(r)) { r = await callTool1("generate_booking_link", args, sid); if (r && r.payload) r.payload = normCart(r.payload); return r; }
    // new flow: the cart has no link yet, the checkout link comes from create_checkout_link (no baggage added: same as before)
    const P = r && r.payload;
    if (P && P.cart_id && !r.error) {
      const sd = r.sid || sid;
      let k = await callTool1("create_checkout_link", { cart_id: P.cart_id }, sd);
      if (k && k.error && /user|uuid|required|missing/i.test(k.error.message || "") && P.user_uuid) k = await callTool1("create_checkout_link", { cart_id: P.cart_id, user_uuid: P.user_uuid }, sd);
      if (k && k.error) return { sid: k.sid || sd, error: k.error };
      const K = normCart(Object.assign({}, k.payload || {}));
      r.payload = Object.assign({}, P, K, { booking_summary: (K.booking_summary && Object.keys(K.booking_summary).length ? K.booking_summary : P.booking_summary) || {}, booking_url: K.booking_url, _checkout: true });
      r.sid = k.sid || sd;
      return r;
    }
    if (r && r.payload) r.payload = normCart(r.payload);
    return r;
  }
  if (tool === "search_flight_and_hotel_package") {
    if (!pkgGone) {
      const r = await callTool1(tool, args, sid);
      if (!isUnknown(r)) return r;
      pkgGone = true;
    }
    return searchNew(args, sid);
  }
  if (tool === "select_hotel_options" && isTok(args && args.hotel_internal_id)) return selectNew(args, sid);
  return callTool1(tool, args, sid);
}

// ---- lastminute.com replaced search_flight_and_hotel_package with search_packages (quote based). Callers keep the old calls;
// we use the old tool while it exists and otherwise translate to the new one, normalising the answer to the old shape.
let pkgGone = false;
const FAC = { free_wifi: "Free WiFi", pool: "Pool", spa: "Spa", seafront: "Seafront", general_fitness: "Fitness", parking: "Parking", food_restaurant: "Restaurant", pets_allowed: "Pets allowed", spa_sauna: "Sauna", children: "Family", disable_guest: "Accessible", food_bar: "Bar", spa_rooftop_pool: "Rooftop pool" };
const b64 = (o) => "Q" + Buffer.from(JSON.stringify(o)).toString("base64url");
const unb64 = (t) => { try { return JSON.parse(Buffer.from(String(t).slice(1), "base64url").toString()); } catch (e) { return null; } };
const isTok = (v) => typeof v === "string" && /^Q[A-Za-z0-9_-]{20,}$/.test(v);
const roomsOf = (a) => [{ adults: Math.max(1, Math.min(4, Number(a) || 2)) }];
async function searchNew(args, sid) {
  const o = args.origin, d = args.destination, ad = args.adults;
  const r = await callTool1("search_packages", { origin: o, destination: d, datefrom: args.date_from, dateto: args.date_to, rooms: roomsOf(ad), lang: args.lang || "it", sort: args.sort || "recommended", limit: Math.min(20, Number(args.max_results) || 6) }, sid);
  if (r.error) return r;
  const P = r.payload || {};
  let pk = (P.packages || []).filter((x) => x && x.hotel && x.price && x.quote);
  const near = pk.filter((x) => x.hotel.centre_km == null || x.hotel.centre_km <= 15);
  if (near.length) pk = near; // an airport code also covers nearby resorts: keep city stays
  const products_summary = pk.slice(0, Number(args.max_results) || 6).map((x) => {
    const h = x.hotel, fac = (h.facilities || []).map((k) => FAC[k]).filter(Boolean);
    if (h.beach) fac.push("Beach");
    return { name: h.name, type: h.type || "", stars: h.stars || 0, rating: h.rating || 0, reviews: h.reviews || 0, distance_km: h.centre_km, facilities: fac, price_total: x.price.total, cancellable: !!x.free_cancellation, internal_id_hotel: b64({ q: x.quote, o, d, a: ad, f: args.date_from, t: args.date_to, n: String(h.name || "").slice(0, 90) }), flight_direct: !!(x.flight && x.flight.direct), carrier: "", image: "" };
  });
  return { sid: r.sid, payload: { search_id: P.search_id || "sp", products_summary, status: P.status } };
}
async function selectNew(args, sid) {
  const tk = unb64(args.hotel_internal_id);
  if (!tk) return { sid, error: { code: "tool_error", message: "hotel reference expired" } };
  let r = await callTool1("select_hotel_options", { quote: tk.q }, sid);
  if (r.error || !(r.payload && r.payload.success)) { // quote expired (60 min): price the same hotel again
    const s = await callTool1("search_packages", { origin: tk.o, destination: tk.d, datefrom: tk.f, dateto: tk.t, rooms: roomsOf(tk.a), lang: "it", accomodation_name: tk.n, limit: 1 }, r.sid || sid);
    const q = !s.error && s.payload && s.payload.packages && s.payload.packages[0] && s.payload.packages[0].quote;
    if (!q) return r.error ? r : { sid: r.sid, error: { code: "tool_error", message: "hotel not available" } };
    r = await callTool1("select_hotel_options", { quote: q }, s.sid || sid);
  }
  const P = r.payload;
  if (P && P.pricing_id && !String(P.pricing_id).includes("~")) { const r0 = (P.room_options || [])[0]; if (r0 && r0.rate_id) P.pricing_id = P.pricing_id + "~" + r0.rate_id; } // keeps a rate for get_alternative_flights
  return r;
}

// callTool(tool, args, sid?) -> { sid, payload } | { sid, error }
async function callTool1(tool, args, sid) {
  const useShared = !sid;
  if (!sid) sid = await sharedSid();
  const body = () => ({ jsonrpc: "2.0", id: Math.floor(Math.random() * 1e9), method: "tools/call", params: { name: tool, arguments: args || {} } });
  let out;
  try {
    out = await rpc(body(), sid);
  } catch (e) {
    if (e.status === 404 || e.status === 400 || e.status === 401) {
      sid = useShared ? await sharedSid(true) : await openSession();
      out = await rpc(body(), sid);
    } else throw e;
  }
  const m = out.msg || {};
  if (m.error) return { sid: out.sid, error: { code: "tool_error", message: m.error.message || "Tool error" } };
  if (m.result && m.result.isError) return { sid: out.sid, error: { code: "tool_error", message: (toPayload(m.result) || {}).text || "Tool error" } };
  return { sid: out.sid, payload: toPayload(m.result) };
}

// Run fn over items with a concurrency limit
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: String(e.message || e).slice(0, 200) }; } }
  }));
  return out;
}

module.exports = { callTool, openSession, pool, ENDPOINT, rpc };
