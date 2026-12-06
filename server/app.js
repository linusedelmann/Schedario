// Recap-Server – Konten, Karten-Abgleich, Claude-Guthaben und Erinnerungen. Läuft im Durable Object „Store“.
// Keine Cloudflare-Importe: lässt sich mit MemDb auch in Node testen.
import { makeVapid, sendPush, vapidJwt, b64u } from './webpush.js';
import { costMicro } from './price.js';
import { LANG_LIST, BUILTIN, LANG_MODEL, LANG_MAX_TOKENS, langPrompt, extractJson, cleanProfile } from './langs.js';
import { TTS_PER_DAY } from './tts.js';
import { CHECK_MODEL, CHECK_MAX_TOKENS, CHECK_PER_DAY, CHECK_RESERVE, cleanCheck, checkKey, checkPrompt, normAnswer } from './check.js';

export const VERSION = '2';
export const OWNER = 'owner';
const DOC = /^(meta|deck:[A-Za-z0-9_-]{1,64})$/;
const GONE_DAYS = 120;
const ID_ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789';     // ohne l, o, 0, 1
const CODE_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // ohne I, O, 0, 1
const CODE_MIN = 15;
const LANG_LOCK_MIN = 6;          // so lange gilt ein Profil als „wird gerade erstellt“
const LANG_PER_DAY = 10;          // neue Sprachprofile pro Tag (alle Gäste zusammen)
const LANG_RESERVE = 400000;      // µ$, die im Monatsbudget frei sein müssen, bevor ein Gast ein Profil erstellen lässt

/* ---------- Speicher-Adapter (synchron). Karten gehören immer einem Konto u. ---------- */
const clone = (x) => JSON.parse(JSON.stringify(x));
export class MemDb {
  constructor() { this.docs = new Map(); this.kv = new Map(); this.n = 0; }
  id(u, key) { return u + '\u0000' + key; }
  get(u, key) { const d = this.docs.get(this.id(u, key)); return d ? clone(d) : null; }
  put(u, key, t, v, del) { const seq = ++this.n; this.docs.set(this.id(u, key), { u, key, t, seq, v: del ? null : v, del: !!del }); return seq; }
  since(u, seq) { return [...this.docs.values()].filter(d => d.u === u && d.seq > seq).sort((a, b) => a.seq - b.seq).map(clone); }
  count(u) { return [...this.docs.values()].filter(d => d.u === u && !d.del).length; }
  clear(u) { for (const [k, d] of this.docs) if (d.u === u) this.docs.delete(k); }
  seq() { return this.n; }
  kvGet(k) { return this.kv.has(k) ? JSON.parse(this.kv.get(k)) : null; }
  kvPut(k, v) { this.kv.set(k, JSON.stringify(v)); }
  kvDel(k) { this.kv.delete(k); }
  kvList(prefix) { return [...this.kv.keys()].filter(k => k.indexOf(prefix) === 0).sort().map(k => [k, JSON.parse(this.kv.get(k))]); }
}
export class SqlDb {
  constructor(sql) {
    this.sql = sql;
    sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS udocs (u TEXT NOT NULL, key TEXT NOT NULL, t INTEGER, seq INTEGER, v TEXT, del INTEGER, PRIMARY KEY (u, key))');
    sql.exec('CREATE INDEX IF NOT EXISTS udocs_seq ON udocs (u, seq)');
    // Version 1 kannte nur ein Konto: Was dort liegt, gehört dir (Besitzer)
    if (sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'docs'").toArray().length) {
      sql.exec('INSERT OR IGNORE INTO udocs (u, key, t, seq, v, del) SELECT ?, key, t, seq, v, del FROM docs', OWNER);
      sql.exec('DROP TABLE docs');
    }
    ['sub', 'prefs', 'plan', 'lastSent'].forEach(k => {
      const v = this.kvGet(k);
      if (v !== null) { this.kvPut('u:' + OWNER + ':' + k, v); this.kvDel(k); }
    });
  }
  row(r) { return r ? { u: r.u, key: r.key, t: r.t, seq: r.seq, v: r.v ? JSON.parse(r.v) : null, del: !!r.del } : null; }
  get(u, key) { return this.row(this.sql.exec('SELECT u, key, t, seq, v, del FROM udocs WHERE u = ? AND key = ?', u, key).toArray()[0]); }
  put(u, key, t, v, del) {
    const seq = this.seq() + 1;
    this.kvPut('seq', seq);
    this.sql.exec('INSERT OR REPLACE INTO udocs (u, key, t, seq, v, del) VALUES (?, ?, ?, ?, ?, ?)', u, key, t, seq, del ? null : JSON.stringify(v), del ? 1 : 0);
    return seq;
  }
  since(u, seq) { return this.sql.exec('SELECT u, key, t, seq, v, del FROM udocs WHERE u = ? AND seq > ? ORDER BY seq', u, seq).toArray().map(r => this.row(r)); }
  count(u) { return this.sql.exec('SELECT COUNT(*) AS n FROM udocs WHERE u = ? AND del = 0', u).toArray()[0].n; }
  clear(u) { this.sql.exec('DELETE FROM udocs WHERE u = ?', u); }
  seq() { return this.kvGet('seq') || 0; }
  kvGet(k) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  kvPut(k, v) { this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v)); }
  kvDel(k) { this.sql.exec('DELETE FROM kv WHERE k = ?', k); }
  kvList(prefix) { return this.sql.exec('SELECT k, v FROM kv WHERE k >= ? AND k < ? ORDER BY k', prefix, prefix + '￿').toArray().map(r => [r.k, JSON.parse(r.v)]); }
}

