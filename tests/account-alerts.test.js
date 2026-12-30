// Run: node tests/account-alerts.test.js   (no network, no real database: both are faked in memory)
Object.assign(process.env, { KV_REST_API_URL: "http://db.fake", KV_REST_API_TOKEN: "x", GOOGLE_CLIENT_ID: "gid", LM_MCP_URL: "http://lm.fake" });
delete process.env.GMAIL_APP_PASSWORD; delete process.env.CRON_SECRET;
const assert = require("assert"), P = (f) => require("../api/" + f);
let db = {}, H = {}, SS = {}, G = "owner@x.it", lmPrice = 200, lmCalls = 0;
const run = ([c, k, ...r]) => { switch (c) {
  case "GET": return db[k] ?? null; case "SET": if (r.includes("NX") && k in db) return null; db[k] = r[0]; return "OK"; case "DEL": delete db[k]; return 1; case "INCR": return (db[k] = String(+(db[k] || 0) + 1));
  case "HSET": (H[k] ??= {})[r[0]] = r[1]; return 1; case "HGET": return (H[k] || {})[r[0]] ?? null; case "HDEL": if (H[k]) delete H[k][r[0]]; return 1; case "HKEYS": return Object.keys(H[k] || {}); case "HGETALL": return Object.entries(H[k] || {}).flat();
  case "SADD": (SS[k] ??= new Set()).add(r[0]); return 1; case "SREM": SS[k] && SS[k].delete(r[0]); return 1; case "SMEMBERS": return [...(SS[k] || [])]; default: return 1; } };
const J = (o) => ({ ok: true, status: 200, headers: { get: () => "" }, json: async () => o, text: async () => JSON.stringify(o) });
global.fetch = async (u, o) => { u = String(u);
  if (u.includes("tokeninfo")) return J({ iss: "accounts.google.com", aud: "gid", email: G, email_verified: "true", exp: Date.now() / 1000 + 999 });
  const b = o && o.body ? JSON.parse(o.body) : null;
  if (u.includes("lm.fake")) { if (b.method === "tools/call") lmCalls++; return J({ id: b.id, result: { content: [{ type: "text", text: JSON.stringify({ products_summary: [{ price_total: lmPrice + 80 }, { price_total: lmPrice }] }) }] } }); }
  if (u.includes("db.fake")) return J(u.endsWith("/pipeline") ? b.map((x) => ({ result: run(x) })) : { result: run(b) });
  throw new Error("unexpected call " + u); };
const call = (f, req) => new Promise((ok) => { const res = { setHeader() {}, status(c) { this.c = c; return this; }, json(j) { ok({ c: this.c, j }); }, send(j) { ok({ c: this.c, j }); }, end() { ok({ c: this.c }); } }; f({ method: "POST", headers: {}, query: {}, ...req }, res); });
const A = (body) => call(P("account.js"), { body }), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const cron = (q, headers) => call(P("prewarm.js"), { method: "GET", query: q, headers: { "user-agent": "vercel-cron/1.0", ...headers } });
const T = [], test = (n, f) => T.push([n, f]);

