// Email for Fridayaway: templates (EN/IT/ES), sending, unsubscribe links.
// Sends from Gmail (fridayawayapp@gmail.com) when GMAIL_APP_PASSWORD is set in Vercel (a Google "app password", 16 letters;
// GMAIL_USER defaults to fridayawayapp@gmail.com). Gmail allows ~500 recipients a day.
// Alternative: RESEND_API_KEY + MAIL_FROM (needs a domain verified in Resend). Nothing is sent until one of the two is set.
const crypto = require("crypto");
const SITE = "https://fridayaway.vercel.app";
const KEY = process.env.RESEND_API_KEY || "", GUSER = process.env.GMAIL_USER || "fridayawayapp@gmail.com", GPASS = String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
const FROM = process.env.MAIL_FROM || (GPASS ? `Fridayaway <${GUSER}>` : "");
const REPLY = process.env.MAIL_REPLY_TO || "fridayawayapp@gmail.com";
const SECRET = process.env.MAIL_SECRET || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.STATS_KEY || "fridayaway";
const canSend = () => !!(GPASS || (KEY && FROM));
const via = () => (GPASS ? "gmail" : KEY && FROM ? "resend" : "off");

const unsubToken = (email) => crypto.createHmac("sha256", SECRET).update("unsub:" + email).digest("hex").slice(0, 24);
const unsubOk = (email, t) => { const a = Buffer.from(unsubToken(email)), b = Buffer.from(String(t || "")); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const unsubUrl = (email) => `${SITE}/api/subscribe?unsub=${encodeURIComponent(email)}&t=${unsubToken(email)}`;

// city names (copy of data/dests.json: JSON files outside api/ are not bundled with the function)
const CITY = {"BCN":"Barcelona","LIS":"Lisbon","VLC":"Valencia","AGP":"Málaga","PMO":"Palermo","NAP":"Naples","CAG":"Cagliari","ATH":"Athens","OPO":"Porto","TFS":"Tenerife","PRG":"Prague","BUD":"Budapest","VIE":"Vienna","PAR":"Paris","SPU":"Split","AMS":"Amsterdam","CPH":"Copenhagen","MAD":"Madrid","SVQ":"Seville","PMI":"Palma de Mallorca","IBZ":"Ibiza","MAH":"Menorca","ALC":"Alicante","BIO":"Bilbao","GRX":"Granada","LPA":"Gran Canaria","ACE":"Lanzarote","FUE":"Fuerteventura","FAO":"Faro & Algarve","FNC":"Madeira","LYS":"Lyon","MRS":"Marseille","NCE":"Nice","BOD":"Bordeaux","LON":"London","EDI":"Edinburgh","DUB":"Dublin","BRU":"Brussels","BER":"Berlin","MUC":"Munich","HAM":"Hamburg","STO":"Stockholm","OSL":"Oslo","HEL":"Helsinki","REK":"Reykjavik","RIX":"Riga","TLL":"Tallinn","WAW":"Warsaw","KRK":"Krakow","GDN":"Gdansk","DBV":"Dubrovnik","ZAD":"Zadar","ZAG":"Zagreb","TIA":"Tirana","BEG":"Belgrade","SOF":"Sofia","OTP":"Bucharest","JTR":"Santorini","JMK":"Mykonos","HER":"Crete","RHO":"Rhodes","CFU":"Corfu","SKG":"Thessaloniki","MLA":"Malta","LCA":"Cyprus (Larnaca)","IST":"Istanbul","ADB":"Izmir","RAK":"Marrakech","ROM":"Rome","CTA":"Catania","BRI":"Bari","BDS":"Salento (Brindisi)","OLB":"Olbia","AHO":"Alghero","SUF":"Calabria (Lamezia)"};
const PHOTO_URL = { ADB: "https://images.unsplash.com/photo-1669897146521-ddd2c039f28e?w=600&h=400&fit=crop&crop=entropy&fm=jpg&q=70" };
const photo = (c) => PHOTO_URL[c] || `${SITE}/photos/${c}.jpg`;
const city = (c) => CITY[c] || c;
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]);
const L = (lang, en, it, es) => (lang === "it" ? it : lang === "es" ? es : en);
const link = (kind) => `${SITE}/?g=mail_${kind}`;