/* ---------- Karten zusammenführen ----------
   Pro Karte gewinnt die zuletzt geänderte (m = Zeitstempel der Änderung).
   Gelöschte Karten stehen in gone {id: Zeit}, damit sie nicht wieder auftauchen. */
export function mergeDeck(a, b, ta, tb, now) {
  const gone = {}, limit = (now || Date.now()) - GONE_DAYS * 864e5;
  [a.gone || {}, b.gone || {}].forEach(g => { for (const k in g) if (g[k] > limit) gone[k] = Math.max(gone[k] || 0, g[k]); });
  const pick = new Map();
  (a.cards || []).forEach(c => pick.set(c.id, c));
  (b.cards || []).forEach(c => { const o = pick.get(c.id); if (!o || (c.m || 0) >= (o.m || 0)) pick.set(c.id, c); });
  const first = tb >= ta ? b : a, second = first === b ? a : b, seen = new Set(), cards = [];
  [first, second].forEach(d => (d.cards || []).forEach(c => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    const w = pick.get(c.id);
    if (gone[w.id] && gone[w.id] >= (w.m || 0)) return;
    cards.push(w);
  }));
  const same = cards.length === (b.cards || []).length && cards.every((c, i) => c === b.cards[i]) && Object.keys(gone).length === Object.keys(b.gone || {}).length;
  return { doc: { cards, gone }, same };
}

/* ---------- Ortszeit für Erinnerungen ---------- */
export function localParts(ms, tz) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  } catch (e) {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  }
  const p = {}; parts.forEach(x => { p[x.type] = x.value; });
  return { date: p.year + '-' + p.month + '-' + p.day, min: (+p.hour % 24) * 60 + (+p.minute) };
}
export function reminderText(due, neu, lang) {
  const en = lang === 'en';
  if (en) {
    if (due && neu) return due + ' reviews and ' + neu + ' new cards are waiting for you.';
    if (due) return due === 1 ? '1 card is waiting for you.' : due + ' cards are waiting for you.';
    return neu === 1 ? '1 new card is waiting for you.' : neu + ' new cards are waiting for you.';
  }
  if (due && neu) return (due === 1 ? '1 Wiederholung' : due + ' Wiederholungen') + ' und ' + (neu === 1 ? '1 neue Karte' : neu + ' neue Karten') + ' warten auf dich.';
  if (due) return due === 1 ? '1 Karte wartet auf dich.' : due + ' Karten warten auf dich.';
  return neu === 1 ? '1 neue Karte wartet auf dich.' : neu + ' neue Karten warten auf dich.';
}

/* ---------- Hilfen ---------- */
/* gleich lange Strings in konstanter Zeit vergleichen */
export function same(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
export async function sha(text) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}
const fail = (status, type, message) => ({ status, body: { error: { type, message } } });
const ok = (body) => ({ status: 200, body });
export function euro(x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ',') + ' €'; }

/* ---------- Die Logik hinter /api ---------- */
export class Backend {
  constructor(db, env, deps) {
    this.db = db; this.env = env || {};
    this.fetch = (deps && deps.fetch) || ((...a) => fetch(...a));
    this.now = (deps && deps.now) || (() => Date.now());
    this.rand = (deps && deps.rand) || ((n) => crypto.getRandomValues(new Uint8Array(n)));
  }
  subject() { return this.env.VAPID_SUBJECT || 'https://recapquiz.org'; }
  async vapid() {
    let v = this.db.kvGet('vapid');
    if (!v) { v = await makeVapid(); this.db.kvPut('vapid', v); }
    return v;
  }
  /* Push an ein Abo. Das VAPID-Token gilt 12 Stunden und wird 6 Stunden lang wiederverwendet. */
  async push(sub, payload, now) {
    const v = await this.vapid(), aud = new URL(sub.endpoint).origin, k = 'jwt:' + aud;
    let j = this.db.kvGet(k);
    if (!j || j.pk !== v.publicKey || j.sub !== this.subject() || now - j.at > 6 * 3600e3 || j.at > now) {
      j = { t: await vapidJwt(sub.endpoint, v, this.subject(), now), at: now, pk: v.publicKey, sub: this.subject() };
      this.db.kvPut(k, j);
    }
    return sendPush(sub, payload, v, this.subject(), this.fetch, now, 6 * 3600, j.t);
  }

