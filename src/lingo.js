// Zeehn Lingo — til o'rganish platformasi API (/api/l/*)
// Ma'lumotlar D1 bazasidagi lingo_* jadvallarida.
// AI yordamchi uchun (ixtiyoriy): Cloudflare → Settings → Variables and Secrets → ANTHROPIC_API_KEY (Secret)

import { hashPassword, verifyPassword } from "./platform.js";
import { COURSE, LEVELS, LESSON_IDS, WORDS } from "./lingo-course.js";

const SESSION_DAYS = 60;
const BOX_DAYS = [0, 1, 3, 7, 14, 30]; // takrorlash oraliqlari (kun)
const LEARNED_BOX = 5;
const AI_DAILY = 30;
const AI_DAILY_LIVE = 80; // video suhbat: har bir gap alohida so'rov

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
const err = (msg, status = 400) => json({ ok: false, error: msg }, status);

const nowTz = () => new Date(Date.now() + 5 * 3600 * 1000);
const today = () => nowTz().toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const weekStart = () => {
  const d = nowTz();
  const dow = (d.getUTCDay() + 6) % 7; // dushanba = 0
  return addDays(d.toISOString().slice(0, 10), -dow);
};
const S = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const normPhone = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length === 9) return "998" + d;
  return d;
};
const randToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" }[c]));
const getCookie = (req, name) => {
  const m = (req.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
};
const cookie = (tok, maxAge) => `zl=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const photoUrl = (u) => (u.photo_v ? `/api/l/photo/${u.id}?v=${u.photo_v}` : null);
// O'quvchi darajasi: birinchi tugatilmagan dars qaysi darajada bo'lsa — o'sha
const levelLessons = (lv) => COURSE.units.filter((u) => lv.units.includes(u.id)).flatMap((u) => u.lessons.map((l) => l.id));
const tierOf = (doneSet) => {
  let index = LEVELS.length - 1;
  for (let i = 0; i < LEVELS.length; i++) {
    if (levelLessons(LEVELS[i]).some((id) => !doneSet.has(id))) { index = i; break; }
  }
  const ids = levelLessons(LEVELS[index]);
  const doneIn = ids.filter((id) => doneSet.has(id)).length;
  const next = LEVELS[index + 1] || null;
  return { index, name: LEVELS[index].name, next: next ? { name: next.name } : null, done: doneIn, total: ids.length, left: ids.length - doneIn };
};


// ---------- Oktagon ----------
const DUEL_Q = 10, DUEL_MS = 15000, DUEL_COIN_DAILY = 10;
const DUEL_COINS = { win: 30, draw: 15, lose: 10 };
const TITLES = ["Chempion", "Usta", "Bilimdon", "Jangchi", "Jangchi"];
const rshuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const qPoints = (a) => (a && a.c ? 100 + Math.max(0, Math.round((10000 - Math.min(10000, a.ms)) / 100)) : 0);
const duelScore = (ans) => ans.reduce((s, a) => s + qPoints(a), 0);
function duelQuestions(doneIds) {
  const all = Object.entries(WORDS).filter(([, w]) => w.uz && w.en.length < 24);
  let pool = all.filter(([, w]) => doneIds.has(w.lesson));
  if (pool.length < DUEL_Q + 4) pool = all.filter(([, w]) => LESSON_IDS.slice(0, Math.max(6, doneIds.size + 3)).includes(w.lesson));
  if (pool.length < DUEL_Q + 4) pool = all;
  return rshuffle(pool).slice(0, DUEL_Q).map(([k, w], i) => {
    const en2uz = i % 2 === 0;
    const wrong = rshuffle(all.filter(([k2]) => k2 !== k)).slice(0, 3).map(([, x]) => (en2uz ? x.uz : x.en));
    const answer = en2uz ? w.uz : w.en;
    return { q: en2uz ? w.en : w.uz, dir: en2uz ? "en-uz" : "uz-en", opts: rshuffle([answer, ...wrong]), answer };
  });
}
function botAnswers(level) {
  const acc = 0.55 + 0.1 * level;
  return Array.from({ length: DUEL_Q }, () => ({ c: Math.random() < acc ? 1 : 0, ms: 2500 + Math.floor(Math.random() * 6000) }));
}

// ---------- Sovg'alar ----------
const GIFTS = [
  { id: "notebook_pen", tier: 1, e: "📒", name: "Zeehn daftar va ruchka", cost: 800 },
  { id: "tshirt", tier: 1, e: "👕", name: "Zeehn futbolkasi", cost: 2500 },
  { id: "course", tier: 1, e: "🎓", name: "1 oy bepul kurs", cost: 4000 },
  { id: "headphones", tier: 1, e: "🎧", name: "Simsiz naushnik", cost: 10000 },
  { id: "powerbank", tier: 2, e: "🔋", name: "Powerbank 10 000 mAh", cost: 15000 },
  { id: "speaker", tier: 2, e: "🔊", name: "Bluetooth kolonka", cost: 25000 },
  { id: "kb_mouse", tier: 2, e: "⌨️", name: "Klaviatura va sichqoncha", cost: 30000 },
  { id: "watch", tier: 2, e: "⌚", name: "Smart soat", cost: 40000 },
  { id: "tablet", tier: 3, e: "📱", name: "Planshet", cost: 80000 },
  { id: "laptop", tier: 3, e: "💻", name: "Noutbuk", cost: 150000, note: "Super sovg'a" },
];
// old gift ids kept so earlier claims still show a name
const OLD_GIFTS = { pen: "Zeehn ruchkasi", sticker: "Zeehn daftar va stiker", mouse: "Simsiz sichqoncha", keyboard: "Klaviatura (RGB yoritgichli)" };

// ---------- Dictionary & Translator ----------
// Tarjima manbalari (birinchi sozlangani ishlatiladi):
//   DEEPL_API_KEY  |  GOOGLE_TRANSLATE_KEY  |  AZURE_TRANSLATOR_KEY (+ AZURE_TRANSLATOR_REGION)
//   hech biri bo'lmasa — MyMemory bepul xizmati (cheklangan; MYMEMORY_EMAIL qo'shilsa limit oshadi)
// Inglizcha izoh, talaffuz va audio — Free Dictionary API (dictionaryapi.dev, bepul).
const DICT_DAILY = 80;
const POS_UZ = { noun: "ot", verb: "fe'l", adjective: "sifat", adverb: "ravish", pronoun: "olmosh", preposition: "predlog", conjunction: "bog'lovchi", interjection: "undov", numeral: "son", determiner: "aniqlovchi" };
const cleanQ = (q) => String(q || "").toLowerCase().replace(/[’‘`ʻʼ´]/g, "'").replace(/[^a-z0-9'\- Ѐ-ӿ]/gi, " ").replace(/\s+/g, " ").trim().slice(0, 40);
const tfetch = (u, o = {}) => fetch(u, { ...o, signal: AbortSignal.timeout(7000) });
async function tlog(env, provider, ok, q, note) {
  try { await env.DB.prepare("INSERT INTO lingo_tlog (provider,ok,q,note) VALUES (?,?,?,?)").bind(provider, ok ? 1 : 0, String(q).slice(0, 40), String(note || "").slice(0, 200)).run(); } catch {}
}
const uniqLow = (arr) => { const seen = new Set(); return arr.map((x) => String(x || "").trim()).filter((x) => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; }); };

// Tarjima: kalitli xizmatlar → Google (kalitsiz) → MyMemory. Natija: { text, alts[], pos, src }
async function translate(env, text, from, to) {
  const single = !/\s/.test(text.trim());
  const fix = (t) => { t = String(t || "").trim().replace(/^["'«]+|["'».!]+$/g, ""); return single && t === t.toUpperCase() && t.length > 3 ? t.toLowerCase() : t; };
  const bad = (t) => !t || t.toLowerCase() === text.toLowerCase() || /MYMEMORY WARNING|INVALID|QUERY LENGTH|NO QUERY/i.test(t);
  try {
    if (env.DEEPL_API_KEY) {
      const host = env.DEEPL_API_KEY.endsWith(":fx") ? "api-free.deepl.com" : "api.deepl.com";
      const r = await tfetch(`https://${host}/v2/translate`, { method: "POST", headers: { Authorization: "DeepL-Auth-Key " + env.DEEPL_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ text: [text], source_lang: from.toUpperCase(), target_lang: to.toUpperCase() }) });
      const t = fix((await r.json()).translations?.[0]?.text);
      if (!bad(t)) return { text: t, alts: [], src: "DeepL" };
    }
    if (env.GOOGLE_TRANSLATE_KEY) {
      const r = await tfetch(`https://translation.googleapis.com/language/translate/v2?key=${env.GOOGLE_TRANSLATE_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: text, source: from, target: to, format: "text" }) });
      const t = fix((await r.json()).data?.translations?.[0]?.translatedText);
      if (!bad(t)) return { text: t, alts: [], src: "Google" };
    }
    if (env.AZURE_TRANSLATOR_KEY) {
      const r = await tfetch(`https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=${from}&to=${to}`, { method: "POST", headers: { "Ocp-Apim-Subscription-Key": env.AZURE_TRANSLATOR_KEY, "Ocp-Apim-Subscription-Region": env.AZURE_TRANSLATOR_REGION || "global", "Content-Type": "application/json" }, body: JSON.stringify([{ Text: text }]) });
      const t = fix((await r.json())?.[0]?.translations?.[0]?.text);
      if (!bad(t)) return { text: t, alts: [], src: "Microsoft" };
    }
  } catch (e) {}
  // Google (kalitsiz) — lug'at ma'nolari bilan
  try {
    const r = await tfetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&dt=bd&dj=1&q=${encodeURIComponent(text)}`, { headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 13) ZeehnLingo/1.0", Accept: "application/json" } });
    if (r.ok) {
      const j = await r.json();
      const main = fix((j.sentences || []).map((x) => x.trans || "").join(""));
      const dict = Array.isArray(j.dict) ? j.dict : [];
      const alts = uniqLow(dict.flatMap((d) => (d.entry || []).slice(0, 3).map((e) => e.word))).filter((x) => x.toLowerCase() !== main.toLowerCase()).slice(0, 4);
      if (!bad(main) || alts.length) { await tlog(env, "google", 1, text, main); return { text: bad(main) ? alts[0] : main, alts: bad(main) ? alts.slice(1) : alts, pos: dict[0]?.pos || "", src: "Google Tarjimon" }; }
      await tlog(env, "google", 0, text, "bo'sh javob");
    } else await tlog(env, "google", 0, text, "HTTP " + r.status);
  } catch (e) { await tlog(env, "google", 0, text, String(e && e.message || e)); }
  // MyMemory — eng sifatli moslikni tanlaymiz
  try {
    const u = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}${env.MYMEMORY_EMAIL ? "&de=" + encodeURIComponent(env.MYMEMORY_EMAIL) : ""}`;
    const r = await tfetch(u, { headers: { "User-Agent": "ZeehnLingo/1.0" } });
    if (r.ok) {
      const j = await r.json();
      const cands = [{ t: j.responseData?.translatedText, q: (j.responseData?.match || 0) * 100 }, ...(j.matches || []).map((m) => ({ t: m.translation, q: Number(m.quality) || 0 }))]
        .map((c) => ({ ...c, t: fix(c.t) })).filter((c) => !bad(c.t) && c.t.length <= 60);
      cands.sort((a, b) => b.q - a.q);
      const list = uniqLow(cands.map((c) => c.t));
      if (list.length) { await tlog(env, "mymemory", 1, text, list[0]); return { text: list[0], alts: list.slice(1, 4), src: "MyMemory" }; }
      await tlog(env, "mymemory", 0, text, "mos tarjima yo'q");
    } else await tlog(env, "mymemory", 0, text, "HTTP " + r.status);
  } catch (e) { await tlog(env, "mymemory", 0, text, String(e && e.message || e)); }
  return null;
}
const POS_EN = { noun: "noun", verb: "verb", adjective: "adjective", adverb: "adverb", pronoun: "pronoun", preposition: "preposition", conjunction: "conjunction", interjection: "interjection" };
const HAS_KEYS = (env) => !!(env.DEEPL_API_KEY || env.GOOGLE_TRANSLATE_KEY || env.AZURE_TRANSLATOR_KEY);
const uzJoin = (t) => uniqLow([t.text, ...(t.alts || [])]).slice(0, 4).join(", ");

async function enInfo(word) {
  try {
    const r = await tfetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
    if (!r.ok) return {};
    const j = await r.json();
    if (!Array.isArray(j) || !j.length) return {};
    const meanings = j.flatMap((e) => e.meanings || []);
    const okDef = (d) => d && d.definition && !/^\(|obsolete|archaic|slang|dialect|singlish|vulgar|rare\b/i.test(d.definition);
    let best = null;
    for (const m of meanings) { const d = (m.definitions || []).find(okDef); if (d) { best = { m, d }; break; } }
    if (!best) { const m = meanings[0] || {}; best = { m, d: (m.definitions || [])[0] || {} }; }
    const ex = best.d.example || (best.m.definitions || []).find((d) => okDef(d) && d.example)?.example || "";
    const phs = j.flatMap((e) => e.phonetics || []);
    const ph = phs.find((p) => p.audio && /-us\./.test(p.audio)) || phs.find((p) => p.audio) || {};
    const syn = [...new Set([...(best.m.synonyms || []), ...(best.d.synonyms || [])])].filter((x) => !/\s/.test(x)).slice(0, 5);
    let audio = ph.audio || "";
    if (audio.startsWith("//")) audio = "https:" + audio;
    return { phonetic: j[0].phonetic || ph.text || phs.find((p) => p.text)?.text || "", audio, pos: best.m.partOfSpeech || "", def: best.d.definition || "", example: ex, syn: syn.join(",") };
  } catch (e) { return {}; }
}

const dictOut = (row, extra = {}) => ({
  en: row.en ?? row.word, uz: row.uz, phonetic: row.phonetic || "", audio: row.audio || "",
  pos: row.pos || "", posUz: POS_UZ[row.pos] || row.pos || "", def: row.def || "", example: row.example || "",
  syn: row.syn ? String(row.syn).split(",").filter(Boolean) : [], src: row.src || "", ...extra,
});

async function readBody(req) {
  try { return await req.json(); } catch { return {}; }
}

async function currentUser(req, env) {
  const tok = getCookie(req, "zl");
  if (!tok) return null;
  const ses = await env.DB.prepare("SELECT user_id,expires FROM lingo_sessions WHERE token=?").bind(tok).first();
  if (!ses || ses.expires < Date.now()) return null;
  return env.DB.prepare("SELECT id,name,phone,xp,coins,streak,last_day,avatar,photo_v,ref_code,ref_by,ref_paid,best_streak FROM lingo_users WHERE id=?").bind(ses.user_id).first();
}

async function newSession(env, userId) {
  const tok = randToken();
  await env.DB.prepare("INSERT INTO lingo_sessions (token,user_id,expires) VALUES (?,?,?)")
    .bind(tok, userId, Date.now() + SESSION_DAYS * 86400000).run();
  return cookie(tok, SESSION_DAYS * 86400);
}

// XP, coin va ketma-ket kunlarni yangilash
// Yagona valyuta — coin (lingo_users.xp ustunida saqlanadi; daraja va reyting ham shunga qarab)
async function award(env, user, xp, coins) {
  xp = (xp || 0) + (coins || 0); coins = 0;
  const t = today();
  let streak = user.streak || 0;
  if (user.last_day !== t) streak = user.last_day === addDays(t, -1) ? streak + 1 : 1;
  await env.DB.batch([
    env.DB.prepare("UPDATE lingo_users SET xp=xp+?, coins=coins+?, streak=?, last_day=?, best_streak=MAX(best_streak,?) WHERE id=?").bind(xp, coins, streak, t, streak, user.id),
    env.DB.prepare("INSERT INTO lingo_xp (user_id,day,xp) VALUES (?,?,?) ON CONFLICT(user_id,day) DO UPDATE SET xp=xp+excluded.xp").bind(user.id, t, xp),
  ]);
  try { await ensureLeague(env, user.id); } catch {}
  return streak;
}

// Boshqa foydalanuvchiga coin (ketma-ket kuniga tegmasdan)
async function giveCoins(env, uid, n) {
  const t = today();
  await env.DB.batch([
    env.DB.prepare("UPDATE lingo_users SET xp=xp+? WHERE id=?").bind(n, uid),
    env.DB.prepare("INSERT INTO lingo_xp (user_id,day,xp) VALUES (?,?,?) ON CONFLICT(user_id,day) DO UPDATE SET xp=xp+excluded.xp").bind(uid, t, n),
  ]);
}
const randCode = (n) => { const A = "abcdefghjkmnpqrstuvwxyz23456789"; const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((x) => A[x % A.length]).join(""); };
async function refCode(env, user) {
  if (user.ref_code) return user.ref_code;
  for (let i = 0; i < 5; i++) {
    const c = randCode(6);
    try { const r = await env.DB.prepare("UPDATE lingo_users SET ref_code=? WHERE id=? AND ref_code IS NULL").bind(c, user.id).run(); if (r.meta.changes) return c; } catch {}
    const u = await env.DB.prepare("SELECT ref_code FROM lingo_users WHERE id=?").bind(user.id).first();
    if (u?.ref_code) return u.ref_code;
  }
  return null;
}
const REF_BONUS = 100;
const FIN = "result IN ('win','lose','draw')";


// ---------- Haftalik ligalar ----------
const LEAGUES = [
  { name: "Bronza", e: "🥉" },
  { name: "Kumush", e: "🥈" },
  { name: "Oltin", e: "🥇" },
];
const LG_SIZE = 30, LG_UP = 5, LG_DOWN = 5;
async function ensureLeague(env, uid) {
  const W = weekStart();
  let L = await env.DB.prepare("SELECT * FROM lingo_league WHERE user_id=?").bind(uid).first();
  if (L && L.week === W) return L;
  if (!L) { await env.DB.prepare("INSERT OR IGNORE INTO lingo_league (user_id,tier) VALUES (?,0)").bind(uid).run(); L = { user_id: uid, tier: 0, week: null }; }
  let tier = L.tier || 0, move = null;
  const prevW = addDays(W, -7);
  const last = await env.DB.prepare("SELECT week,tier,grp FROM lingo_lgm WHERE user_id=? AND week=?").bind(uid, prevW).first();
  if (last) {
    const mates = (await env.DB.prepare(
      "SELECT m.user_id, COALESCE((SELECT SUM(x.xp) FROM lingo_xp x WHERE x.user_id=m.user_id AND x.day>=? AND x.day<?),0) s FROM lingo_lgm m WHERE m.week=? AND m.tier=? AND m.grp=? ORDER BY s DESC, m.user_id"
    ).bind(prevW, W, prevW, last.tier, last.grp).all()).results || [];
    const n = mates.length, idx = mates.findIndex((x) => x.user_id === uid), mine = mates[idx]?.s || 0;
    tier = last.tier;
    if (idx >= 0 && idx < LG_UP && n >= 2 && mine > 0 && tier < LEAGUES.length - 1) { tier++; move = "up"; }
    else if (idx >= 0 && n >= 10 && idx >= n - LG_DOWN && tier > 0) { tier--; move = "down"; }
    else move = "stay";
  }
  const g = await env.DB.prepare("SELECT grp, COUNT(*) c FROM lingo_lgm WHERE week=? AND tier=? GROUP BY grp HAVING c<? ORDER BY grp LIMIT 1").bind(W, tier, LG_SIZE).first();
  const grp = g ? g.grp : ((await env.DB.prepare("SELECT COALESCE(MAX(grp),0)+1 n FROM lingo_lgm WHERE week=? AND tier=?").bind(W, tier).first())?.n || 1);
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO lingo_lgm (week,tier,grp,user_id) VALUES (?,?,?,?)").bind(W, tier, grp, uid),
    env.DB.prepare("UPDATE lingo_league SET tier=?, week=?, last_move=?, last_tier=?, seen=? WHERE user_id=?").bind(tier, W, move, last ? last.tier : null, move === "up" || move === "down" ? 0 : 1, uid),
  ]);
  return { user_id: uid, tier, week: W, last_move: move, last_tier: last ? last.tier : null, seen: move === "up" || move === "down" ? 0 : 1 };
}

// ---------- Bugungi so'z kartochkalari ----------
const CARDS_DAY = 20, CARDS_NEW = 5;
const COURSE_ORDER = Object.keys(WORDS);
function exampleFor(key) {
  const w = WORDS[key]; if (!w) return "";
  const l = COURSE.units.flatMap((u) => u.lessons).find((x) => x.id === w.lesson);
  const re = new RegExp("\\b" + w.en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
  const sn = (l?.sentences || []).find(([en]) => re.test(en));
  return sn ? sn[0] : "";
}

// ---------- Nishonlar ----------
const BADGES = [
  { id: "lesson1", e: "🎯", name: "Birinchi qadam", desc: "1 ta dars tugating", m: "lessons", n: 1 },
  { id: "lesson10", e: "📘", name: "Bilimdon", desc: "10 ta dars tugating", m: "lessons", n: 10 },
  { id: "lessonAll", e: "🎓", name: "Kurs bitiruvchisi", desc: "Barcha darslarni tugating", m: "lessons", n: 0 },
  { id: "streak3", e: "🔥", name: "Olov yoqildi", desc: "3 kun ketma-ket o'qing", m: "streak", n: 3 },
  { id: "streak7", e: "⚡", name: "Bir hafta to'xtovsiz", desc: "7 kun ketma-ket o'qing", m: "streak", n: 7 },
  { id: "streak30", e: "🌟", name: "Temir iroda", desc: "30 kun ketma-ket o'qing", m: "streak", n: 30 },
  { id: "words50", e: "🧠", name: "So'z ustasi", desc: "50 ta so'zni yodlang", m: "words", n: 50 },
  { id: "words100", e: "📚", name: "Yurgan lug'at", desc: "100 ta so'zni yodlang", m: "words", n: 100 },
  { id: "win1", e: "⚔️", name: "Birinchi g'alaba", desc: "Oktagonda 1 marta yuting", m: "wins", n: 1 },
  { id: "win10", e: "🥊", name: "Jangchi", desc: "Oktagonda 10 marta yuting", m: "wins", n: 10 },
  { id: "win50", e: "🏆", name: "Oktagon chempioni", desc: "Oktagonda 50 marta yuting", m: "wins", n: 50 },
  { id: "inv1", e: "🤝", name: "Do'stona", desc: "1 ta do'stni taklif qiling", m: "invites", n: 1 },
  { id: "inv5", e: "👥", name: "Jamoa sardori", desc: "5 ta do'stni taklif qiling", m: "invites", n: 5 },
  { id: "coin1000", e: "💰", name: "Boy o'quvchi", desc: "Jami 1000 coin yig'ing", m: "coins", n: 1000 },
];
async function badgeStats(env, user, doneCount, learned) {
  const [w, inv, c] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) n FROM lingo_duels WHERE user_id=? AND result='win'").bind(user.id).first(),
    env.DB.prepare("SELECT COUNT(*) n FROM lingo_users WHERE ref_by=? AND ref_paid=1").bind(user.id).first(),
    env.DB.prepare("SELECT COALESCE(SUM(xp),0) n FROM lingo_xp WHERE user_id=?").bind(user.id).first(),
  ]);
  return { lessons: doneCount, streak: Math.max(user.best_streak || 0, user.streak || 0), words: learned || 0, wins: w?.n || 0, invites: inv?.n || 0, coins: c?.n || 0 };
}
function badgeList(st) {
  return BADGES.map((b) => { const n = b.n || LESSON_IDS.length; const cur = Math.min(n, st[b.m] || 0); return { id: b.id, e: b.e, name: b.name, desc: b.desc, cur, n, done: cur >= n }; });
}

async function state(env, user) {
  const t = today();
  const [done, chests, words, week, todayRow] = await Promise.all([
    env.DB.prepare("SELECT lesson,best,times FROM lingo_done WHERE user_id=?").bind(user.id).all(),
    env.DB.prepare("SELECT unit FROM lingo_chests WHERE user_id=?").bind(user.id).all(),
    env.DB.prepare(
      "SELECT SUM(CASE WHEN box>=? THEN 1 ELSE 0 END) learned, SUM(CASE WHEN box<? THEN 1 ELSE 0 END) learning, SUM(CASE WHEN box<? AND due<=? THEN 1 ELSE 0 END) due FROM lingo_words WHERE user_id=?"
    ).bind(LEARNED_BOX, LEARNED_BOX, LEARNED_BOX, t, user.id).first(),
    env.DB.prepare("SELECT COALESCE(SUM(xp),0) xp FROM lingo_xp WHERE user_id=? AND day>=?").bind(user.id, weekStart()).first(),
    env.DB.prepare("SELECT xp FROM lingo_xp WHERE user_id=? AND day=?").bind(user.id, t).first(),
  ]);
  // Ketma-ket kun uzilgan bo'lsa 0 ko'rsatamiz
  const streak = user.last_day === t || user.last_day === addDays(t, -1) ? user.streak : 0;
  const bst = await badgeStats(env, user, (done.results || []).length, words?.learned);
  return {
    badges: badgeList(bst).filter((b) => b.done).map((b) => b.id),
    user: { id: user.id, name: user.name, phone: user.phone, avatar: user.avatar === "girl" ? "girl" : "boy", photo: photoUrl(user), xp: user.xp, coins: user.coins, streak, today: user.last_day === t },
    tier: tierOf(new Set((done.results || []).map((r) => r.lesson))),
    tiers: LEVELS.map((l) => ({ name: l.name })),
    done: Object.fromEntries((done.results || []).map((r) => [r.lesson, { best: r.best, times: r.times }])),
    chests: (chests.results || []).map((r) => r.unit),
    words: { learned: words?.learned || 0, learning: words?.learning || 0, due: words?.due || 0, total: Object.keys(WORDS).length },
    weekXp: week?.xp || 0,
    todayXp: todayRow?.xp || 0,
  };
}

export async function handleLingo(req, env, url) {
  const path = url.pathname.slice("/api/l/".length);
  const m = req.method;

  if (path === "course" && m === "GET") {
    return json({ ok: true, course: COURSE, tiers: LEVELS }, 200, { "Cache-Control": "public, max-age=300" });
  }

  if (path.startsWith("photo/") && m === "GET") {
    const id = parseInt(path.slice(6), 10);
    const r = id ? await env.DB.prepare("SELECT photo FROM lingo_users WHERE id=?").bind(id).first() : null;
    const mm = r?.photo && /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(r.photo);
    if (!mm) return new Response("not found", { status: 404 });
    const bin = Uint8Array.from(atob(mm[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { "Content-Type": "image/" + mm[1], "Cache-Control": "public, max-age=31536000, immutable" } });
  }

  if (path === "register" && m === "POST") {
    const b = await readBody(req);
    const name = S(b.name, 40);
    const phone = normPhone(b.phone);
    const pass = String(b.password || "");
    if (name.length < 2) return err("Ismingizni kiriting");
    if (phone.length !== 12 || !phone.startsWith("998")) return err("Telefon raqam noto'g'ri");
    if (pass.length < 6) return err("Parol kamida 6 ta belgi bo'lsin");
    const exists = await env.DB.prepare("SELECT id FROM lingo_users WHERE phone=?").bind(phone).first();
    if (exists) return err("Bu raqam ro'yxatdan o'tgan. Kirish tugmasini bosing");
    const avatar = b.avatar === "girl" ? "girl" : "boy";
    const refCodeIn = String(b.ref || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
    const inviter = refCodeIn ? await env.DB.prepare("SELECT id FROM lingo_users WHERE ref_code=?").bind(refCodeIn).first() : null;
    const r = await env.DB.prepare("INSERT INTO lingo_users (name,phone,pass,avatar,ref_by) VALUES (?,?,?,?,?)").bind(name, phone, await hashPassword(pass), avatar, inviter ? inviter.id : null).run();
    const c = await newSession(env, r.meta.last_row_id);
    return json({ ok: true }, 200, { "Set-Cookie": c });
  }

  if (path === "login" && m === "POST") {
    const b = await readBody(req);
    const phone = normPhone(b.phone);
    const u = await env.DB.prepare("SELECT id,pass FROM lingo_users WHERE phone=?").bind(phone).first();
    if (!u || !(await verifyPassword(String(b.password || ""), u.pass))) return err("Telefon yoki parol noto'g'ri", 401);
    const c = await newSession(env, u.id);
    return json({ ok: true }, 200, { "Set-Cookie": c });
  }

  if (path === "logout" && m === "POST") {
    const tok = getCookie(req, "zl");
    if (tok) await env.DB.prepare("DELETE FROM lingo_sessions WHERE token=?").bind(tok).run();
    return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });
  }

  // Tarjima xizmatlari tekshiruvi (faqat belgilangan so'zlar)
  if (path === "dict/selftest" && m === "GET") {
    const out = {};
    for (const [w, f, t] of [["beautiful", "en", "uz"], ["run", "en", "uz"], ["kitob", "uz", "en"]]) out[w] = await translate(env, w, f, t);
    const e = await enInfo("what");
    return json({ ok: true, out, def: e.def, pos: e.pos });
  }

  // Do'st chaqiruvi haqida (kirmasdan ham ko'rinadi)
  if (path === "oktagon/challenge" && m === "GET") {
    const tk = String(url.searchParams.get("t") || "").replace(/[^a-z0-9]/g, "").slice(0, 16);
    const d = tk ? await env.DB.prepare("SELECT d.id,d.user_id,d.score,d.result,d.answers,u.name,u.avatar,u.photo_v FROM lingo_duels d JOIN lingo_users u ON u.id=d.user_id WHERE d.token=?").bind(tk).first() : null;
    if (!d || !d.answers) return err("Chaqiruv topilmadi yoki hali tugatilmagan", 404);
    const me = await currentUser(req, env);
    return json({ ok: true, from: { name: d.name, avatar: d.avatar, photo: photoUrl({ id: d.user_id, photo_v: d.photo_v }) }, score: d.score,
      status: me && me.id === d.user_id ? "own" : d.result === "wait" ? "open" : "done" });
  }

  const user = await currentUser(req, env);
  if (!user) return err("auth", 401);

  // Taklif havolasi va statistikasi
  if (path === "invite" && m === "GET") {
    const code = await refCode(env, user);
    const st = await env.DB.prepare("SELECT COUNT(*) total, COALESCE(SUM(ref_paid),0) paid FROM lingo_users WHERE ref_by=?").bind(user.id).first();
    const list = await env.DB.prepare("SELECT name,avatar,photo_v,id,ref_paid FROM lingo_users WHERE ref_by=? ORDER BY id DESC LIMIT 20").bind(user.id).all();
    return json({ ok: true, code, url: `${url.origin}/lingo/?ref=${code}`, total: st?.total || 0, paid: st?.paid || 0, bonus: REF_BONUS,
      friends: (list.results || []).map((x) => ({ name: x.name, avatar: x.avatar, photo: photoUrl(x), paid: !!x.ref_paid })) });
  }

  // Nishonlar
  if (path === "badges" && m === "GET") {
    const [dn, w] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) n FROM lingo_done WHERE user_id=?").bind(user.id).first(),
      env.DB.prepare("SELECT COUNT(*) n FROM lingo_words WHERE user_id=? AND box>=?").bind(user.id, LEARNED_BOX).first(),
    ]);
    const list = badgeList(await badgeStats(env, user, dn?.n || 0, w?.n || 0));
    return json({ ok: true, list, done: list.filter((b) => b.done).length });
  }

  if (path === "me" && m === "GET") return json({ ok: true, ...(await state(env, user)) });

  // Dars tugatildi
  if (path === "lesson" && m === "POST") {
    const b = await readBody(req);
    const id = S(b.lesson, 10);
    const idx = LESSON_IDS.indexOf(id);
    if (idx < 0) return err("Dars topilmadi");
    const correct = Math.max(0, Math.min(100, parseInt(b.correct, 10) || 0));
    const total = Math.max(1, Math.min(100, parseInt(b.total, 10) || 1));
    const acc = Math.round((correct / total) * 100);
    if (idx > 0) {
      const prev = await env.DB.prepare("SELECT 1 FROM lingo_done WHERE user_id=? AND lesson=?").bind(user.id, LESSON_IDS[idx - 1]).first();
      if (!prev) return err("Avval oldingi darsni tugating");
    }
    const before = await env.DB.prepare("SELECT best FROM lingo_done WHERE user_id=? AND lesson=?").bind(user.id, id).first();
    const first = !before;
    const xp = first ? 10 + (acc === 100 ? 5 : 0) : 3;
    const coins = first ? 5 : 1;
    const t = today();
    const lesson = COURSE.units.flatMap((u) => u.lessons).find((l) => l.id === id);
    const stmts = [
      env.DB.prepare(
        "INSERT INTO lingo_done (user_id,lesson,best) VALUES (?,?,?) ON CONFLICT(user_id,lesson) DO UPDATE SET best=MAX(best,excluded.best), times=times+1"
      ).bind(user.id, id, acc),
    ];
    if (first) {
      for (const [en] of lesson.words) {
        stmts.push(
          env.DB.prepare("INSERT OR IGNORE INTO lingo_words (user_id,word,box,due) VALUES (?,?,1,?)").bind(user.id, en.toLowerCase(), addDays(t, BOX_DAYS[1]))
        );
      }
    }
    await env.DB.batch(stmts);
    let refBonus = 0;
    if (first && user.ref_by && !user.ref_paid) {
      const u = await env.DB.prepare("UPDATE lingo_users SET ref_paid=1 WHERE id=? AND ref_paid=0").bind(user.id).run();
      if (u.meta.changes) { refBonus = REF_BONUS; await giveCoins(env, user.ref_by, REF_BONUS); }
    }
    const streak = await award(env, user, xp + refBonus, coins);
    return json({ ok: true, coins: xp + coins + refBonus, refBonus, acc, first, streak, newWords: first ? lesson.words.length : 0 });
  }

  // Bo'lim sandig'i
  if (path === "chest" && m === "POST") {
    const b = await readBody(req);
    const unit = COURSE.units.find((u) => u.id === S(b.unit, 10));
    if (!unit) return err("Bo'lim topilmadi");
    const ids = unit.lessons.map((l) => l.id);
    const n = await env.DB.prepare(`SELECT COUNT(*) n FROM lingo_done WHERE user_id=? AND lesson IN (${ids.map(() => "?").join(",")})`)
      .bind(user.id, ...ids).first();
    if ((n?.n || 0) < ids.length) return err("Avval bo'limdagi barcha darslarni tugating");
    const r = await env.DB.prepare("INSERT OR IGNORE INTO lingo_chests (user_id,unit) VALUES (?,?)").bind(user.id, unit.id).run();
    if (!r.meta.changes) return err("Sandiq allaqachon ochilgan");
    await award(env, user, 10, 20);
    return json({ ok: true, coins: 30 });
  }


  // ---------- Dictionary ----------
  if (path === "dict/suggest" && m === "GET") {
    const q = cleanQ(url.searchParams.get("q"));
    const dir = url.searchParams.get("dir") === "uz-en" ? "uz-en" : "en-uz";
    if (!q) return json({ ok: true, list: [] });
    const out = [];
    const seen = new Set();
    for (const w of Object.values(WORDS)) {
      const hay = (dir === "en-uz" ? w.en : w.uz).toLowerCase();
      if (hay.startsWith(q) || (q.length > 2 && hay.includes(q))) { out.push({ en: w.en, uz: w.uz, course: true }); seen.add(w.en.toLowerCase()); }
      if (out.length >= 6) break;
    }
    if (out.length < 8) {
      const r = dir === "en-uz"
        ? await env.DB.prepare("SELECT word,uz FROM lingo_dict WHERE word LIKE ? ORDER BY length(word) LIMIT 8").bind(q + "%").all()
        : await env.DB.prepare("SELECT word,uz FROM lingo_dict WHERE uz LIKE ? ORDER BY length(uz) LIMIT 8").bind("%" + q + "%").all();
      for (const x of r.results || []) if (!seen.has(x.word) && out.length < 8) { out.push({ en: x.word, uz: x.uz }); seen.add(x.word); }
    }
    return json({ ok: true, list: out });
  }

  if (path === "dict" && m === "GET") {
    const q = cleanQ(url.searchParams.get("q"));
    const dir = url.searchParams.get("dir") === "uz-en" ? "uz-en" : "en-uz";
    if (!q) return err("So'z yozing");
    const savedSet = async (en) => !!(await env.DB.prepare("SELECT 1 FROM lingo_words WHERE user_id=? AND word=?").bind(user.id, en.toLowerCase()).first());
    let en = q;
    if (dir === "uz-en") {
      const c = Object.values(WORDS).find((w) => w.uz.toLowerCase().split(/[\/,()]/).map((x) => x.trim()).includes(q));
      if (c) en = c.en.toLowerCase();
      else {
        const d = await env.DB.prepare("SELECT word FROM lingo_dict WHERE uz=? OR uz LIKE ? OR uz LIKE ? OR uz LIKE ? LIMIT 1").bind(q, q + ",%", "%, " + q, "%, " + q + ",%").first();
        if (d) en = d.word;
        else {
          const used = await env.DB.prepare("SELECT n FROM lingo_dq WHERE user_id=? AND day=?").bind(user.id, today()).first();
          if ((used?.n || 0) >= DICT_DAILY) return err(`Bugungi qidiruv limiti tugadi (${DICT_DAILY}). Ertaga davom eting!`, 429);
          if (!HAS_KEYS(env)) return json({ ok: true, client: true, dir: "uz-en", q });
          const t = await translate(env, q, "uz", "en");
          if (!t) return err("Tarjima xizmati hozir javob bermadi. Keyinroq urinib ko'ring", 502);
          await env.DB.prepare("INSERT INTO lingo_dq (user_id,day,n) VALUES (?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1").bind(user.id, today()).run();
          en = cleanQ(t.text);
          if (!en) return err("Bu so'zning tarjimasi topilmadi", 404);
        }
      }
    }
    // 1) kurs lug'ati
    if (WORDS[en]) {
      const w = WORDS[en];
      const cache = await env.DB.prepare("SELECT * FROM lingo_dict WHERE word=?").bind(en).first();
      let info = cache;
      if (!info) {
        const e = await enInfo(w.en);
        info = { ...e };
        await env.DB.prepare("INSERT OR REPLACE INTO lingo_dict (word,uz,phonetic,audio,pos,def,example,syn,src) VALUES (?,?,?,?,?,?,?,?,?)")
          .bind(en, w.uz, e.phonetic || "", e.audio || "", e.pos || "", e.def || "", e.example || "", e.syn || "", "Zeehn lug'ati").run();
      }
      return json({ ok: true, result: dictOut({ ...info, word: w.en, uz: w.uz, src: "Zeehn lug'ati" }, { course: true, saved: await savedSet(en) }) });
    }
    // 2) kesh
    const cached = await env.DB.prepare("SELECT * FROM lingo_dict WHERE word=?").bind(en).first();
    if (cached) return json({ ok: true, result: dictOut(cached, { saved: await savedSet(en) }) });
    // 3) tarjima xizmati
    const used = await env.DB.prepare("SELECT n FROM lingo_dq WHERE user_id=? AND day=?").bind(user.id, today()).first();
    if ((used?.n || 0) >= DICT_DAILY) return err(`Bugungi qidiruv limiti tugadi (${DICT_DAILY}). Ertaga davom eting!`, 429);
    // Kalit bo'lmasa, tarjimani foydalanuvchi qurilmasi bajaradi (tarjima xizmatlari server IP'larini bloklaydi)
    if (!HAS_KEYS(env)) return json({ ok: true, client: true, dir: "en-uz", en });
    const [t, e] = await Promise.all([translate(env, en, "en", "uz"), enInfo(en)]);
    if (!t) return err("Tarjima xizmati hozir javob bermadi. Keyinroq urinib ko'ring", 502);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO lingo_dq (user_id,day,n) VALUES (?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1").bind(user.id, today()),
      env.DB.prepare("INSERT OR REPLACE INTO lingo_dict (word,uz,phonetic,audio,pos,def,example,syn,src) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(en, S(uzJoin(t), 120), e.phonetic || "", e.audio || "", e.pos || POS_EN[t.pos] || "", S(e.def, 400), S(e.example, 300), e.syn || "", t.src),
    ]);
    const row = await env.DB.prepare("SELECT * FROM lingo_dict WHERE word=?").bind(en).first();
    return json({ ok: true, result: dictOut(row, { saved: false }) });
  }

  // Qurilmada tarjima qilingan so'zni umumiy keshga saqlash
  if (path === "dict/store" && m === "POST") {
    const b = await readBody(req);
    const en = cleanQ(b.en);
    const uz = S(String(b.uz || "").replace(/[<>]/g, ""), 120);
    if (!en || !uz || en.length > 40 || uz.toLowerCase() === en) return err("Tarjima topilmadi", 404);
    if (WORDS[en]) return err("Kurs so'zi", 400);
    const used = await env.DB.prepare("SELECT n FROM lingo_dq WHERE user_id=? AND day=?").bind(user.id, today()).first();
    if ((used?.n || 0) >= DICT_DAILY) return err(`Bugungi qidiruv limiti tugadi (${DICT_DAILY}). Ertaga davom eting!`, 429);
    const clip = (x, n) => S(String(x || "").replace(/[<>]/g, ""), n);
    const audio = /^https:\/\/[a-z0-9.-]+\/[^\s"']+$/i.test(String(b.audio || "")) ? clip(b.audio, 300) : "";
    const src = ["Google Tarjimon", "MyMemory"].includes(b.src) ? b.src : "Tarjimon";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO lingo_dq (user_id,day,n) VALUES (?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1").bind(user.id, today()),
      env.DB.prepare("INSERT OR REPLACE INTO lingo_dict (word,uz,phonetic,audio,pos,def,example,syn,src) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(en, uz, clip(b.phonetic, 60), audio, clip(b.pos, 20), clip(b.def, 400), clip(b.example, 300), clip(b.syn, 120), src),
    ]);
    const row = await env.DB.prepare("SELECT * FROM lingo_dict WHERE word=?").bind(en).first();
    const saved = !!(await env.DB.prepare("SELECT 1 FROM lingo_words WHERE user_id=? AND word=?").bind(user.id, en).first());
    return json({ ok: true, result: dictOut(row, { saved }) });
  }

  if (path === "dict/save" && m === "POST") {
    const b = await readBody(req);
    const w = cleanQ(b.word);
    if (!WORDS[w]) {
      const d = await env.DB.prepare("SELECT 1 FROM lingo_dict WHERE word=?").bind(w).first();
      if (!d) return err("Avval so'zni qidiring");
    }
    if (b.remove) {
      await env.DB.prepare("DELETE FROM lingo_words WHERE user_id=? AND word=?").bind(user.id, w).run();
      return json({ ok: true, saved: false });
    }
    await env.DB.prepare("INSERT OR IGNORE INTO lingo_words (user_id,word,box,due) VALUES (?,?,1,?)").bind(user.id, w, addDays(today(), 1)).run();
    return json({ ok: true, saved: true });
  }

  // Lug'at
  if (path === "words" && m === "GET") {
    const r = await env.DB.prepare("SELECT w.word,w.box,w.due,d.uz duz FROM lingo_words w LEFT JOIN lingo_dict d ON d.word=w.word WHERE w.user_id=?").bind(user.id).all();
    const t = today();
    const list = (r.results || [])
      .filter((w) => WORDS[w.word] || w.duz)
      .map((w) => ({ ...(WORDS[w.word] || { en: w.word, uz: w.duz, custom: true }), box: w.box, due: w.due <= t && w.box < LEARNED_BOX }));
    return json({ ok: true, words: list, learnedBox: LEARNED_BOX });
  }

  if (path === "review" && m === "GET") {
    const r = await env.DB.prepare("SELECT w.word,w.box,d.uz duz FROM lingo_words w LEFT JOIN lingo_dict d ON d.word=w.word WHERE w.user_id=? AND w.box<? AND w.due<=? ORDER BY w.due, w.box LIMIT 20")
      .bind(user.id, LEARNED_BOX, today()).all();
    return json({ ok: true, cards: (r.results || []).filter((w) => WORDS[w.word] || w.duz).map((w) => ({ ...(WORDS[w.word] || { en: w.word, uz: w.duz }), box: w.box })) });
  }

  if (path === "review" && m === "POST") {
    const b = await readBody(req);
    const res = Array.isArray(b.results) ? b.results.slice(0, 40) : [];
    const t = today();
    const stmts = [];
    let good = 0;
    for (const it of res) {
      const w = S(it.word, 40).toLowerCase();
      if (!w) continue;
      if (it.ok) {
        good++;
        stmts.push(
          env.DB.prepare("UPDATE lingo_words SET box=MIN(box+1,?), due=? WHERE user_id=? AND word=? AND due<=?")
            .bind(LEARNED_BOX, "", user.id, w, t)
        );
      } else {
        stmts.push(env.DB.prepare("UPDATE lingo_words SET box=1, due=? WHERE user_id=? AND word=?").bind(addDays(t, 1), user.id, w));
      }
    }
    // to'g'ri javoblar uchun keyingi sanani box bo'yicha qo'yamiz
    if (stmts.length) {
      await env.DB.batch(stmts);
      await env.DB.batch(
        BOX_DAYS.map((d, box) =>
          env.DB.prepare("UPDATE lingo_words SET due=? WHERE user_id=? AND box=? AND due=''").bind(addDays(t, d || 1), user.id, box)
        )
      );
    }
    const xp = Math.min(good, 20);
    const streak = xp ? await award(env, user, xp, 0) : user.streak;
    return json({ ok: true, coins: xp, good, total: res.length, streak });
  }


  // ---------- Bugungi so'zlar (kartochkalar) ----------
  if (path === "cards" && m === "GET") {
    const t = today();
    const [day, mine, st] = await Promise.all([
      env.DB.prepare("SELECT n, ok FROM lingo_cards_day WHERE user_id=? AND day=?").bind(user.id, t).first(),
      env.DB.prepare("SELECT word, box, due, added FROM lingo_words WHERE user_id=?").bind(user.id).all(),
      env.DB.prepare("SELECT SUM(box>=?) learned, SUM(box<?) learning, SUM(added=?) fresh FROM lingo_words WHERE user_id=?").bind(LEARNED_BOX, LEARNED_BOX, t, user.id).first(),
    ]);
    const done = day?.n || 0, need = Math.max(0, CARDS_DAY - done);
    const rows = mine.results || [];
    const have = new Set(rows.map((r) => r.word));
    const due = rows.filter((r) => r.box < LEARNED_BOX && r.due <= t).sort((a, b) => a.box - b.box || (a.due < b.due ? -1 : 1)).slice(0, need).map((r) => ({ key: r.word, box: r.box, isNew: false }));
    const freshToday = st?.fresh || 0;
    const room = Math.max(0, Math.min(need - due.length, CARDS_NEW - freshToday));
    const fresh = COURSE_ORDER.filter((k) => !have.has(k)).slice(0, room).map((k) => ({ key: k, box: 0, isNew: true }));
    const list = [...due, ...fresh];
    const keys = list.map((c) => c.key);
    const dict = keys.length ? ((await env.DB.prepare(`SELECT * FROM lingo_dict WHERE word IN (${keys.map(() => "?").join(",")})`).bind(...keys).all()).results || []) : [];
    const dm = Object.fromEntries(dict.map((d) => [d.word, d]));
    const cards = list.map((c) => {
      const w = WORDS[c.key], d = dm[c.key] || {};
      const lvl = w ? (COURSE.levels.find((lv) => lv.units.includes(COURSE.units.find((u) => u.lessons.some((l) => l.id === w.lesson))?.id))?.name || "") : "";
      return { key: c.key, en: w ? w.en : c.key, uz: w ? w.uz : (d.uz || ""), phonetic: d.phonetic || "", audio: d.audio || "", example: d.example || exampleFor(c.key), level: lvl, box: c.box, isNew: c.isNew };
    }).filter((c) => c.uz);
    return json({ ok: true, cards, done, goal: CARDS_DAY, good: day?.ok || 0, stats: { learned: st?.learned || 0, learning: st?.learning || 0, fresh: freshToday } });
  }

  if (path === "cards/answer" && m === "POST") {
    const b = await readBody(req);
    const key = S(b.key, 40).toLowerCase(), ok = !!b.ok, t = today();
    if (!key) return err("So'z yo'q");
    const day = await env.DB.prepare("SELECT n FROM lingo_cards_day WHERE user_id=? AND day=?").bind(user.id, t).first();
    if ((day?.n || 0) >= CARDS_DAY) return err("Bugungi 20 ta so'z tugadi. Ertaga davom etamiz!");
    const row = await env.DB.prepare("SELECT box FROM lingo_words WHERE user_id=? AND word=?").bind(user.id, key).first();
    const stmts = [];
    if (!row) {
      if (!WORDS[key]) { const d = await env.DB.prepare("SELECT 1 FROM lingo_dict WHERE word=?").bind(key).first(); if (!d) return err("So'z topilmadi", 404); }
      const box = ok ? 2 : 1;
      stmts.push(env.DB.prepare("INSERT INTO lingo_words (user_id,word,box,due,added) VALUES (?,?,?,?,?)").bind(user.id, key, box, addDays(t, BOX_DAYS[box]), t));
    } else {
      const box = ok ? Math.min(row.box + 1, LEARNED_BOX) : 1;
      stmts.push(env.DB.prepare("UPDATE lingo_words SET box=?, due=? WHERE user_id=? AND word=?").bind(box, addDays(t, BOX_DAYS[box] || 1), user.id, key));
    }
    stmts.push(env.DB.prepare("INSERT INTO lingo_cards_day (user_id,day,n,ok) VALUES (?,?,1,?) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1, ok=ok+excluded.ok").bind(user.id, t, ok ? 1 : 0));
    await env.DB.batch(stmts);
    if (ok) await award(env, user, 1, 0);
    return json({ ok: true, done: (day?.n || 0) + 1, goal: CARDS_DAY, coins: ok ? 1 : 0 });
  }

  // ---------- Haftalik liga ----------
  if (path === "league" && m === "GET") {
    const L = await ensureLeague(env, user.id);
    const W = weekStart();
    const g = await env.DB.prepare("SELECT grp FROM lingo_lgm WHERE week=? AND user_id=?").bind(W, user.id).first();
    const rows = (await env.DB.prepare(
      "SELECT u.id,u.name,u.avatar,u.photo_v, COALESCE((SELECT SUM(x.xp) FROM lingo_xp x WHERE x.user_id=u.id AND x.day>=?),0) s FROM lingo_lgm m JOIN lingo_users u ON u.id=m.user_id WHERE m.week=? AND m.tier=? AND m.grp=? ORDER BY s DESC, u.id"
    ).bind(W, W, L.tier, g?.grp || 1).all()).results || [];
    const list = rows.map((x, i) => ({ place: i + 1, name: x.name, avatar: x.avatar, photo: photoUrl(x), coins: x.s, me: x.id === user.id }));
    const me = list.find((x) => x.me) || { place: list.length + 1, coins: 0 };
    const above = await env.DB.prepare("SELECT COUNT(*) n FROM (SELECT user_id,SUM(xp) s FROM lingo_xp WHERE day>=? GROUP BY user_id HAVING s>?)").bind(W, me.coins || 0).first();
    const n = list.length;
    const result = !L.seen && (L.last_move === "up" || L.last_move === "down") ? { move: L.last_move, from: LEAGUES[L.last_tier]?.name, to: LEAGUES[L.tier].name } : null;
    if (result) await env.DB.prepare("UPDATE lingo_league SET seen=1 WHERE user_id=?").bind(user.id).run();
    const daysLeft = 7 - ((nowTz().getUTCDay() + 6) % 7);
    return json({ ok: true, tier: L.tier, leagues: LEAGUES, list, place: me.place, size: n, overall: (above?.n || 0) + 1, daysLeft,
      up: L.tier < LEAGUES.length - 1 ? Math.min(LG_UP, n) : 0, down: L.tier > 0 && n >= 10 ? LG_DOWN : 0, result });
  }

  // Haftalik reyting
  if (path === "rating" && m === "GET") {
    const ws = weekStart();
    const r = await env.DB.prepare(
      "SELECT u.id,u.name,u.avatar,u.photo_v,SUM(x.xp) xp FROM lingo_xp x JOIN lingo_users u ON u.id=x.user_id WHERE x.day>=? GROUP BY u.id ORDER BY xp DESC, u.id LIMIT 50"
    ).bind(ws).all();
    const list = (r.results || []).map((x, i) => ({ place: i + 1, name: x.name, avatar: x.avatar, photo: photoUrl(x), xp: x.xp, me: x.id === user.id }));
    let me = list.find((x) => x.me) || null;
    if (!me) {
      const mine = await env.DB.prepare("SELECT COALESCE(SUM(xp),0) xp FROM lingo_xp WHERE user_id=? AND day>=?").bind(user.id, ws).first();
      const above = await env.DB.prepare(
        "SELECT COUNT(*) n FROM (SELECT user_id,SUM(xp) s FROM lingo_xp WHERE day>=? GROUP BY user_id HAVING s>?)"
      ).bind(ws, mine?.xp || 0).first();
      me = { place: (above?.n || 0) + 1, name: user.name, avatar: user.avatar, photo: photoUrl(user), xp: mine?.xp || 0, me: true };
    }
    const daysLeft = 7 - ((nowTz().getUTCDay() + 6) % 7);
    return json({ ok: true, list, me, daysLeft });
  }

  // AI yordamchi
  if (path === "ai" && m === "POST") {
    if (!env.ANTHROPIC_API_KEY && !env.AI) return json({ ok: false, error: "AI yordamchi hali ulanmagan. Tez orada ishga tushadi!" }, 503);
    const t = today();
    const b = await readBody(req);
    const live = b.mode === "video";
    const cap = live ? AI_DAILY_LIVE : AI_DAILY;
    const used = await env.DB.prepare("SELECT n FROM lingo_ai WHERE user_id=? AND day=?").bind(user.id, t).first();
    if ((used?.n || 0) >= cap) return err(`Bugungi limit tugadi (${cap} ta). Ertaga yana gaplashamiz!`, 429);
    const msgs = (Array.isArray(b.messages) ? b.messages : [])
      .slice(live ? -14 : -10)
      .map((x) => ({ role: x.role === "assistant" ? "assistant" : "user", content: S(x.content, 1000) }))
      .filter((x) => x.content);
    if (!msgs.length || msgs[msgs.length - 1].role !== "user") return err("Savol yozing");
    while (msgs.length && msgs[0].role !== "user") msgs.shift();
    const lvl = ["A1", "A2", "B1", "B2", "C1"].includes(b.level) ? b.level : "A2";
    const LVL_STYLE = {
      A1: "very simple words and present tense only, max 8 words per sentence",
      A2: "simple everyday words, short sentences",
      B1: "natural everyday English, some phrasal verbs",
      B2: "natural fluent English with idioms now and then",
      C1: "rich, natural English like a native speaker",
    };
    const system = live
      ? `You are Sardor, a friendly young male English teacher at Zeehn Innovation Academy in Uzbekistan, talking face to face on a live video call with a learner (level ${lvl}). ` +
        `Speak like a real person on a call: warm, curious, a little humour. Use ${LVL_STYLE[lvl]}. ` +
        "Reply in 1–3 short spoken sentences and usually end with one short question so the learner keeps talking. React to what they actually said. " +
        (b.topic ? "Conversation topic: " + S(b.topic, 60) + ". " : "") +
        "If the learner's last message had a clear grammar or word mistake, add one final line starting with 'Tip:' that gives the corrected sentence and a very short explanation in Uzbek (Latin script). Never more than one Tip. " +
        "If the learner writes in Uzbek or says they don't understand, explain briefly in Uzbek, then continue in English. No markdown, no emojis, no lists."
      : b.mode === "voice"
      ? "You are a friendly English conversation partner on the Zeehn Lingo app for A1–A2 learners from Uzbekistan. " +
        "Reply in simple, natural English: 1–2 short sentences, then ask a short question to keep the conversation going. " +
        (b.topic ? "Conversation topic: " + S(b.topic, 60) + ". " : "") +
        "If the learner's last sentence had a grammar or word mistake, add one final line starting with 'Tip:' that explains the correction briefly in Uzbek (Latin script). No markdown, no emojis."
      : "Sen Zeehn Lingo platformasidagi ingliz tili o'qituvchisisan. O'quvchilar o'zbek tilida so'zlashadi va A1–A2 darajada. " +
        "Har doim o'zbek tilida (lotin yozuvida), qisqa va sodda javob ber: qoida, 1–2 misol (inglizcha + o'zbekcha tarjima). " +
        "So'ralsa, kichik mashq ber va javobni tekshir. Ingliz tili va o'qishdan boshqa mavzularda muloyimlik bilan darsga qaytar.";
    let text = "";
    if (env.ANTHROPIC_API_KEY) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: env.AI_MODEL || "claude-haiku-5-5", max_tokens: live ? 300 : 500, system, messages: msgs }),
      }).catch(() => null);
      if (r && r.ok) {
        const data = await r.json();
        text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
      }
    }
    // Kalit bo'lmasa yoki javob kelmasa — Cloudflare Workers AI
    if (!text && env.AI) {
      try {
        const out = await env.AI.run(env.CF_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
          messages: [{ role: "system", content: system }, ...msgs],
          max_tokens: live ? 260 : 500,
          temperature: 0.7,
        });
        text = String(out?.response || "").replace(/\*\*/g, "").trim();
      } catch {}
    }
    if (!text) return err("AI hozir javob bera olmadi. Birozdan keyin urinib ko'ring", 502);
    await env.DB.prepare("INSERT INTO lingo_ai (user_id,day,n) VALUES (?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET n=n+1").bind(user.id, t).run();
    return json({ ok: true, text, left: cap - (used?.n || 0) - 1 });
  }

  // Statistika
  if (path === "stats" && m === "GET") {
    const t = today(), from = addDays(t, -13);
    const [days, agg, words, total] = await Promise.all([
      env.DB.prepare("SELECT day,xp FROM lingo_xp WHERE user_id=? AND day>=? ORDER BY day").bind(user.id, from).all(),
      env.DB.prepare("SELECT COUNT(*) n, COALESCE(AVG(best),0) acc, COALESCE(SUM(times),0) runs FROM lingo_done WHERE user_id=?").bind(user.id).first(),
      env.DB.prepare("SELECT SUM(CASE WHEN box>=? THEN 1 ELSE 0 END) learned, COUNT(*) seen FROM lingo_words WHERE user_id=?").bind(LEARNED_BOX, user.id).first(),
      env.DB.prepare("SELECT COUNT(*) d FROM lingo_xp WHERE user_id=? AND xp>0").bind(user.id).first(),
    ]);
    const map = Object.fromEntries((days.results || []).map((r) => [r.day, r.xp]));
    const series = Array.from({ length: 14 }, (_, i) => { const d = addDays(from, i); return { day: d, xp: map[d] || 0 }; });
    return json({ ok: true, series, lessons: agg?.n || 0, runs: agg?.runs || 0, acc: Math.round(agg?.acc || 0), learned: words?.learned || 0, seen: words?.seen || 0, activeDays: total?.d || 0, todayXp: map[t] || 0 });
  }

  // ---------- Oktagon ----------
  if (path === "oktagon" && m === "GET") {
    const ws = weekStart(), t = today();
    const [mine, top, recent, todayN] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) games, COALESCE(SUM(result='win'),0) wins, COALESCE(SUM(coins),0) coins, COALESCE(SUM(score),0) pts FROM lingo_duels WHERE user_id=? AND week=? AND result IN ('win','lose','draw')").bind(user.id, ws).first(),
      env.DB.prepare("SELECT u.id,u.name,u.avatar,u.photo_v,COUNT(*) games,SUM(d.result='win') wins,SUM(d.score) pts FROM lingo_duels d JOIN lingo_users u ON u.id=d.user_id WHERE d.week=? AND d.result IN ('win','lose','draw') GROUP BY u.id ORDER BY wins DESC, pts DESC, u.id LIMIT 20").bind(ws).all(),
      env.DB.prepare("SELECT d.score,d.opp_score,d.result,d.coins,d.created_at,u.name opp_name FROM lingo_duels d LEFT JOIN lingo_users u ON u.id=d.opp_user WHERE d.user_id=? AND d.result IN ('win','lose','draw') ORDER BY d.id DESC LIMIT 5").bind(user.id).all(),
      env.DB.prepare("SELECT COUNT(*) n FROM lingo_duels WHERE user_id=? AND day=? AND result IN ('win','lose','draw')").bind(user.id, t).first(),
    ]);
    const list = (top.results || []).map((x, i) => ({ place: i + 1, name: x.name, avatar: x.avatar, photo: photoUrl(x), games: x.games, wins: x.wins, title: x.wins ? TITLES[i] || null : null, me: x.id === user.id }));
    let place = list.find((x) => x.me)?.place || null;
    if (!place && mine.games) {
      const above = await env.DB.prepare("SELECT COUNT(*) n FROM (SELECT user_id,SUM(result='win') w,SUM(score) p FROM lingo_duels WHERE week=? AND result IN ('win','lose','draw') GROUP BY user_id HAVING w>? OR (w=? AND p>?))").bind(ws, mine.wins, mine.wins, mine.pts).first();
      place = (above?.n || 0) + 1;
    }
    const daysLeft = 7 - ((nowTz().getUTCDay() + 6) % 7);
    const ch = await env.DB.prepare("SELECT d.token,d.score,d.opp_score,d.result,u.name opp_name FROM lingo_duels d LEFT JOIN lingo_users u ON u.id=d.opp_user WHERE d.user_id=? AND d.token IS NOT NULL AND d.answers IS NOT NULL ORDER BY d.id DESC LIMIT 5").bind(user.id).all();
    return json({ ok: true, week: { games: mine.games, wins: mine.wins, coins: mine.coins, place }, list, daysLeft,
      challenges: (ch.results || []).map((c) => ({ ...c, url: `${url.origin}/lingo/?duel=${c.token}` })),
      recent: (recent.results || []).map((r) => ({ ...r, opp_name: r.opp_name || "Zeehn bot" })),
      today: { played: todayN?.n || 0, coinGames: DUEL_COIN_DAILY }, prize: DUEL_COINS, questions: DUEL_Q, seconds: DUEL_MS / 1000 });
  }

  if (path === "oktagon/start" && m === "POST") {
    const sb = await readBody(req);
    const done = await env.DB.prepare("SELECT lesson FROM lingo_done WHERE user_id=?").bind(user.id).all();
    const doneIds = new Set((done.results || []).map((r) => r.lesson));
    const level = tierOf(doneIds).index;
    // Do'stni chaqirish: avval o'zi o'ynaydi, keyin havolani yuboradi
    if (sb.challenge) {
      const qs = duelQuestions(doneIds), token = randCode(8);
      const r = await env.DB.prepare("INSERT INTO lingo_duels (user_id,day,week,qs,opp_ans,token) VALUES (?,?,?,?,?,?)")
        .bind(user.id, today(), weekStart(), JSON.stringify(qs), "[]", token).run();
      return json({ ok: true, id: r.meta.last_row_id, challenge: true, rival: { name: "Do'stingiz", pending: true },
        questions: qs.map((q) => ({ q: q.q, dir: q.dir, opts: q.opts, answer: q.answer })), opp: [], seconds: DUEL_MS / 1000 });
    }
    // Do'st chaqiruvini qabul qilish
    if (sb.token) {
      const tk = String(sb.token).replace(/[^a-z0-9]/g, "").slice(0, 16);
      const c = await env.DB.prepare("SELECT d.*,u.name,u.avatar,u.photo_v FROM lingo_duels d JOIN lingo_users u ON u.id=d.user_id WHERE d.token=?").bind(tk).first();
      if (!c || !c.answers) return err("Chaqiruv topilmadi", 404);
      if (c.user_id === user.id) return err("Bu o'zingizning chaqiruvingiz — havolani do'stingizga yuboring");
      if (c.result !== "wait") return err("Bu chaqiruv allaqachon qabul qilingan");
      const r = await env.DB.prepare("INSERT INTO lingo_duels (user_id,day,week,opp_user,opp_duel,qs,opp_ans) VALUES (?,?,?,?,?,?,?)")
        .bind(user.id, today(), weekStart(), c.user_id, c.id, c.qs, c.answers).run();
      const qs = JSON.parse(c.qs);
      return json({ ok: true, id: r.meta.last_row_id, friend: true, rival: { name: c.name, avatar: c.avatar, photo: photoUrl({ id: c.user_id, photo_v: c.photo_v }), bot: false },
        questions: qs.map((q) => ({ q: q.q, dir: q.dir, opts: q.opts, answer: q.answer })), opp: JSON.parse(c.answers), seconds: DUEL_MS / 1000 });
    }
    // Raqib: boshqa o'quvchining yaqindagi haqiqiy o'yini (bir xil savollar, uning javoblari va vaqti)
    const opp = await env.DB.prepare(
      "SELECT d.id,d.user_id,d.qs,d.answers,u.name,u.avatar,u.photo_v FROM lingo_duels d JOIN lingo_users u ON u.id=d.user_id WHERE d.user_id<>? AND d.result IN ('win','lose','draw') AND d.answers IS NOT NULL AND d.created_at>=datetime('now','+5 hours','-21 days') ORDER BY RANDOM() LIMIT 1"
    ).bind(user.id).first();
    let qs, oppAns, oppUser = null, oppDuel = null, rival;
    if (opp) {
      qs = JSON.parse(opp.qs); oppAns = JSON.parse(opp.answers); oppUser = opp.user_id; oppDuel = opp.id;
      rival = { name: opp.name, avatar: opp.avatar, photo: photoUrl({ id: opp.user_id, photo_v: opp.photo_v }), bot: false };
    } else {
      qs = duelQuestions(doneIds); oppAns = botAnswers(level);
      rival = { name: "Zeehn bot", bot: true };
    }
    const r = await env.DB.prepare("INSERT INTO lingo_duels (user_id,day,week,opp_user,opp_duel,qs,opp_ans) VALUES (?,?,?,?,?,?,?)")
      .bind(user.id, today(), weekStart(), oppUser, oppDuel, JSON.stringify(qs), JSON.stringify(oppAns)).run();
    return json({ ok: true, id: r.meta.last_row_id, rival, questions: qs.map((q) => ({ q: q.q, dir: q.dir, opts: q.opts, answer: q.answer })), opp: oppAns, seconds: DUEL_MS / 1000 });
  }

  if (path === "oktagon/finish" && m === "POST") {
    const b = await readBody(req);
    const d = await env.DB.prepare("SELECT * FROM lingo_duels WHERE id=? AND user_id=?").bind(parseInt(b.id, 10) || 0, user.id).first();
    if (!d) return err("O'yin topilmadi", 404);
    if (d.result) return err("O'yin allaqachon tugagan");
    const qs = JSON.parse(d.qs), oppAns = JSON.parse(d.opp_ans);
    const given = Array.isArray(b.answers) ? b.answers : [];
    const ans = qs.map((q, i) => {
      const g = given[i] || {};
      const ms = Math.max(300, Math.min(DUEL_MS, parseInt(g.ms, 10) || DUEL_MS));
      return { c: g.a != null && String(g.a) === q.answer ? 1 : 0, ms };
    });
    // Chaqiruv yaratuvchisi: natija do'sti o'ynaguncha kutadi
    if (d.token && !d.opp_user) {
      const score = duelScore(ans);
      await env.DB.prepare("UPDATE lingo_duels SET answers=?,score=?,result='wait' WHERE id=?").bind(JSON.stringify(ans), score, d.id).run();
      return json({ ok: true, challenge: true, token: d.token, url: `${url.origin}/lingo/?duel=${d.token}`, score, correct: ans.filter((a) => a.c).length, coins: 0 });
    }
    const score = duelScore(ans), oppScore = duelScore(oppAns);
    const result = score > oppScore ? "win" : score < oppScore ? "lose" : "draw";
    if (d.opp_duel) {
      const inv = { win: "lose", lose: "win", draw: "draw" }[result];
      const cu = await env.DB.prepare("UPDATE lingo_duels SET opp_user=?,opp_score=?,result=?,coins=? WHERE id=? AND result='wait' AND token IS NOT NULL")
        .bind(user.id, score, inv, DUEL_COINS[inv], d.opp_duel).run();
      if (cu.meta.changes) await giveCoins(env, d.opp_user, DUEL_COINS[inv]);
    }
    const played = await env.DB.prepare("SELECT COUNT(*) n FROM lingo_duels WHERE user_id=? AND day=? AND result IN ('win','lose','draw')").bind(user.id, today()).first();
    const coins = (played?.n || 0) < DUEL_COIN_DAILY ? DUEL_COINS[result] : 0;
    await env.DB.prepare("UPDATE lingo_duels SET answers=?,score=?,opp_score=?,result=?,coins=? WHERE id=?")
      .bind(JSON.stringify(ans), score, oppScore, result, coins, d.id).run();
    const streak = coins ? await award(env, user, coins, 0) : user.streak;
    return json({ ok: true, result, score, oppScore, correct: ans.filter((a) => a.c).length, oppCorrect: oppAns.filter((a) => a.c).length, coins, streak });
  }

  // ---------- Sovg'alar ----------
  if (path === "gifts" && m === "GET") {
    const c = await env.DB.prepare("SELECT id,gift,cost,status,created_at FROM lingo_claims WHERE user_id=? ORDER BY id DESC LIMIT 20").bind(user.id).all();
    const byId = Object.fromEntries(GIFTS.map((g) => [g.id, g]));
    return json({ ok: true, coins: user.xp, gifts: GIFTS, claims: (c.results || []).map((x) => ({ ...x, name: byId[x.gift]?.name || OLD_GIFTS[x.gift] || x.gift, e: byId[x.gift]?.e || "🎁" })) });
  }

  if (path === "gifts/claim" && m === "POST") {
    const b = await readBody(req);
    const g = GIFTS.find((x) => x.id === b.id);
    if (!g) return err("Sovg'a topilmadi", 404);
    const pend = await env.DB.prepare("SELECT COUNT(*) n FROM lingo_claims WHERE user_id=? AND gift=? AND status='new'").bind(user.id, g.id).first();
    if (pend?.n) return err("Bu sovg'a uchun so'rovingiz allaqachon bor — akademiyadan olib keting");
    const u = await env.DB.prepare("UPDATE lingo_users SET xp=xp-? WHERE id=? AND xp>=?").bind(g.cost, user.id, g.cost).run();
    if (!u.meta.changes) return err(`Coin yetmaydi: kerak ${g.cost}, sizda ${user.xp}`);
    await env.DB.prepare("INSERT INTO lingo_claims (user_id,gift,cost) VALUES (?,?,?)").bind(user.id, g.id, g.cost).run();
    return json({ ok: true, coins: user.xp - g.cost });
  }

  // Mashq (tezkor test va h.k.) natijasi
  if (path === "practice" && m === "POST") {
    const b = await readBody(req);
    const correct = Math.max(0, Math.min(30, parseInt(b.correct, 10) || 0));
    const xp = Math.min(5, Math.ceil(correct / 2));
    const streak = xp ? await award(env, user, xp, 0) : user.streak;
    return json({ ok: true, coins: xp, streak });
  }

  // Bildirishnomalar: shaxsiy xabarlar (do'stlar, bellashuvlar, sovg'alar)
  if (path === "notifications" && m === "GET") {
    const [fr, ch, cl] = await Promise.all([
      env.DB.prepare("SELECT name,ref_paid,created_at FROM lingo_users WHERE ref_by=? ORDER BY id DESC LIMIT 15").bind(user.id).all(),
      env.DB.prepare("SELECT d.score,d.opp_score,d.result,d.coins,d.created_at,u.name FROM lingo_duels d LEFT JOIN lingo_users u ON u.id=d.opp_user WHERE d.user_id=? AND d.token IS NOT NULL AND d.result IN ('win','lose','draw') ORDER BY d.id DESC LIMIT 15").bind(user.id).all(),
      env.DB.prepare("SELECT gift,cost,status,created_at FROM lingo_claims WHERE user_id=? ORDER BY id DESC LIMIT 10").bind(user.id).all(),
    ]);
    const gname = { ...OLD_GIFTS, ...Object.fromEntries(GIFTS.map((g) => [g.id, g.name])) };
    const items = [];
    for (const f of fr.results || []) items.push({ t: f.created_at, e: "🤝", title: f.ref_paid ? `${f.name} birinchi darsini tugatdi` : `${f.name} havolangiz orqali qo'shildi`, text: f.ref_paid ? `Sizga +${REF_BONUS} coin berildi` : `U birinchi darsni tugatsa, ikkalangizga +${REF_BONUS} coin` });
    const rs = { win: "Siz yutdingiz! 🏆", lose: "Bu safar do'stingiz yutdi", draw: "Durrang 🤝" };
    for (const c of ch.results || []) items.push({ t: c.created_at, e: "⚔️", title: `${c.name || "Do'stingiz"} chaqiruvingizni qabul qildi`, text: `${rs[c.result]} · ${c.score} : ${c.opp_score} · +${c.coins} coin` });
    for (const c of cl.results || []) items.push({ t: c.created_at, e: "🎁", title: `${gname[c.gift] || "Sovg'a"} — ${c.status === "done" ? "berildi" : c.status === "cancel" ? "bekor qilindi" : "so'rov qabul qilindi"}`, text: c.status === "new" ? "Sovg'ani akademiyadan olib ketishingiz mumkin" : `${c.cost} coin` });
    items.sort((x, y) => (x.t < y.t ? 1 : -1));
    return json({ ok: true, items: items.slice(0, 30) });
  }

  // Hisobni butunlay o'chirish (parol bilan tasdiqlanadi)
  if (path === "account/delete" && m === "POST") {
    const b = await readBody(req);
    const row = await env.DB.prepare("SELECT pass FROM lingo_users WHERE id=?").bind(user.id).first();
    if (!row || !(await verifyPassword(String(b.password || ""), row.pass))) return err("Parol noto'g'ri");
    const id = user.id;
    await env.DB.batch([
      ...["lingo_sessions", "lingo_done", "lingo_chests", "lingo_words", "lingo_xp", "lingo_ai", "lingo_dq", "lingo_duels", "lingo_claims"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id=?`).bind(id)),
      env.DB.prepare("UPDATE lingo_users SET ref_by=NULL WHERE ref_by=?").bind(id),
      env.DB.prepare("DELETE FROM lingo_users WHERE id=?").bind(id),
    ]);
    return json({ ok: true }, 200, { "Set-Cookie": "zl=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax" });
  }

  if (path === "password" && m === "POST") {
    const b = await readBody(req);
    const np = String(b.new || "");
    if (np.length < 6) return err("Yangi parol kamida 6 ta belgi bo'lsin");
    const row = await env.DB.prepare("SELECT pass FROM lingo_users WHERE id=?").bind(user.id).first();
    if (!row || !(await verifyPassword(String(b.old || ""), row.pass))) return err("Joriy parol noto'g'ri");
    const tok = getCookie(req, "zl");
    await env.DB.batch([
      env.DB.prepare("UPDATE lingo_users SET pass=? WHERE id=?").bind(await hashPassword(np), user.id),
      env.DB.prepare("DELETE FROM lingo_sessions WHERE user_id=? AND token<>?").bind(user.id, tok || ""),
    ]);
    return json({ ok: true });
  }

  if (path === "photo" && m === "POST") {
    const b = await readBody(req);
    if (b.remove) {
      await env.DB.prepare("UPDATE lingo_users SET photo=NULL, photo_v=0 WHERE id=?").bind(user.id).run();
      return json({ ok: true, photo: null });
    }
    const data = String(b.data || "");
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) return err("Rasm formati noto'g'ri");
    if (data.length > 400000) return err("Rasm juda katta");
    await env.DB.prepare("UPDATE lingo_users SET photo=?, photo_v=photo_v+1 WHERE id=?").bind(data, user.id).run();
    const u = await env.DB.prepare("SELECT id,photo_v FROM lingo_users WHERE id=?").bind(user.id).first();
    return json({ ok: true, photo: photoUrl(u) });
  }

  if (path === "profile" && m === "POST") {
    const b = await readBody(req);
    if (b.avatar !== undefined) {
      await env.DB.prepare("UPDATE lingo_users SET avatar=? WHERE id=?").bind(b.avatar === "girl" ? "girl" : "boy", user.id).run();
    }
    if (b.name !== undefined) {
      const name = S(b.name, 40);
      if (name.length < 2) return err("Ismingizni kiriting");
      await env.DB.prepare("UPDATE lingo_users SET name=? WHERE id=?").bind(name, user.id).run();
    }
    return json({ ok: true });
  }

  return err("not_found", 404);
}