/* Each template: subject, preheader, heading, paragraphs, button, optional deals (up to 3 cities with a price). */
const T = {
  welcome: (l, d) => ({
    subject: L(l, "Welcome to Fridayaway ✈️", "Benvenuto su Fridayaway ✈️", "Bienvenido a Fridayaway ✈️"),
    pre: L(l, "Your saved weekends are safe in your profile.", "I tuoi weekend salvati sono al sicuro nel profilo.", "Tus escapadas guardadas están a salvo en tu perfil."),
    h: d.first ? L(l, `Welcome, ${d.first}!`, `Benvenuto, ${d.first}!`, `¡Bienvenido, ${d.first}!`) : L(l, "Welcome aboard!", "Benvenuto a bordo!", "¡Bienvenido a bordo!"),
    p: [L(l, "Your profile is ready. Everything you save is now kept, on any device.", "Il tuo profilo è pronto. Tutto quello che salvi ora resta tuo, su ogni dispositivo.", "Tu perfil está listo. Todo lo que guardes se queda contigo, en cualquier dispositivo."),
        L(l, "Every week we find the cheapest flight + hotel weekends from your city. Swipe right on the ones you like and we'll tell you when they're worth booking.", "Ogni settimana troviamo i weekend volo + hotel più convenienti dalla tua città. Scorri a destra quelli che ti piacciono e ti diremo quando conviene prenotare.", "Cada semana buscamos las escapadas de vuelo + hotel más baratas desde tu ciudad. Desliza a la derecha las que te gusten y te avisamos cuando valga la pena reservar.")],
    btn: L(l, "Find my weekend", "Trova il mio weekend", "Encuentra mi escapada"), kind: "welcome", tx: true }),
  pick: (l, d) => {
    const sc = d.sc || "a", n = (d.deals || []).length, min = Math.min(...(d.deals || []).map((x) => x.price));
    const subj = { a: L(l, `Your Top ${n} weekends ✈️`, `I tuoi ${n} weekend preferiti ✈️`, `Tus ${n} escapadas favoritas ✈️`), b: L(l, "Your 2 picks + 1 we found for you", "I tuoi 2 preferiti + 1 scelto per te", "Tus 2 favoritas + 1 elegida para ti"), c: L(l, "3 weekends that fit you better", "3 weekend più adatti a te", "3 escapadas que te van mejor"), d: L(l, "We found 3 weekends for you", "Abbiamo trovato 3 weekend per te", "Encontramos 3 escapadas para ti") }[sc];
    const h = { a: L(l, "Here's your Top 3", "Ecco la tua Top 3", "Aquí está tu Top 3"), b: L(l, "Your picks, plus one more", "I tuoi preferiti, più uno", "Tus favoritas, y una más"), c: L(l, "We found these for you", "Li abbiamo trovati per te", "Las encontramos para ti"), d: L(l, "We found these for you", "Li abbiamo trovati per te", "Las encontramos para ti") }[sc];
    const p1 = { a: L(l, "The weekends you saved, with today's flight + hotel price per person:", "I weekend che hai salvato, con il prezzo volo + hotel a persona di oggi:", "Las escapadas que guardaste, con el precio de vuelo + hotel por persona de hoy:"), b: L(l, "The 2 you saved, and one more we think you'll love:", "I 2 che hai salvato, e uno che pensiamo ti piacerà:", "Las 2 que guardaste, y una más que creemos que te encantará:"), c: L(l, "The one you saved, plus 2 that match what you like:", "Quello che hai salvato, più 2 in linea con i tuoi gusti:", "La que guardaste, y 2 que encajan con lo que te gusta:"), d: L(l, "Based on what you told us, these fit you best:", "In base a quello che ci hai detto, questi fanno per te:", "Según lo que nos dijiste, estas son las que mejor te van:") }[sc];
    const p2 = d.saved ? L(l, "Heads up: without a profile, your saves live only in the tab you had open. Create one in 10 seconds to keep them on every device.", "Attenzione: senza profilo i tuoi salvati restano solo nella scheda che avevi aperto. Creane uno in 10 secondi per ritrovarli su ogni dispositivo.", "Ojo: sin perfil, tus guardados solo están en la pestaña que tenías abierta. Crea uno en 10 segundos para tenerlos en todos tus dispositivos.") : null;
    return { subject: subj, pre: L(l, `Flight + hotel from €${min} per person.`, `Volo + hotel da €${min} a persona.`, `Vuelo + hotel desde €${min} por persona.`), h, p: [p1, p2].filter(Boolean), deals: d.deals,
      btn: L(l, "See my weekends", "Vedi i miei weekend", "Ver mis escapadas"), kind: "pick", tx: true,
      foot: L(l, "You're getting this because you asked us to email your picks on Fridayaway.", "Ricevi questa email perché ci hai chiesto di mandarti i tuoi weekend su Fridayaway.", "Recibes este correo porque nos pediste que te enviáramos tus escapadas en Fridayaway.") };
  },
  finish: (l, d) => (d && d.deals && d.deals.length ? {
    subject: L(l, "Your saved weekends will disappear", "I tuoi weekend salvati stanno per sparire", "Tus escapadas guardadas van a desaparecer"),
    pre: L(l, "Add a password and keep them on every device.", "Aggiungi una password e tienili su ogni dispositivo.", "Añade una contraseña y guárdalas en todos tus dispositivos."),
    h: L(l, "Don't lose your saved weekends", "Non perdere i tuoi weekend salvati", "No pierdas tus escapadas guardadas"),
    p: [L(l, "Without a profile, the weekends you saved stay only in the tab you had open. Add a password (or use Google) and keep them on every device:", "Senza profilo, i weekend che hai salvato restano solo nella scheda che avevi aperto. Aggiungi una password (o usa Google) e tienili su ogni dispositivo:", "Sin perfil, las escapadas que guardaste solo están en la pestaña que tenías abierta. Añade una contraseña (o usa Google) y guárdalas en todos tus dispositivos:")],
    deals: d.deals, btn: L(l, "Keep my weekends", "Tieni i miei weekend", "Guardar mis escapadas"), kind: "finish" } : {
    subject: L(l, "You're one step away from saving your weekends", "Ti manca un passo per salvare i tuoi weekend", "Te falta un paso para guardar tus escapadas"),
    pre: L(l, "Add a password and your saves stay with you.", "Aggiungi una password e i tuoi salvati restano tuoi.", "Añade una contraseña y tus guardados se quedan contigo."),
    h: L(l, "Finish your sign-up", "Completa l'iscrizione", "Termina tu registro"),
    p: [L(l, "You started creating your Fridayaway profile but didn't finish. It takes 10 seconds: add a password (or use Google) and your saved weekends are kept for good.", "Hai iniziato a creare il tuo profilo Fridayaway ma non l'hai finito. Bastano 10 secondi: aggiungi una password (o usa Google) e i tuoi weekend salvati restano per sempre.", "Empezaste a crear tu perfil de Fridayaway pero no lo terminaste. Son 10 segundos: añade una contraseña (o usa Google) y tus escapadas guardadas se quedan para siempre.")],
    btn: L(l, "Finish sign-up", "Completa l'iscrizione", "Terminar registro"), kind: "finish" }),
  profile: (l, d) => ({
    subject: L(l, "Tell us where you fly from", "Dicci da dove parti", "Dinos desde dónde vuelas"),
    pre: L(l, "So the weekends we show start from your airport.", "Così i weekend che ti mostriamo partono dal tuo aeroporto.", "Así las escapadas que te mostramos salen de tu aeropuerto."),
    h: d.first ? L(l, `${d.first}, your profile is almost done`, `${d.first}, il tuo profilo è quasi pronto`, `${d.first}, tu perfil está casi listo`) : L(l, "Your profile is almost done", "Il tuo profilo è quasi pronto", "Tu perfil está casi listo"),
    p: [L(l, "Add your name, birthday and home airport. It takes a minute, and the weekends we find will start from where you actually fly.", "Aggiungi nome, compleanno e aeroporto di partenza. Ci vuole un minuto, e i weekend che troviamo partiranno da dove voli davvero.", "Añade tu nombre, cumpleaños y aeropuerto de salida. Es un minuto, y las escapadas que encontremos saldrán desde donde vuelas de verdad.")],
    btn: L(l, "Complete my profile", "Completa il profilo", "Completar mi perfil"), kind: "profile" }),
  weekly: (l, d) => ({
    subject: d.saved ? L(l, `This weekend: your top ${d.deals.length} saved trips`, `Questo weekend: i tuoi ${d.deals.length} preferiti`, `Este fin de semana: tus ${d.deals.length} favoritas`) : L(l, "This weekend's best flight + hotel deals", "Le migliori offerte volo + hotel di questo weekend", "Las mejores ofertas de vuelo + hotel de este fin de semana"),
    pre: L(l, `From €${d.min} for flight + hotel. Don't miss it.`, `Da €${d.min} volo + hotel. Non perderlo.`, `Desde €${d.min} vuelo + hotel. No te lo pierdas.`),
    h: L(l, "Don't miss this weekend", "Non perderti questo weekend", "No te pierdas este fin de semana"),
    p: [d.saved ? L(l, "Prices for the weekends you saved, checked this morning:", "I prezzi dei weekend che hai salvato, controllati stamattina:", "Precios de las escapadas que guardaste, revisados esta mañana:") : L(l, "The cheapest flight + hotel weekends we found this morning:", "I weekend volo + hotel più convenienti che abbiamo trovato stamattina:", "Las escapadas de vuelo + hotel más baratas que encontramos esta mañana:")],
    deals: d.deals, btn: L(l, "See this weekend", "Vedi questo weekend", "Ver este fin de semana"), kind: "weekly" }),
  drop: (l, d) => ({
    subject: L(l, `${city(d.code)} dropped €${d.was - d.now} 📉`, `${city(d.code)} è scesa di €${d.was - d.now} 📉`, `${city(d.code)} bajó €${d.was - d.now} 📉`),
    pre: L(l, `Now €${d.now} for flight + hotel (was €${d.was}).`, `Ora €${d.now} volo + hotel (prima €${d.was}).`, `Ahora €${d.now} vuelo + hotel (antes €${d.was}).`),
    h: L(l, `${city(d.code)} is cheaper now`, `${city(d.code)} costa meno adesso`, `${city(d.code)} cuesta menos ahora`),
    p: [L(l, `The weekend you saved is now €${d.now}, down from €${d.was}. Prices change often: this is the lowest we have seen for your dates.`, `Il weekend che hai salvato ora costa €${d.now}, prima €${d.was}. I prezzi cambiano spesso: è il più basso che abbiamo visto per le tue date.`, `La escapada que guardaste cuesta ahora €${d.now}, antes €${d.was}. Los precios cambian a menudo: es el más bajo que hemos visto para tus fechas.`),
      L(l, "Indicative price, confirmed when you book.", "Prezzo indicativo, confermato in prenotazione.", "Precio indicativo, se confirma al reservar.")],
    deals: [{ code: d.code, price: d.now }], btn: L(l, "See the weekend", "Vedi il weekend", "Ver la escapada"), kind: "drop",
    foot: L(l, "You're getting this because you asked for a price alert on this weekend.", "Ricevi questa email perché hai chiesto l'avviso di prezzo per questo weekend.", "Recibes este correo porque pediste el aviso de precio para esta escapada.") }),
  xmas: (l, d) => ({
    subject: L(l, "🎁 The Christmas gift that's a whole weekend", "🎁 Il regalo di Natale che è un weekend intero", "🎁 El regalo de Navidad que es un fin de semana entero"),
    pre: L(l, "Flight + hotel for two, from one tap.", "Volo + hotel per due, con un tap.", "Vuelo + hotel para dos, en un toque."),
    h: L(l, "Gift a weekend away this Christmas", "Regala un weekend fuori per Natale", "Regala una escapada esta Navidad"),
    p: [L(l, "Still looking for a present? A weekend away beats another sweater. To give you an idea, this weekend's prices for two:", "Cerchi ancora un regalo? Un weekend fuori batte l'ennesimo maglione. Per farti un'idea, i prezzi per due di questo weekend:", "¿Aún buscas regalo? Una escapada gana a otro jersey. Para que te hagas una idea, los precios para dos de este fin de semana:")],
    deals: d.deals, btn: L(l, "Find a weekend to gift", "Trova un weekend da regalare", "Encuentra una escapada para regalar"), kind: "xmas" }),
  newyear: (l, d) => ({
    subject: L(l, "🥂 New Year's weekend: where are you going?", "🥂 Weekend di Capodanno: dove vai?", "🥂 Fin de semana de Nochevieja: ¿adónde vas?"),
    pre: L(l, "1–3 January, flight + hotel, still bookable.", "1–3 gennaio, volo + hotel, ancora prenotabile.", "1–3 de enero, vuelo + hotel, aún reservable."),
    h: L(l, "Don't spend New Year's at home", "Non passare Capodanno a casa", "No pases Nochevieja en casa"),
    p: [L(l, "The 31st is a Thursday this year, so 1–3 January is a long weekend. These were the cheapest flight + hotel deals for it this morning:", "Quest'anno il 31 è giovedì, quindi dall'1 al 3 gennaio è un ponte. Le offerte volo + hotel più convenienti stamattina:", "Este año el 31 cae en jueves, así que del 1 al 3 de enero es puente. Las ofertas de vuelo + hotel más baratas de esta mañana:")],
    deals: d.deals, btn: L(l, "Plan my New Year's", "Organizza il mio Capodanno", "Planear mi Nochevieja"), kind: "newyear" }),
};