  /* Geld: Konten rechnen in µ$ (Millionstel Dollar), angezeigt wird Euro */
  num(name, def) { const x = parseFloat(this.env[name]); return isFinite(x) && x >= 0 ? x : def; }
  usdPerEur() { return this.num('USD_PRO_EUR', 1.15) || 1.15; }
  startCents() { return Math.round(this.num('GUTHABEN_EUR', 1.2) * 100); }
  /* Guthaben jedes Kontos in Cent: immer GUTHABEN_EUR aus Cloudflare (einmalig, kein Reset, kein Nachladen) */
  limitCents() { return this.startCents(); }
  poolMicro() { return Math.round(this.num('BUDGET_MONAT_EUR', 20) * this.usdPerEur() * 1e6); }
  micro(cents) { return Math.round(cents / 100 * this.usdPerEur() * 1e6); }
  eur(micro) { return micro / 1e6 / this.usdPerEur(); }
  month(now) { return new Date(now).toISOString().slice(0, 7); }
  pool(now) { return this.db.kvGet('pool:' + this.month(now)) || 0; }
  pick(alpha, n) { const b = this.rand(n); let s = ''; for (let i = 0; i < n; i++) s += alpha[b[i] % alpha.length]; return s; }
  async ipKey(a) { return (await sha('ip|' + ((a && a.ip) || '?') + '|' + (this.env.ZUGANGSCODE || ''))).slice(0, 16); }
  bump(key, max) { const n = this.db.kvGet(key) || 0; if (n >= max) return false; this.db.kvPut(key, n + 1); return true; }

  /* Wer fragt? Besitzer (Zugangscode) oder ein Konto (Token „id.geheimnis“) */
  async who(a) {
    a = a || {};
    if (a.code) {
      const code = String(this.env.ZUGANGSCODE || '');
      if (code.length >= 10 && same(a.code, code)) return { u: OWNER, owner: true, acct: this.db.kvGet('acct:' + OWNER) || { s: 0 } };
      return { fail: fail(401, 'schedario_code', 'Der Zugangscode stimmt nicht.') };
    }
    const m = /^([a-z0-9]{12})\.([A-Za-z0-9_-]{20,64})$/.exec(String(a.token || ''));
    if (m) {
      const acct = this.db.kvGet('acct:' + m[1]);
      if (acct && acct.h.indexOf(await sha(m[2])) >= 0) {
        const now = this.now();
        if (!acct.seen || now - acct.seen > 3600e3) { acct.seen = now; this.db.kvPut('acct:' + m[1], acct); }
        return { u: m[1], owner: false, acct };
      }
      return { fail: fail(401, 'recap_account', 'Dieses Konto gibt es auf dem Server nicht mehr.') };
    }
    return { fail: fail(401, 'recap_account', 'Bitte zuerst ein Konto anlegen.') };
  }
  info(me) {
    const spent = this.eur(me.acct.s || 0);
    if (me.owner) return { owner: true, spent, pool: { spent: this.eur(this.pool(this.now())), limit: this.eur(this.poolMicro()) } };
    const limit = this.limitCents(me.acct) / 100;
    return { owner: false, id: me.u, spent, limit, left: Math.max(0, limit - spent), rec: !!me.acct.rk };
  }

