// Schedario-Server – Daten (Karten-Abgleich) und Erinnerungen. Läuft im Durable Object „Store“.
// Keine Cloudflare-Importe: lässt sich mit MemDb auch in Node testen.
import { makeVapid, sendPush } from './webpush.js';

export const VERSION = '1';
const DOC = /^(meta|deck:[A-Za-z0-9_-]{1,64})$/;
const GONE_DAYS = 120;

/* ---------- Speicher-Adapter (synchron) ---------- */
export class MemDb {
  constructor() { this.docs = new Map(); this.kv = new Map(); this.n = 0; }
  get(key) { const d = this.docs.get(key); return d ? JSON.parse(JSON.stringify(d)) : null; }
  put(key, t, v, del) { const seq = ++this.n; this.docs.set(key, { key, t, seq, v: del ? null : v, del: !!del }); return seq; }
  since(seq) { return [...this.docs.values()].filter(d => d.seq > seq).sort((a, b) => a.seq - b.seq).map(d => JSON.parse(JSON.stringify(d))); }
  count() { return [...this.docs.values()].filter(d => !d.del).length; }
  clear() { this.docs.clear(); }
  seq() { return this.n; }
  kvGet(k) { return this.kv.has(k) ? JSON.parse(this.kv.get(k)) : null; }
  kvPut(k, v) { this.kv.set(k, JSON.stringify(v)); }
  kvDel(k) { this.kv.delete(k); }
}
export class SqlDb {
  constructor(sql) {
    this.sql = sql;
    sql.exec('CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, t INTEGER, seq INTEGER, v TEXT, del INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)');
  }
  row(r) { return r ? { key: r.key, t: r.t, seq: r.seq, v: r.v ? JSON.parse(r.v) : null, del: !!r.del } : null; }
  get(key) { return this.row(this.sql.exec('SELECT key, t, seq, v, del FROM docs WHERE key = ?', key).toArray()[0]); }
  put(key, t, v, del) {
    const seq = this.seq() + 1;
    this.kvPut('seq', seq);
    this.sql.exec('INSERT OR REPLACE INTO docs (key, t, seq, v, del) VALUES (?, ?, ?, ?, ?)', key, t, seq, del ? null : JSON.stringify(v), del ? 1 : 0);
    return seq;
  }
  since(seq) { return this.sql.exec('SELECT key, t, seq, v, del FROM docs WHERE seq > ? ORDER BY seq', seq).toArray().map(r => this.row(r)); }
  count() { return this.sql.exec('SELECT COUNT(*) AS n FROM docs WHERE del = 0').toArray()[0].n; }
  clear() { this.sql.exec('DELETE FROM docs'); }
  seq() { return this.kvGet('seq') || 0; }
  kvGet(k) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  kvPut(k, v) { this.sql.exec('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v)); }
  kvDel(k) { this.sql.exec('DELETE FROM kv WHERE k = ?', k); }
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

/* ---------- Die Logik hinter /api ---------- */
export class Backend {
  constructor(db, env, deps) {
    this.db = db; this.env = env || {};
    this.fetch = (deps && deps.fetch) || ((...a) => fetch(...a));
    this.now = (deps && deps.now) || (() => Date.now());
  }
  subject() { return this.env.VAPID_SUBJECT || 'https://linusedelmann.github.io/Schedario/'; }
  async vapid() {
    let v = this.db.kvGet('vapid');
    if (!v) { v = await makeVapid(); this.db.kvPut('vapid', v); }
    return v;
  }

  /* method, path (ab /api), Text des Körpers → {status, body} */
  async api(method, path, text) {
    let body = {};
    if (text) { try { body = JSON.parse(text); } catch (e) { return { status: 400, body: { error: { type: 'bad_json', message: 'Ungültige Anfrage.' } } }; } }
    const db = this.db;
    switch (method + ' ' + path) {
      case 'GET /api/ping':
        return { status: 200, body: { ok: true, version: VERSION, docs: db.count(), key: !!this.env.ANTHROPIC_API_KEY, push: !!db.kvGet('sub'), prefs: db.kvGet('prefs') } };
      case 'POST /api/sync': return { status: 200, body: this.sync(body) };
      case 'POST /api/replace': return { status: 200, body: this.replace(body) };
      case 'GET /api/push/key': return { status: 200, body: { key: (await this.vapid()).publicKey } };
      case 'POST /api/push/subscribe': {
        const s = body.sub;
        if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth)
          return { status: 400, body: { error: { type: 'bad_sub', message: 'Ungültiges Push-Abo.' } } };
        db.kvPut('sub', { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } });
        db.kvPut('prefs', this.prefs(body, true));
        return { status: 200, body: { ok: true, prefs: db.kvGet('prefs') } };
      }
      case 'POST /api/push/prefs':
        db.kvPut('prefs', this.prefs(body, (db.kvGet('prefs') || {}).on));
        return { status: 200, body: { ok: true, prefs: db.kvGet('prefs') } };
      case 'POST /api/push/unsubscribe':
        db.kvDel('sub'); db.kvPut('prefs', Object.assign({}, db.kvGet('prefs') || {}, { on: false }));
        return { status: 200, body: { ok: true } };
      case 'POST /api/push/test': {
        const sub = db.kvGet('sub');
        if (!sub) return { status: 409, body: { error: { type: 'no_sub', message: 'Erinnerungen sind auf keinem Gerät eingeschaltet.' } } };
        const lang = (db.kvGet('prefs') || {}).lang;
        const r = await sendPush(sub, { title: 'Schedario', body: lang === 'en' ? 'This is what your reminders look like.' : 'So sehen deine Erinnerungen aus.', n: null }, await this.vapid(), this.subject(), this.fetch, this.now());
        if (r.gone) db.kvDel('sub');
        return { status: r.ok ? 200 : 502, body: r.ok ? { ok: true } : { error: { type: 'push_failed', message: r.gone ? 'Das Abo ist abgelaufen. Bitte Erinnerungen neu einschalten.' : 'Der Push-Dienst hat abgelehnt (' + r.status + ').', detail: r.detail } } };
      }
    }
    return { status: 404, body: { error: { type: 'not_found', message: 'Unbekannt: ' + method + ' ' + path } } };
  }
  prefs(b, on) {
    const old = this.db.kvGet('prefs') || {};
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '') ? b.time : (old.time || '18:00');
    return { on: !!on, time, tz: typeof b.tz === 'string' && b.tz.length < 64 ? b.tz : (old.tz || 'Europe/Berlin'), lang: b.lang === 'en' ? 'en' : (b.lang ? 'de' : (old.lang || 'de')) };
  }