test("Google sign-in takes the profile back from whoever registered the email first", async () => {
  const bad = await A({ action: "register", email: G, password: "stranger1", saved: [{ code: "LIS", j: 0 }] }); assert.equal(bad.c, 200);
  const own = await A({ action: "google", credential: "t" }); assert.equal(own.c, 200); assert.equal(own.j.user.saved.length, 1);
  assert.deepEqual((({ c, j }) => [c, j.error])(await A({ action: "login", email: G, password: "stranger1" })), [401, "google"]);
  assert.equal((await A({ action: "me", token: bad.j.token })).c, 401); // the stranger's device is signed out
  assert.equal((await A({ action: "me", token: own.j.token })).c, 200);
  const again = await A({ action: "google", credential: "t" }); assert.equal((await A({ action: "me", token: own.j.token })).c, 200); assert.equal(again.c, 200); // a second Google sign-in signs nobody out
});
test("email + password keeps working, also for profiles and sessions made before this change", async () => {
  const r = await A({ action: "register", email: "a@x.it", password: "secret1" }); assert.equal((await A({ action: "login", email: "a@x.it", password: "secret1" })).c, 200); assert.equal((await A({ action: "me", token: r.j.token })).c, 200);
  const u = JSON.parse(db["acct:a@x.it"]); delete u.sv; db["acct:a@x.it"] = JSON.stringify(u); const old = "a".repeat(48); db["sess:" + old] = "a@x.it";
  assert.equal((await A({ action: "me", token: old })).c, 200); assert.equal((await A({ action: "login", email: "a@x.it", password: "secret1" })).c, 200);
});
test("deleting the account also deletes its price alerts, and only its own", async () => {
  const r = await A({ action: "register", email: "a@x.it", password: "secret1" });
  for (const email of ["a@x.it", "aa@x.it"]) assert.equal((await call(P("subscribe.js"), { body: { watch: true, email, code: "LIS", price: 300, f: day(9), t: day(11), a: 1, o: "ROM" } })).c, 200);
  assert.equal((await A({ action: "delete", token: r.j.token })).c, 204); assert.deepEqual(Object.keys(H.watch), ["aa@x.it|LIS|" + day(9)]);
});
test("the nightly jobs need the secret once it is set", async () => {
  assert.equal((await cron({ job: "mail", dry: "1" })).c, 200); // no secret yet: Vercel's own calls must keep working
  process.env.CRON_SECRET = "s3cret"; try {
    assert.equal((await cron({ job: "mail", dry: "1" })).c, 401); assert.equal((await cron({ job: "mail", dry: "1" }, { authorization: "Bearer no" })).c, 401); assert.equal((await cron({ job: "mail", dry: "1" }, { authorization: "Bearer s3cret" })).c, 200);
  } finally { delete process.env.CRON_SECRET; }
});
test("a price alert from Rome is checked, starts from a fair price, then fires on a real drop", async () => {
  const f = day(20), t = day(23), k = `r@x.it|LIS|${f}`; const w = () => JSON.parse(H.watch[k]);
  for (const email of ["r@x.it", "s@x.it"]) await call(P("subscribe.js"), { body: { watch: true, email, code: "LIS", price: 300, f, t, a: 2, o: "ROM" } });
  lmPrice = 200; lmCalls = 0; let r = await cron({ job: "watch" }); assert.equal(r.j.found, 1); assert.equal(lmCalls, 1); // same trip for two people = one search
  const alerts = async () => (await cron({ job: "mail", dry: "1" })).j.alerts;
  assert.equal(await alerts(), 0); assert.equal(w().tracked, false); // a dry run changes nothing
  await cron({ job: "mail" }).catch(() => {});
  // sending is off in tests, so set the starting point the way the real run does
  process.env.GMAIL_APP_PASSWORD = ""; const mail = P("_mail.js"), cs = mail.canSend; mail.canSend = () => true; const sent = []; const send = mail.send; mail.send = async (to, type, l, d) => { sent.push([to, type, d.was, d.now]); return { ok: true }; };
  try {
    await cron({ job: "mail" }); assert.deepEqual(sent.filter((x) => x[1] === "drop"), []); assert.equal(w().price, 200); assert.equal(w().tracked, true); // 300 -> 200 was another hotel, not a drop
    lmPrice = 170; await cron({ job: "watch" }); await cron({ job: "mail" }); assert.deepEqual(sent.filter((x) => x[1] === "drop").map((x) => x.slice(2)), [[200, 170], [200, 170]]);
  } finally { mail.canSend = cs; mail.send = send; }
});
test("the watch job skips what the nightly snapshot already has", async () => {
  const f = day(5), t = day(7); db[`snap:MIL-${f}-${t}-1`] = JSON.stringify({ at: Date.now(), results: { LIS: [{ price_total: 150 }] } });
  await call(P("subscribe.js"), { body: { watch: true, email: "m@x.it", code: "LIS", price: 160, f, t, a: 1, o: "MIL" } }); lmCalls = 0; assert.equal((await cron({ job: "watch" })).j.needed, 0); assert.equal(lmCalls, 0);
});
test("weather: highest temperature and midday sky per day; days without midday are left out", async () => {
  const e = (time, t, mx, sym) => ({ time, data: { instant: { details: { air_temperature: t } }, next_6_hours: mx == null ? undefined : { details: { air_temperature_max: mx }, summary: { symbol_code: sym } } } });
  assert.deepEqual(P("_wx.js").daily({ properties: { timeseries: [e("2027-01-01T18:00:00Z", 9, 8, "rain"), e("2027-01-02T00:00:00Z", 6, 7, "cloudy"), e("2027-01-02T12:00:00Z", 11.2, 12.6, "partlycloudy_day"), e("2027-01-02T18:00:00Z", 8, 25, "fair_night"), e("2027-01-03T00:00:00Z", 5, 6, "fog")] } }), { "2027-01-02": [13, "partlycloudy"] });
});
test("every event the app sends is accepted by the stats", async () => {
  const s = require("fs").readFileSync(require("path").join(__dirname, "../index.html"), "utf8"), ok = require("fs").readFileSync(require("path").join(__dirname, "../api/track.js"), "utf8").match(/new Set\(\[(.*?)\]\)/)[1];
  assert.deepEqual([...new Set([...s.matchAll(/\btrk\(\s*"(\w+)"/g)].map((m) => m[1]))].filter((x) => !ok.includes(`"${x}"`)), []);
});
test("old data is deleted on time, newer data stays", async () => {
  const { clean } = P("_clean.js"), now = Date.now(), ago = (d) => now - d * 864e5, D = (d) => new Date(ago(d)).toISOString().slice(0, 10), acct = (e, o) => { db["acct:" + e] = JSON.stringify({ email: e, ...o }); (SS.accts ??= new Set()).add(e); };
  for (const d of [430, 420, 1]) { db["ev:" + D(d)] = "x"; (SS["ev:days"] ??= new Set()).add(D(d)); }
  acct("old@x.it", { at: ago(800) }); acct("used@x.it", { at: ago(800), seen: ago(5) }); acct("new@x.it", { at: ago(5) });
  H.leads = { "l1@x.it": JSON.stringify({ at: ago(500), seen: ago(400) }), "l2@x.it": JSON.stringify({ at: ago(500), seen: ago(20) }), "used@x.it": JSON.stringify({ at: ago(500) }), "l3@x.it": JSON.stringify({ at: ago(400) }), "broken@x.it": "?" };
  H.subs = { "l3@x.it": "{}", "old@x.it": "{}" }; H.watch = { "old@x.it|LIS|2027-05-01": "{}", "l1@x.it|LIS|2027-05-01": "{}" }; H.mlog = { "l1@x.it": "{}", "l3@x.it": "{}" };
  assert.deepEqual(await clean(), { statsDays: 1, leads: 2, accounts: 1 }); assert.deepEqual([...SS["ev:days"]].sort(), [D(420), D(1)].sort()); assert.equal(db["ev:" + D(430)], undefined);
  assert.deepEqual([...SS.accts], ["used@x.it", "new@x.it"]); assert.deepEqual(Object.keys(H.leads), ["l2@x.it", "used@x.it", "broken@x.it"]); assert.deepEqual(Object.keys(H.subs), ["l3@x.it"]); assert.deepEqual(Object.keys(H.watch), ["l1@x.it|LIS|2027-05-01"]); assert.deepEqual(Object.keys(H.mlog), ["l3@x.it"]);
  assert.deepEqual(await clean(), { statsDays: 0, leads: 0, accounts: 0 });
});
test("opening the app counts as using the profile", async () => {
  const r = await A({ action: "register", email: "a@x.it", password: "secret1" }); await A({ action: "me", token: r.j.token }); assert.ok(Date.now() - JSON.parse(db["acct:a@x.it"]).seen < 5000);
});
(async () => { let bad = 0; for (const [n, f] of T) { db = {}; H = {}; SS = {}; try { await f(); console.log("ok   " + n); } catch (e) { bad++; console.log("FAIL " + n + "\n     " + String(e.stack).split("\n").slice(0, 6).join("\n     ")); } } console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0); })();