  /* method, path (ab /api), Text des Körpers, Anmeldung {code, token, ip} → {status, body} */
  async api(method, path, text, a) {
    let body = {};
    if (text) { try { body = JSON.parse(text); } catch (e) { return fail(400, 'bad_json', 'Ungültige Anfrage.'); } }
    if (!body || typeof body !== 'object') body = {};
    const route = method + ' ' + path;
    if (method === 'GET' && /^\/api\/lang(\/[a-z]{2,3})?$/.test(path)) return this.langGet(path.length > 9 ? path.slice(10) : '');
    if (route === 'POST /api/account/new') return this.newAccount(a);
    if (route === 'POST /api/account/redeem') return this.redeem(body, a);
    const me = await this.who(a);
    if (me.fail) return me.fail;
    const db = this.db, u = me.u, K = (k) => 'u:' + u + ':' + k;
    switch (route) {
      case 'GET /api/ping':
        return ok({ ok: true, version: VERSION, docs: db.count(u), key: !!this.env.ANTHROPIC_API_KEY, push: !!db.kvGet(K('sub')), prefs: db.kvGet(K('prefs')), account: this.info(me) });
      case 'POST /api/sync': return ok(this.sync(u, body));
      case 'POST /api/replace': return ok(this.replace(u, body));
      case 'GET /api/push/key': return ok({ key: (await this.vapid()).publicKey });
      case 'POST /api/push/subscribe': {
        const s = body.sub;
        if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth)
          return fail(400, 'bad_sub', 'Ungültiges Push-Abo.');
        db.kvPut(K('sub'), { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } });
        db.kvPut(K('prefs'), this.prefs(u, body, true));
        return ok({ ok: true, prefs: db.kvGet(K('prefs')) });
      }
      case 'POST /api/push/prefs':
        db.kvPut(K('prefs'), this.prefs(u, body, (db.kvGet(K('prefs')) || {}).on));
        return ok({ ok: true, prefs: db.kvGet(K('prefs')) });
      case 'POST /api/push/unsubscribe':
        db.kvDel(K('sub')); db.kvPut(K('prefs'), Object.assign({}, db.kvGet(K('prefs')) || {}, { on: false }));
        return ok({ ok: true });
      case 'POST /api/push/test': {
        const sub = db.kvGet(K('sub'));
        if (!sub) return fail(409, 'no_sub', 'Erinnerungen sind auf keinem Gerät eingeschaltet.');
        const lang = (db.kvGet(K('prefs')) || {}).lang;
        const r = await this.push(sub, { title: 'Recap', body: lang === 'en' ? 'This is what your reminders look like.' : 'So sehen deine Erinnerungen aus.', n: null }, this.now());
        if (r.gone) { db.kvDel(K('sub')); db.kvPut(K('prefs'), Object.assign({}, db.kvGet(K('prefs')) || {}, { on: false })); }
        return r.ok ? ok({ ok: true }) : { status: 502, body: { error: { type: 'push_failed', gone: r.gone, message: r.gone ? 'Das Abo passt nicht mehr. Bitte „Täglich erinnern“ aus- und wieder einschalten.' : 'Der Push-Dienst hat abgelehnt (' + r.status + (r.reason ? ': ' + r.reason : '') + ').', detail: r.detail } } };
      }
      case 'POST /api/account/code': {
        if (me.owner) return fail(409, 'owner', 'Auf deinen anderen Geräten meldest du dich mit deinem Zugangscode an.');
        const old = db.kvGet(K('xfer'));
        if (old) db.kvDel('xfer:' + old);
        let code;
        do { code = this.pick(CODE_ALPHA, 8); } while (db.kvGet('xfer:' + code));
        const exp = this.now() + CODE_MIN * 60e3;
        db.kvPut('xfer:' + code, { u, exp }); db.kvPut(K('xfer'), code);
        return ok({ code: code.slice(0, 4) + '-' + code.slice(4), exp, minutes: CODE_MIN });
      }
      case 'POST /api/account/recovery': {
        if (me.owner) return fail(409, 'owner', 'Du meldest dich mit deinem Zugangscode an.');
        const recovery = await this.newRecovery(u, me.acct);
        db.kvPut('acct:' + u, me.acct);
        return ok({ recovery });
      }
      case 'POST /api/account/delete':
        if (me.owner) return fail(409, 'owner', 'Dein eigenes Konto lässt sich nicht löschen.');
        this.dropAccount(u);
        return ok({ ok: true });
      case 'GET /api/admin/accounts':
        if (!me.owner) return fail(403, 'forbidden', 'Nur für den Besitzer des Servers.');
        return ok(this.accounts());
    }
    return fail(404, 'not_found', 'Unbekannt: ' + method + ' ' + path);
  }
  prefs(u, b, on) {
    const old = this.db.kvGet('u:' + u + ':prefs') || {};
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '') ? b.time : (old.time || '18:00');
    return { on: !!on, time, tz: typeof b.tz === 'string' && b.tz.length < 64 ? b.tz : (old.tz || 'Europe/Berlin'), lang: b.lang === 'en' ? 'en' : (b.lang ? 'de' : (old.lang || 'de')) };
  }

  /* ---------- Konten ---------- */
  async newAccount(a) {
    const db = this.db, now = this.now(), day = new Date(now).toISOString().slice(0, 10), ip = await this.ipKey(a);
    if ((db.kvGet('rl:new:' + day + ':' + ip) || 0) >= this.num('KONTEN_PRO_TAG_UND_NETZ', 30) || (db.kvGet('rl:new:' + day) || 0) >= this.num('KONTEN_PRO_TAG', 4))
      return fail(429, 'too_many', 'Heute wurden schon zu viele neue Konten angelegt. Bitte morgen noch einmal versuchen.');
    this.bump('rl:new:' + day + ':' + ip, Infinity); this.bump('rl:new:' + day, Infinity);
    let id;
    do { id = this.pick(ID_ALPHA, 12); } while (db.kvGet('acct:' + id));
    const sec = b64u(this.rand(24)), acct = { h: [await sha(sec)], c: now, seen: now, s: 0 };
    const recovery = await this.newRecovery(id, acct);
    db.kvPut('acct:' + id, acct);
    return ok({ token: id + '.' + sec, recovery, account: this.info({ u: id, owner: false, acct }) });
  }
  async redeem(body, a) {
    const db = this.db, now = this.now(), ip = await this.ipKey(a);
    if (!this.bump('rl:code:' + new Date(now).toISOString().slice(0, 13) + ':' + ip, 20))
      return fail(429, 'too_many', 'Zu viele Versuche. Bitte in einer Stunde noch einmal.');
    const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z2-9]{16}$/.test(code)) {
      const id = db.kvGet('rec:' + (await sha('rec|' + code)).slice(0, 32)), acct = id ? db.kvGet('acct:' + id) : null;
      if (!acct) return fail(404, 'bad_code', 'Dieser Wiederherstellungscode stimmt nicht.');
      const sec = b64u(this.rand(24));
      acct.h = acct.h.concat([await sha(sec)]).slice(-10); acct.seen = now;
      db.kvPut('acct:' + id, acct);
      return ok({ token: id + '.' + sec, account: this.info({ u: id, owner: false, acct }) });
    }
    if (!/^[A-Z2-9]{8}$/.test(code)) return fail(400, 'bad_code', 'Der Code hat 8 Zeichen (ABCD-EFGH), ein Wiederherstellungscode 16.');
    const x = db.kvGet('xfer:' + code), acct = x && x.exp >= now ? db.kvGet('acct:' + x.u) : null;
    if (!acct) return fail(404, 'bad_code', 'Dieser Code stimmt nicht oder ist abgelaufen.');
    db.kvDel('xfer:' + code); db.kvDel('u:' + x.u + ':xfer');
    const sec = b64u(this.rand(24));
    acct.h = acct.h.concat([await sha(sec)]).slice(-10); acct.seen = now;
    db.kvPut('acct:' + x.u, acct);
    return ok({ token: x.u + '.' + sec, account: this.info({ u: x.u, owner: false, acct }) });
  }
  /* Wiederherstellungscode: 16 Zeichen, gilt dauerhaft, bis ein neuer erzeugt wird. Gespeichert wird nur ein Prüfwert. */
  async newRecovery(u, acct) {
    const code = this.pick(CODE_ALPHA, 16), rk = (await sha('rec|' + code)).slice(0, 32);
    if (acct.rk) this.db.kvDel('rec:' + acct.rk);
    acct.rk = rk;
    this.db.kvPut('rec:' + rk, u);
    return code.match(/.{4}/g).join('-');
  }
  dropAccount(u) {
    const db = this.db, x = db.kvGet('u:' + u + ':xfer'), acct = db.kvGet('acct:' + u);
    if (acct && acct.rk) db.kvDel('rec:' + acct.rk);
    if (x) db.kvDel('xfer:' + x);
    db.clear(u);
    db.kvList('u:' + u + ':').forEach(([k]) => db.kvDel(k));
    db.kvDel('acct:' + u);
  }
  accounts() {
    const list = this.db.kvList('acct:').filter(([k]) => k !== 'acct:' + OWNER).map(([k, a]) => {
      const id = k.slice(5);
      return { id, created: a.c, seen: a.seen, spent: this.eur(a.s || 0), limit: this.limitCents(a) / 100, docs: this.db.count(id), requests: a.n || 0 };
    }).sort((x, y) => (y.seen || 0) - (x.seen || 0));
    const own = this.db.kvGet('acct:' + OWNER) || {};
    return { accounts: list, pool: { spent: this.eur(this.pool(this.now())), limit: this.eur(this.poolMicro()) }, owner: { spent: this.eur(own.s || 0) } };
  }

  /* ---------- Claude-Guthaben ---------- */
  /* Vor einer Claude-Anfrage: Wer fragt, und wie viel darf es höchstens kosten (µ$)? */
  async authorize(a) {
    const me = await this.who(a);
    if (me.fail) return Object.assign({ ok: false }, me.fail);
    if (me.owner) return { ok: true, u: OWNER, owner: true };
    const now = this.now(), poolLeft = this.poolMicro() - this.pool(now), own = this.micro(this.limitCents(me.acct)) - (me.acct.s || 0);
    if (own <= 0) return Object.assign({ ok: false }, fail(402, 'recap_budget', 'Dein Guthaben ist aufgebraucht. Lernen geht weiter, nur Importe und Beispielsätze nicht mehr.'));
    if (poolLeft <= 0) return Object.assign({ ok: false }, fail(402, 'recap_pool', 'Das gemeinsame Budget für diesen Monat ist aufgebraucht. Ab dem 1. geht es weiter.'));
    return { ok: true, u: me.u, owner: false, left: Math.min(own, poolLeft), pool: poolLeft < own, leftEur: this.eur(Math.min(own, poolLeft)) };
  }
  /* Nach der Antwort: Verbrauch abbuchen. Gibt die Kosten in µ$ zurück. */
  charge(u, model, usage) {
    const c = costMicro(model, usage);
    if (!c) return 0;
    const db = this.db, k = 'acct:' + u, a = db.kvGet(k) || (u === OWNER ? { s: 0 } : null);
    if (a) { a.s = Math.max(0, (a.s || 0) + c); if (usage.start) a.n = (a.n || 0) + 1; db.kvPut(k, a); }
    if (u !== OWNER) { const mk = 'pool:' + this.month(this.now()); db.kvPut(mk, Math.max(0, (db.kvGet(mk) || 0) + c)); }
    return c;
  }

  /* ---------- Sprachprofile ---------- */
  /* GET /api/lang: alle Sprachen (eingebaut, schon erstellt, möglich); GET /api/lang/xx: ein erstelltes Profil */
  langGet(code) {
    if (code) {
      const prof = /^[a-z]{2,3}$/.test(code) ? this.db.kvGet('lang:' + code) : null;
      return prof ? ok({ profile: prof }) : fail(404, 'no_lang', 'Für diese Sprache gibt es noch kein Profil.');
    }
    const langs = Object.keys(LANG_LIST).map(c => ({ code: c, de: LANG_LIST[c][0], en: LANG_LIST[c][1],
      ready: BUILTIN.indexOf(c) >= 0 || !!this.db.kvGet('lang:' + c), builtin: BUILTIN.indexOf(c) >= 0 }));
    return ok({ langs, model: LANG_MODEL });
  }
  /* Vor dem Erstellen: Wer fragt, gibt es das Profil schon, ist Budget da? Setzt eine Sperre gegen doppeltes Erstellen. */
  async langStart(a, code, force) {
    const me = await this.who(a);
    if (me.fail) return Object.assign({ ok: false }, me.fail);
    code = String(code || '').toLowerCase();
    const no = (st, type, msg) => Object.assign({ ok: false }, fail(st, type, msg));
    if (!LANG_LIST[code]) return no(400, 'no_lang', 'Diese Sprache kennt Recap nicht.');
    if (BUILTIN.indexOf(code) >= 0) return no(409, 'builtin', 'Diese Sprache ist in der App schon eingebaut.');
    const db = this.db, now = this.now(), have = db.kvGet('lang:' + code);
    if (have && !(force && me.owner)) return { ok: true, profile: have };
    const lock = db.kvGet('lang:lock:' + code);
    if (lock && now - lock.at < LANG_LOCK_MIN * 60e3) return no(409, 'lang_busy', 'Das Profil für ' + LANG_LIST[code][0] + ' wird gerade erstellt. Bitte in ein paar Minuten noch einmal versuchen.');
    if (!me.owner) {
      if (this.poolMicro() - this.pool(now) < LANG_RESERVE) return no(402, 'recap_pool', 'Das gemeinsame Budget für diesen Monat ist aufgebraucht. Ab dem 1. geht es weiter.');
      if (!this.bump('rl:lang:' + new Date(now).toISOString().slice(0, 10), LANG_PER_DAY)) return no(429, 'too_many', 'Heute wurden schon viele neue Sprachen eingerichtet. Bitte morgen noch einmal versuchen.');
    }
    db.kvPut('lang:lock:' + code, { at: now, u: me.u });
    return { ok: true, u: me.u, owner: me.owner, code, prompt: langPrompt(code), model: LANG_MODEL, maxTokens: LANG_MAX_TOKENS };
  }
  /* Kosten eines Profils: Besitzer auf sein Konto, Gäste ins gemeinsame Monatsbudget (nicht ins eigene Guthaben) */
  chargeLang(u, usage) {
    const c = costMicro(LANG_MODEL, usage || {});
    if (!c) return 0;
    const db = this.db;
    if (u === OWNER) { const a = db.kvGet('acct:' + OWNER) || { s: 0 }; a.s = (a.s || 0) + c; db.kvPut('acct:' + OWNER, a); }
    else { const mk = 'pool:' + this.month(this.now()); db.kvPut(mk, (db.kvGet(mk) || 0) + c); }
    return c;
  }
  /* Claudes Antwort prüfen und speichern */
  langFinish(u, code, text, usage) {
    this.chargeLang(u, usage);
    this.db.kvDel('lang:lock:' + code);
    let prof;
    try { prof = cleanProfile(extractJson(text), code); }
    catch (e) { return Object.assign({ ok: false }, fail(502, 'lang_bad', 'Das Sprachprofil ist unbrauchbar geworden (' + e.message + '). Bitte noch einmal versuchen.')); }
    prof.made = this.now(); prof.model = LANG_MODEL;
    this.db.kvPut('lang:' + code, prof);
    return { ok: true, profile: prof };
  }
  langAbort(u, code, usage) {
    if (usage) this.chargeLang(u, usage);
    this.db.kvDel('lang:lock:' + code);
    return { ok: true };
  }

  /* ---------- Sprachausgabe ---------- */
  /* Vor einer Aufnahme: Konto prüfen, schon gespeicherte Aufnahme liefern, neue Aufnahmen pro Tag begrenzen */
  async ttsStart(a, key) {
    const me = await this.who(a);
    if (me.fail) return Object.assign({ ok: false }, me.fail);
    const hit = this.db.kvGet('tts:' + key);
    if (hit) return { ok: true, audio: hit };
    if (!me.owner && !this.bump('rl:tts:' + new Date(this.now()).toISOString().slice(0, 10) + ':' + me.u, TTS_PER_DAY))
      return Object.assign({ ok: false }, fail(429, 'too_many', 'Heute wurden schon sehr viele neue Aufnahmen erzeugt.'));
    return { ok: true };
  }
  ttsPut(key, b64) { if (typeof b64 === 'string' && b64.length < 1500000) this.db.kvPut('tts:' + key, b64); return { ok: true }; }

  /* ---------- Antwort nachprüfen (Haiku) ---------- */
  /* Vor der Prüfung: Wer fragt, gibt es schon ein Urteil (von irgendwem mit derselben Karte), ist Guthaben da? */
  async checkStart(a, body) {
    const me = await this.who(a);
    if (me.fail) return Object.assign({ ok: false }, me.fail);
    const no = (st, type, msg) => Object.assign({ ok: false }, fail(st, type, msg));
    const c = cleanCheck(body);
    if (!c) return no(400, 'bad_check', 'Ungültige Anfrage.');
    const key = 'chk:' + (await sha(checkKey(c))).slice(0, 32), ans = normAnswer(c.answer), hit = this.db.kvGet(key);
    if (hit && hit.y.indexOf(ans) >= 0) return { ok: true, cached: true, verdict: true };
    if (hit && hit.n.indexOf(ans) >= 0) return { ok: true, cached: true, verdict: false };
    if (!me.owner) {
      const now = this.now(), left = Math.min(this.micro(this.limitCents(me.acct)) - (me.acct.s || 0), this.poolMicro() - this.pool(now));
      if (left < CHECK_RESERVE) return no(402, 'recap_budget', 'Kein Guthaben mehr für die Nachprüfung.');
      if (!this.bump('rl:chk:' + new Date(now).toISOString().slice(0, 10) + ':' + me.u, CHECK_PER_DAY)) return no(429, 'too_many', 'Heute wurden schon sehr viele Antworten nachgeprüft.');
    }
    const name = LANG_LIST[c.tl] ? LANG_LIST[c.tl][0] : c.tl;
    return { ok: true, u: me.u, key, ans, model: CHECK_MODEL, maxTokens: CHECK_MAX_TOKENS, prompt: checkPrompt(c, name) };
  }
  /* Jemand meldet: „Stimmt nicht“ – die Antwort gilt für diese Karte ab jetzt für alle als falsch */
  async checkReject(a, body) {
    const me = await this.who(a);
    if (me.fail) return Object.assign({ ok: false }, me.fail);
    const c = cleanCheck(body);
    if (!c) return Object.assign({ ok: false }, fail(400, 'bad_check', 'Ungültige Anfrage.'));
    const key = 'chk:' + (await sha(checkKey(c))).slice(0, 32), ans = normAnswer(c.answer), e = this.db.kvGet(key) || { y: [], n: [] };
    e.y = e.y.filter(x => x !== ans);
    if (e.n.indexOf(ans) < 0) e.n.push(ans);
    this.db.kvPut(key, e);
    return { ok: true };
  }
  /* Nach der Prüfung: abbuchen und das Urteil für alle merken (je Karte höchstens 40 richtige und 40 falsche Antworten) */
  checkFinish(u, key, ans, verdict, usage) {
    if (usage) this.charge(u, CHECK_MODEL, usage);
    if (verdict === true || verdict === false) {
      const e = this.db.kvGet(key) || { y: [], n: [] }, list = verdict ? e.y : e.n;
      if (list.indexOf(ans) < 0) { list.push(ans); if (list.length > 40) list.shift(); this.db.kvPut(key, e); }
    }
    return { ok: true };
  }

  /* ---------- Abgleich: Geräte schicken ihre Änderungen, bekommen alles Neue seit „since“ zurück ---------- */
  sync(u, body) {
    const db = this.db, echo = new Set(), force = new Set(), now = this.now();
    for (const p of Array.isArray(body.push) ? body.push : []) {
      if (!p || typeof p.key !== 'string' || !DOC.test(p.key)) continue;
      const cur = db.get(u, p.key), t = Math.min(Number(p.t) || now, now + 6e4);
      if (p.del) { if (!cur || t >= cur.t) { db.put(u, p.key, t, null, true); echo.add(p.key); } else force.add(p.key); continue; }
      if (!p.v || typeof p.v !== 'object') continue;
      if (p.key.indexOf('deck:') === 0 && cur && !cur.del && cur.v && Array.isArray(p.v.cards)) {
        const m = mergeDeck(cur.v, p.v, cur.t, t, now);
        db.put(u, p.key, Math.max(cur.t, t), m.doc, false);
        if (m.same) echo.add(p.key);
      } else if (!cur || t >= cur.t) { db.put(u, p.key, t, p.v, false); echo.add(p.key); }
      else force.add(p.key);   // Server ist neuer: Gerät bekommt den Server-Stand zurück
    }
    if (body.plan && Array.isArray(body.plan.days)) db.kvPut('u:' + u + ':plan', { days: body.plan.days.slice(0, 31), tz: body.plan.tz, at: now });
    const since = Number(body.since) || 0;
    const list = db.since(u, since).filter(d => !echo.has(d.key));
    force.forEach(k => { if (!list.some(d => d.key === k)) { const d = db.get(u, k); if (d) list.push(d); } });
    const docs = list.map(d => d.del ? { key: d.key, t: d.t, del: true } : { key: d.key, t: d.t, v: d.v });
    return { seq: db.seq(), docs };
  }
  /* Alles im Konto durch die Daten dieses Geräts ersetzen (neues Konto) */
  replace(u, body) {
    const db = this.db, now = this.now();
    db.clear(u);
    for (const d of Array.isArray(body.docs) ? body.docs : []) if (d && DOC.test(d.key) && d.v && typeof d.v === 'object') db.put(u, d.key, Number(d.t) || now, d.v, false);
    return { seq: db.seq(), docs: db.count(u) };
  }

  /* ---------- Alle 15 Minuten: Erinnerungen, einmal am Tag aufräumen ---------- */
  async tick(nowMs) {
    const now = nowMs || this.now(), out = {};
    for (const [k, prefs] of this.db.kvList('u:')) {
      const m = /^u:([^:]+):prefs$/.exec(k);
      if (m && prefs && prefs.on) out[m[1]] = await this.tickUser(m[1], prefs, now);
    }
    this.tidy(now);
    return out;
  }
  async tickUser(u, prefs, now) {
    const db = this.db, K = (k) => 'u:' + u + ':' + k, sub = db.kvGet(K('sub'));
    if (!sub) return 'aus';
    const lp = localParts(now, prefs.tz), tm = prefs.time.split(':'), target = (+tm[0]) * 60 + (+tm[1]);
    if (lp.min < target || lp.min >= target + 60) return 'nicht jetzt';
    if (db.kvGet(K('lastSent')) === lp.date) return 'schon gesendet';
    db.kvPut(K('lastSent'), lp.date);
    const plan = db.kvGet(K('plan')), days = (plan && plan.days) || [];
    if (!days.length) return 'kein Plan';
    const day = days.filter(d => d.d === lp.date)[0] || (days[days.length - 1].d < lp.date ? days[days.length - 1] : null);
    if (!day) return 'kein Plan';
    const due = Math.max(0, day.due | 0), neu = Math.max(0, day.neu | 0);
    if (!due && !neu) return 'nichts fällig';
    const r = await this.push(sub, { title: 'Recap', body: reminderText(due, neu, prefs.lang), n: due + neu }, now);
    if (r.gone) { db.kvDel(K('sub')); db.kvPut(K('prefs'), Object.assign({}, prefs, { on: false })); return 'Abo abgelaufen'; }
    return r.ok ? 'gesendet' : 'Fehler ' + r.status + (r.reason ? ' ' + r.reason : '');
  }
  tidy(now) {
    const db = this.db, day = new Date(now).toISOString().slice(0, 10);
    if (db.kvGet('tidy') === day) return;
    db.kvPut('tidy', day);
    db.kvList('rl:').forEach(([k]) => { if (k.indexOf(day) < 0 && k.indexOf(new Date(now).toISOString().slice(0, 13)) < 0) db.kvDel(k); });
    db.kvList('xfer:').forEach(([k, x]) => { if (!x || x.exp < now) { db.kvDel(k); if (x) db.kvDel('u:' + x.u + ':xfer'); } });
    // Konten, die nie etwas gespeichert oder verbraucht haben und seit 30 Tagen nicht da waren
    db.kvList('acct:').forEach(([k, a]) => {
      const id = k.slice(5);
      if (id !== OWNER && !a.s && now - (a.seen || a.c || 0) > 30 * 864e5 && !db.count(id)) this.dropAccount(id);
    });
  }
}
