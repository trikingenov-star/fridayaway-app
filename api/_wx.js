// GET /api/snapshot?kind=wx   real daily forecast for every destination: {wx: {BCN: {"2027-01-02": [13, "partlycloudy"], ...}}}  ([highest °C, sky])
// Source: MET Norway Locationforecast 2.0 (api.met.no): free, also for commercial use, licence CC BY 4.0 (the app must name MET Norway).
// Their rules: say who we are in the User-Agent, under 20 requests/second in total, no repeats within 3 hours. So the server asks once
// every 6 hours for all cities and keeps the answer in Redis. It covers about 9 days: later trips simply show no weather.
const { cmd } = require("./_kv");
const UA = "Fridayaway/1.0 https://fridayaway.vercel.app fridayawayapp@gmail.com", H = 3600e3;
// same coordinates as GEO in index.html
const GEO = {BCN: [41.39, 2.17], LIS: [38.72, -9.14], VLC: [39.47, -0.38], AGP: [36.72, -4.42], PMO: [38.12, 13.36], NAP: [40.85, 14.27], CAG: [39.22, 9.12], ATH: [37.98, 23.73], OPO: [41.15, -8.61], TFS: [28.29, -16.63], PRG: [50.08, 14.44], BUD: [47.5, 19.04], VIE: [48.21, 16.37], PAR: [48.86, 2.35], SPU: [43.51, 16.44], AMS: [52.37, 4.9], CPH: [55.68, 12.57], MAD: [40.42, -3.7], SVQ: [37.39, -5.98], PMI: [39.57, 2.65], IBZ: [38.91, 1.43], MAH: [39.89, 4.26], ALC: [38.35, -0.48], BIO: [43.26, -2.93], GRX: [37.18, -3.6], LPA: [28.12, -15.43], ACE: [29.05, -13.59], FUE: [28.45, -13.86], FAO: [37.02, -7.93], FNC: [32.65, -16.91], LYS: [45.76, 4.84], MRS: [43.3, 5.37], NCE: [43.7, 7.27], BOD: [44.84, -0.58], LON: [51.51, -0.13], EDI: [55.95, -3.19], DUB: [53.35, -6.26], BRU: [50.85, 4.35], BER: [52.52, 13.4], MUC: [48.14, 11.58], HAM: [53.55, 9.99], STO: [59.33, 18.07], OSL: [59.91, 10.75], HEL: [60.17, 24.94], REK: [64.15, -21.94], RIX: [56.95, 24.11], TLL: [59.44, 24.75], WAW: [52.23, 21.01], KRK: [50.06, 19.94], GDN: [54.35, 18.65], DBV: [42.65, 18.09], ZAD: [44.12, 15.23], ZAG: [45.81, 15.98], TIA: [41.33, 19.82], BEG: [44.79, 20.45], SOF: [42.7, 23.32], OTP: [44.43, 26.1], JTR: [36.39, 25.46], JMK: [37.45, 25.33], HER: [35.34, 25.14], RHO: [36.43, 28.22], CFU: [39.62, 19.92], SKG: [40.64, 22.94], MLA: [35.9, 14.51], LCA: [34.92, 33.62], IST: [41.01, 28.98], ADB: [38.42, 27.14], RAK: [31.63, -8.01], ROM: [41.9, 12.5], CTA: [37.5, 15.09], BRI: [41.12, 16.87], BDS: [40.63, 17.94], OLB: [40.92, 9.5], AHO: [40.56, 8.32], SUF: [38.91, 16.24]};

// one city: timeseries -> {day: [max, sky]}. Days are UTC days; a day without a midday value is left out, its maximum would be wrong
function daily(j) {
  const out = {}, noon = {};
  for (const x of (j && j.properties && j.properties.timeseries) || []) {
    const day = String(x.time).slice(0, 10), h = Number(String(x.time).slice(11, 13)), D = x.data || {};
    const inst = D.instant && D.instant.details && D.instant.details.air_temperature, n6 = D.next_6_hours || {}, mx = h <= 12 && n6.details ? n6.details.air_temperature_max : undefined; // h <= 12: the 6 hours stay inside the day
    const t = Math.max(...[inst, mx].filter((v) => typeof v === "number")); if (!isFinite(t)) continue;
    out[day] = out[day] || [t, ""]; out[day][0] = Math.max(out[day][0], t);
    if (h === 12) { noon[day] = 1; out[day][1] = String((n6.summary && n6.summary.symbol_code) || (D.next_1_hours && D.next_1_hours.summary && D.next_1_hours.summary.symbol_code) || "").replace(/_(day|night|polartwilight)$/, ""); }
  }
  const r = {}; for (const d of Object.keys(out)) if (noon[d]) r[d] = [Math.round(out[d][0]), out[d][1]];
  return r;
}
async function fetchAll() {
  const codes = Object.keys(GEO), wx = {};
  for (let i = 0; i < codes.length; i += 15) { // 15 cities per second
    const t = Date.now();
    await Promise.all(codes.slice(i, i + 15).map(async (c) => {
      try {
        const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${GEO[c][0]}&lon=${GEO[c][1]}`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) return;
        const d = daily(await r.json()); if (Object.keys(d).length) wx[c] = d;
      } catch (e) {}
    }));
    if (i + 15 < codes.length) await new Promise((ok) => setTimeout(ok, Math.max(0, 1000 - (Date.now() - t))));
  }
  return wx;
}
module.exports = async (req, res) => {
  let old = null; try { old = JSON.parse((await cmd(["GET", "wx:all"])) || "null"); } catch (e) {}
  const send = (o, s) => { res.setHeader("cache-control", `public, s-maxage=${s}, stale-while-revalidate=${s ? 21600 : 0}`); return res.status(200).json({ wx: (o && o.wx) || {}, at: (o && o.at) || 0, by: "MET Norway" }); };
  if (old && Date.now() - old.at < 6 * H) return send(old, 3600);
  const usable = old && Date.now() - old.at < 24 * H ? old : null; // a failed refresh keeps yesterday's forecast for a day at most
  try { if (!(await cmd(["SET", "wx:lock", "1", "NX", "EX", 120]))) return send(usable, 60); } catch (e) { return send(null, 60); } // someone else is refreshing (or no database: never ask MET on every visit)
  const wx = await fetchAll(), n = Object.keys(wx).length;
  if (n < 20) return send(usable, 120);
  const o = { at: Date.now(), wx: Object.assign({}, usable && usable.wx, wx) };
  try { await cmd(["SET", "wx:all", JSON.stringify(o), "EX", 2 * 86400]); } catch (e) {}
  return send(o, 3600);
};
module.exports.daily = daily;
