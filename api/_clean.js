// Deletes what the privacy policy (/privacy) says we no longer keep. Runs every morning with /api/prewarm?job=watch.
//   usage statistics           older than 14 months
//   email typed, no profile    not seen for 12 months
//   profile                    not used for 24 months
// Change a period here = change it in privacy.html too.
const { cmd, pipe } = require("./_kv");
const DAY = 864e5, KEEP = { stats: 426, lead: 365, account: 730 }; // days
const parse = (v) => { try { return JSON.parse(v); } catch (e) { return null; } };

// everything we hold about one email address
async function wipe(email) {
  await cmd(["DEL", "acct:" + email]); await cmd(["SREM", "accts", email]);
  for (const k of (await cmd(["HKEYS", "watch"])) || []) if (String(k).startsWith(email + "|")) await cmd(["HDEL", "watch", k]); // price alerts
  for (const h of ["leads", "subs", "mlog", "unsub"]) await cmd(["HDEL", h, email]);
}
async function clean(now = Date.now()) {
  const n = { statsDays: 0, leads: 0, accounts: 0 }, limit = new Date(now - KEEP.stats * DAY).toISOString().slice(0, 10);
  for (const d of (await cmd(["SMEMBERS", "ev:days"])) || []) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < limit) { await pipe([["DEL", "ev:" + d], ["SREM", "ev:days", d]]); n.statsDays++; }
  const accts = (await cmd(["SMEMBERS", "accts"])) || [], has = new Set(accts);
  for (let i = 0; i < accts.length; i += 100) {
    const part = accts.slice(i, i + 100), got = await pipe(part.map((e) => ["GET", "acct:" + e]));
    for (let k = 0; k < part.length; k++) { const u = parse(got[k]), last = u && Math.max(+u.seen || 0, +u.at || 0); if (last && now - last > KEEP.account * DAY) { await wipe(part[k]); has.delete(part[k]); n.accounts++; } }
  }
  const L = (await cmd(["HGETALL", "leads"])) || [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    const x = parse(L[i + 1]), last = x && (+x.seen || +x.at || 0);
    if (!last || has.has(L[i]) || now - last <= KEEP.lead * DAY) continue;
    await cmd(["HDEL", "leads", L[i]]); if (!(await cmd(["HGET", "subs", L[i]]))) await cmd(["HDEL", "mlog", L[i]]); n.leads++; // price alerts and the Thursday email were asked for separately: they stay
  }
  return n;
}
module.exports = { clean, wipe, KEEP };