  /* Abgleich: Geräte schicken ihre Änderungen, bekommen alles Neue seit „since“ zurück */
  sync(body) {
    const db = this.db, echo = new Set(), force = new Set(), now = this.now();
    for (const p of Array.isArray(body.push) ? body.push : []) {
      if (!p || typeof p.key !== 'string' || !DOC.test(p.key)) continue;
      const cur = db.get(p.key), t = Math.min(Number(p.t) || now, now + 6e4);
      if (p.del) { if (!cur || t >= cur.t) { db.put(p.key, t, null, true); echo.add(p.key); } else force.add(p.key); continue; }
      if (!p.v || typeof p.v !== 'object') continue;
      if (p.key.indexOf('deck:') === 0 && cur && !cur.del && cur.v && Array.isArray(p.v.cards)) {
        const m = mergeDeck(cur.v, p.v, cur.t, t, now);
        db.put(p.key, Math.max(cur.t, t), m.doc, false);
        if (m.same) echo.add(p.key);
      } else if (!cur || t >= cur.t) { db.put(p.key, t, p.v, false); echo.add(p.key); }
      else force.add(p.key);   // Server ist neuer: Gerät bekommt den Server-Stand zurück
    }
    if (body.plan && Array.isArray(body.plan.days)) db.kvPut('plan', { days: body.plan.days.slice(0, 31), tz: body.plan.tz, at: now });
    const since = Number(body.since) || 0;
    const list = db.since(since).filter(d => !echo.has(d.key));
    force.forEach(k => { if (!list.some(d => d.key === k)) { const d = db.get(k); if (d) list.push(d); } });
    const docs = list.map(d => d.del ? { key: d.key, t: d.t, del: true } : { key: d.key, t: d.t, v: d.v });
    return { seq: db.seq(), docs };
  }
  /* Alles auf dem Server durch die Daten dieses Geräts ersetzen (Umzug) */
  replace(body) {
    const db = this.db, now = this.now();
    db.clear();
    for (const d of Array.isArray(body.docs) ? body.docs : []) if (d && DOC.test(d.key) && d.v && typeof d.v === 'object') db.put(d.key, Number(d.t) || now, d.v, false);
    return { seq: db.seq(), docs: db.count() };
  }

  /* Alle 15 Minuten: Ist es Zeit für die Erinnerung? */
  async tick(nowMs) {
    const db = this.db, now = nowMs || this.now();
    const prefs = db.kvGet('prefs'), sub = db.kvGet('sub');
    if (!prefs || !prefs.on || !sub) return 'aus';
    const lp = localParts(now, prefs.tz), tm = prefs.time.split(':'), target = (+tm[0]) * 60 + (+tm[1]);
    if (lp.min < target || lp.min >= target + 60) return 'nicht jetzt';
    if (db.kvGet('lastSent') === lp.date) return 'schon gesendet';
    db.kvPut('lastSent', lp.date);
    const plan = db.kvGet('plan'), days = (plan && plan.days) || [];
    if (!days.length) return 'kein Plan';
    const day = days.filter(d => d.d === lp.date)[0] || (days[days.length - 1].d < lp.date ? days[days.length - 1] : null);
    if (!day) return 'kein Plan';
    const due = Math.max(0, day.due | 0), neu = Math.max(0, day.neu | 0);
    if (!due && !neu) return 'nichts fällig';
    const r = await sendPush(sub, { title: 'Schedario', body: reminderText(due, neu, prefs.lang), n: due + neu }, await this.vapid(), this.subject(), this.fetch, now);
    if (r.gone) { db.kvDel('sub'); db.kvPut('prefs', Object.assign({}, prefs, { on: false })); return 'Abo abgelaufen'; }
    return r.ok ? 'gesendet' : 'Fehler ' + r.status;
  }
}