function render(type, lang, data, email) {
  const l = lang === "it" || lang === "es" ? lang : "en", d = data || {}, m = T[type](l, d), url = link(m.kind);
  const deals = (m.deals || []).slice(0, 3).map((x) => `
    <tr><td style="padding:0 0 12px">
      <a href="${url}" style="display:block;text-decoration:none;color:#1A1A2E;border:1px solid #ECEAF5;border-radius:16px;overflow:hidden">
        <img src="${esc(photo(x.code))}" width="520" alt="${esc(city(x.code))}" style="display:block;width:100%;max-width:520px;height:auto;border:0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="padding:12px 16px;font:600 17px/1.3 -apple-system,Segoe UI,Roboto,Arial,sans-serif">${esc(city(x.code))}<br><span style="font:400 13px/1.4 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#6B6880">${esc(L(l, "Flight + hotel from", "Volo + hotel da", "Vuelo + hotel desde"))}</span></td>
          <td align="right" style="padding:12px 16px;font:800 22px/1 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1A1A2E">€${esc(x.price)}</td>
        </tr></table>
      </a></td></tr>`).join("");
  const foot = m.foot ? m.foot : m.tx
    ? L(l, "You're getting this because you created a Fridayaway profile.", "Ricevi questa email perché hai creato un profilo Fridayaway.", "Recibes este correo porque creaste un perfil en Fridayaway.")
    : L(l, "You're getting this because you asked for Fridayaway emails.", "Ricevi questa email perché hai chiesto le email di Fridayaway.", "Recibes este correo porque pediste los correos de Fridayaway.");
  const unsub = email ? `<a href="${unsubUrl(email)}" style="color:#6B6880">${esc(L(l, "Unsubscribe", "Disiscriviti", "Darse de baja"))}</a>` : "";
  const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(m.subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F3FA">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(m.pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F3FA"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:24px">
  <tr><td style="padding:28px 20px 6px;font:800 24px/1 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1A1A2E">Friday<span style="color:#FF5A7A">away</span></td></tr>
  <tr><td style="padding:14px 20px 4px;font:800 26px/1.2 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1A1A2E">${esc(m.h)}</td></tr>
  ${m.p.map((t) => `<tr><td style="padding:8px 20px;font:400 16px/1.55 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#3A3850">${esc(t)}</td></tr>`).join("")}
  ${deals ? `<tr><td style="padding:12px 20px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${deals}</table></td></tr>` : ""}
  <tr><td align="center" style="padding:16px 20px 30px"><a href="${url}" style="display:inline-block;background:#FF5A7A;background-image:linear-gradient(90deg,#FF5A7A,#FF9F4A);color:#FFFFFF;text-decoration:none;font:700 17px/1 -apple-system,Segoe UI,Roboto,Arial,sans-serif;padding:16px 30px;border-radius:999px">${esc(m.btn)} ›</a></td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="center" style="padding:16px 20px;font:400 12px/1.6 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#6B6880">
  ${esc(foot)}<br>Fridayaway · <a href="mailto:${REPLY}" style="color:#6B6880">${REPLY}</a> · <a href="${SITE}/privacy?l=${l}" style="color:#6B6880">Privacy</a>${unsub ? " · " + unsub : ""}
</td></tr></table>
</td></tr></table></body></html>`;
  const text = [m.h, "", ...m.p, ...(m.deals || []).slice(0, 3).map((x) => `- ${city(x.code)}: €${x.price}`), "", `${m.btn}: ${url}`, "", foot, email ? `${L(l, "Unsubscribe", "Disiscriviti", "Darse de baja")}: ${unsubUrl(email)}` : ""].join("\n");
  return { subject: m.subject, html, text, marketing: !m.tx };
}

let smtp = null;
async function send(to, type, lang, data) {
  if (!canSend()) return { ok: false, off: true };
  const m = render(type, lang, data, to);
  if (GPASS) {
    if (!smtp) smtp = require("nodemailer").createTransport({ service: "gmail", auth: { user: GUSER, pass: GPASS }, pool: true, maxConnections: 1 });
    try {
      const info = await smtp.sendMail({ from: FROM, to, replyTo: REPLY, subject: m.subject, html: m.html, text: m.text,
        headers: m.marketing ? { "List-Unsubscribe": `<${unsubUrl(to)}>, <mailto:${REPLY}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {} });
      return { ok: true, id: info.messageId };
    } catch (e) { return { ok: false, status: /quota|limit|421|454|550 5\.4\.5/i.test(String(e && e.message)) ? 429 : 500, error: String((e && e.message) || e).slice(0, 200) }; }
  }
  const headers = { "content-type": "application/json", authorization: "Bearer " + KEY };
  const body = { from: FROM, to: [to], reply_to: REPLY, subject: m.subject, html: m.html, text: m.text, tags: [{ name: "type", value: type }] };
  if (m.marketing) body.headers = { "List-Unsubscribe": `<${unsubUrl(to)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, id: j.id, error: r.ok ? undefined : j.name || j.message || "send failed" };
}

// plain internal email (daily stats summary to the team), no template, no unsubscribe
async function sendPlain(to, subject, text, html) {
  if (!canSend()) return { ok: false, off: true };
  if (GPASS) {
    if (!smtp) smtp = require("nodemailer").createTransport({ service: "gmail", auth: { user: GUSER, pass: GPASS }, pool: true, maxConnections: 1 });
    try { const info = await smtp.sendMail({ from: FROM, to, replyTo: REPLY, subject, text, html }); return { ok: true, id: info.messageId }; }
    catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
  }
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + KEY }, body: JSON.stringify({ from: FROM, to: Array.isArray(to) ? to : [to], subject, text, html }) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, id: j.id, error: r.ok ? undefined : j.name || j.message || "send failed" };
}

module.exports = { render, send, sendPlain, canSend, via, unsubOk, unsubUrl, city, TYPES: Object.keys(T) };
