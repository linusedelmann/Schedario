// Recap-Server – Eingang: App ausliefern, Konto erkennen, Claude weiterreichen und abrechnen, Rest an das Durable Object.
import { costMicro, guestProblem, meter, GUEST_MODELS } from './price.js';
import { parseVerdict } from './check.js';
import { TTS_LANG, cleanTts, ttsKey, synth, fromB64 } from './tts.js';

export const ALLOW_HEADERS = 'content-type, x-schedario-code, x-recap-token, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access';

function origins(env, req) {
  const own = new URL(req.url).origin;
  return [own].concat(String(env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
}
function corsHeaders(req, env) {
  const o = req.headers.get('origin');
  if (!o || origins(env, req).indexOf(o) < 0) return {};
  return { 'access-control-allow-origin': o, 'access-control-allow-headers': ALLOW_HEADERS, 'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-expose-headers': 'retry-after, request-id', 'access-control-max-age': '86400', vary: 'origin' };
}
function json(status, obj, req, env) {
  return new Response(JSON.stringify(obj), { status, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, corsHeaders(req, env)) });
}
const err = (type, message) => ({ error: { type, message } });
const slow = () => new Promise(r => setTimeout(r, 400));   // Raten bremsen
const euro = (x) => (Math.floor(x * 100) / 100).toFixed(2).replace('.', ',') + ' €';

/* deps: {fetch, store: () => Stub mit api(), authorize(), charge(), tick(); waitUntil} */
export async function handleFetch(req, env, deps) {
  const url = new URL(req.url), path = url.pathname;
  if (path.indexOf('/api/') !== 0) return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Nicht gefunden', { status: 404 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req, env) });
  if (path === '/api/hello') {
    const st = parseFloat(env.GUTHABEN_EUR), txt = (v, n) => String(v || '').trim().slice(0, n);
    // Impressum: steht in Cloudflare-Variablen, nicht im öffentlichen Repository
    const legal = env.IMPRESSUM_NAME ? { name: txt(env.IMPRESSUM_NAME, 120), address: txt(env.IMPRESSUM_ANSCHRIFT, 300), email: txt(env.IMPRESSUM_EMAIL, 120) } : null;
    return json(200, { schedario: true, recap: 2, accounts: true, start: isFinite(st) && st >= 0 ? st : 1.2, legal, tts: !!env.GOOGLE_TTS_KEY }, req, env);
  }
  const auth = { code: req.headers.get('x-schedario-code') || '', token: req.headers.get('x-recap-token') || '', ip: req.headers.get('cf-connecting-ip') || '' };
  if (path === '/api/v1/messages' || path === '/api/v1/models') return claude(req, env, deps, auth, url, path);
  if (path === '/api/lang/make' && req.method === 'POST') return makeLang(req, env, deps, auth);
  if (path === '/api/check' && req.method === 'POST') return checkAnswer(req, env, deps, auth);
  if (path === '/api/check/no' && req.method === 'POST') {
    let body = {}; try { body = JSON.parse((await req.text()) || '{}') || {}; } catch (e) { return json(400, err('bad_json', 'Ungültige Anfrage.'), req, env); }
    const st = await deps.store().checkReject(auth, body);
    return st.ok ? json(200, { ok: true }, req, env) : json(st.status, st.body, req, env);
  }
  if (path === '/api/tts' && req.method === 'POST') return speak(req, env, deps, auth);

  const text = req.method === 'POST' ? await req.text() : '';
  if (text.length > 8e6) return json(413, err('too_big', 'Zu viele Daten auf einmal.'), req, env);
  const r = await deps.store().api(req.method, path, text, auth);
  if (r.status === 401 || (path === '/api/account/redeem' && r.status === 404)) await slow();
  return json(r.status, r.body, req, env);
}

/* Claude: mit dem API-Key des Servers weiterreichen. Gäste: nur freigegebene Modelle, Kosten gegen ihr Guthaben. */
async function claude(req, env, deps, auth, url, path) {
  if (!env.ANTHROPIC_API_KEY) return json(500, err('setup', 'Auf dem Server fehlt der API-Key (Secret ANTHROPIC_API_KEY).'), req, env);
  if ((path === '/api/v1/messages') !== (req.method === 'POST')) return json(405, err('method', 'Methode nicht erlaubt.'), req, env);
  const store = deps.store(), who = await store.authorize(auth);
  if (!who.ok) { if (who.status === 401) await slow(); return json(who.status, who.body, req, env); }
  const h = { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': req.headers.get('anthropic-version') || '2023-06-01', 'content-type': 'application/json' };
  if (who.owner && req.headers.get('anthropic-beta')) h['anthropic-beta'] = req.headers.get('anthropic-beta');
  const api = 'https://api.anthropic.com' + path.slice(4);
  const out = (up) => { const o = Object.assign({ 'cache-control': 'no-store' }, corsHeaders(req, env)); ['content-type', 'retry-after', 'request-id'].forEach(k => { const v = up.headers.get(k); if (v) o[k] = v; }); return o; };
  const down = () => json(502, err('upstream', 'Der Server erreicht den KI-Dienst gerade nicht.'), req, env);

  if (path === '/api/v1/models') {
    let up;
    try { up = await deps.fetch(api + url.search, { method: 'GET', headers: h }); } catch (e) { return down(); }
    if (who.owner || !up.ok) return new Response(up.body, { status: up.status, headers: out(up) });
    const j = await up.json().catch(() => ({ data: [] }));
    j.data = (j.data || []).filter(m => GUEST_MODELS.indexOf(m.id) >= 0);
    return json(200, j, req, env);
  }

  const raw = await req.arrayBuffer();
  if (raw.byteLength > 30e6) return json(413, err('too_big', 'Die Datei ist für eine Anfrage zu groß.'), req, env);
  let body;
  try { body = JSON.parse(new TextDecoder().decode(raw)); } catch (e) { return json(400, err('bad_json', 'Ungültige Anfrage.'), req, env); }
  if (!who.owner) {
    const bad = guestProblem(body);
    if (bad) return json(403, err('recap_model', bad), req, env);
    // Reicht das Guthaben sicher? Grobe Obergrenze zuerst, sonst genau zählen lassen (kostet nichts).
    const worst = (n) => costMicro(body.model, { input_tokens: n, output_tokens: body.max_tokens });
    if (worst(Math.ceil(raw.byteLength / 2)) > who.left) {
      let n = null;
      try {
        const c = { model: body.model, messages: body.messages };
        if (body.system) c.system = body.system;
        if (body.thinking) c.thinking = body.thinking;
        const r = await deps.fetch(api + '/count_tokens', { method: 'POST', headers: h, body: JSON.stringify(c) });
        if (r.ok) n = (await r.json()).input_tokens;
      } catch (e) { n = null; }
      if (!(n >= 0)) n = Math.ceil(raw.byteLength / 4);
      if (worst(n) > who.left)
        return json(402, err(who.pool ? 'recap_pool' : 'recap_short', who.pool
          ? 'Das gemeinsame Budget für diesen Monat ist fast aufgebraucht. Ab dem 1. geht es weiter.'
          : 'Dein Restguthaben reicht für diesen Import nicht mehr. Kürzere Texte brauchen weniger.'), req, env);
    }
  }

  let up;
  try { up = await deps.fetch(api, { method: 'POST', headers: h, body: raw }); } catch (e) { return down(); }
  if (!up.ok || !up.body) return new Response(up.body, { status: up.status, headers: out(up) });
  // Antwort unverändert weiterstreamen, nebenbei den Verbrauch lesen und abbuchen
  const [mine, theirs] = up.body.tee(), bills = [];
  // Vorschuss auf die Ausgabe: ein Viertel von max_tokens (höchstens 8000) – falls die Abrechnung am Ende ausfällt
  const advance = Math.min(8000, Math.ceil((body.max_tokens || 0) / 4));
  const bill = meter(theirs, up.headers.get('content-type'), (part) => { bills.push(Promise.resolve(store.charge(who.u, body.model, part)).catch(() => 0)); }, { advance })
    .then(() => Promise.all(bills)).catch(() => 0);
  if (deps.waitUntil) deps.waitUntil(bill);
  return new Response(mine, { status: up.status, headers: out(up) });
}

/* Neues Sprachprofil: Claude (Opus) schreibt es einmal, der Server prüft und speichert es für alle.
   Die Antwort ist ein Strom aus JSON-Zeilen: {"n": Zeichen bisher} …, am Ende {"done":true,"profile":…} oder {"error":…}. */
async function makeLang(req, env, deps, auth) {
  if (!env.ANTHROPIC_API_KEY) return json(500, err('setup', 'Auf dem Server fehlt der API-Key (Secret ANTHROPIC_API_KEY).'), req, env);
  let body = {};
  try { body = JSON.parse((await req.text()) || '{}') || {}; } catch (e) { return json(400, err('bad_json', 'Ungültige Anfrage.'), req, env); }
  const store = deps.store(), st = await store.langStart(auth, String(body.code || ''), !!body.force);
  if (!st.ok) { if (st.status === 401) await slow(); return json(st.status, st.body, req, env); }
  if (st.profile) return json(200, { done: true, profile: st.profile, existed: true }, req, env);

  const enc = new TextEncoder(), pipe = new TransformStream(), w = pipe.writable.getWriter();
  const send = (o) => w.write(enc.encode(JSON.stringify(o) + '\n')).catch(() => {});
  const job = (async () => {
    let usage = null, finished = false, t0 = Date.now();
    // Ohne Streaming von Claude (spart Rechenzeit im Worker); die App bekommt alle 2 s ein Lebenszeichen für den Fortschrittsbalken
    const tick = setInterval(() => send({ n: Math.round((Date.now() - t0) / 1000 * 70) }), 2000);
    try {
      send({ n: 0 });
      const up = await deps.fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: st.model, max_tokens: st.maxTokens, messages: [{ role: 'user', content: st.prompt }] })
      });
      const raw = await up.text();
      let j = null;
      try { j = JSON.parse(raw); } catch (e) { j = null; }
      if (!up.ok || !j) throw new Error('Claude antwortet mit ' + up.status + ' ' + raw.slice(0, 160));
      usage = j.usage || null;
      const text = (j.content || []).filter(c => c && c.type === 'text').map(c => c.text).join('');
      clearInterval(tick);
      const fin = await store.langFinish(st.u, st.code, text, usage || { output_tokens: Math.ceil(text.length / 3) });
      finished = true;
      await send(fin.ok ? { done: true, profile: fin.profile } : { error: fin.body.error });
    } catch (e) {
      clearInterval(tick);
      if (!finished) await store.langAbort(st.u, st.code, usage).catch(() => {});
      await send({ error: { type: 'lang_failed', message: 'Das Sprachprofil konnte gerade nicht erstellt werden. Bitte später noch einmal versuchen.', detail: String((e && e.message) || e).slice(0, 200) } });
    } finally {
      w.close().catch(() => {});
    }
  })();
  if (deps.waitUntil) deps.waitUntil(job);
  return new Response(pipe.readable, { status: 200, headers: Object.assign({ 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' }, corsHeaders(req, env)) });
}

/* Antwort nachprüfen: Die App hält eine Antwort für falsch, ein kleines Modell (Haiku) schaut noch einmal hin.
   Antwort: {ok: true|false} (cached: schon von jemandem mit derselben Karte geprüft) oder {skip: true}, wenn gerade nicht geprüft werden kann. */
async function checkAnswer(req, env, deps, auth) {
  if (!env.ANTHROPIC_API_KEY) return json(200, { skip: true }, req, env);
  let body = {};
  try { body = JSON.parse((await req.text()) || '{}') || {}; } catch (e) { return json(400, err('bad_json', 'Ungültige Anfrage.'), req, env); }
  const store = deps.store(), st = await store.checkStart(auth, body);
  if (!st.ok) { if (st.status === 401) await slow(); return json(st.status, st.body, req, env); }
  if (st.cached) return json(200, { ok: st.verdict, cached: true }, req, env);
  let verdict = null, usage = null;
  try {
    const call = (noThink) => deps.fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify(Object.assign({ model: st.model, max_tokens: st.maxTokens, messages: [{ role: 'user', content: st.prompt }] }, noThink ? { thinking: { type: 'disabled' } } : {}))
    });
    let up = await call(true), raw = await up.text();
    if (up.status === 400 && /think/i.test(raw)) { up = await call(false); raw = await up.text(); }   // Modell kennt den Schalter nicht
    const j = JSON.parse(raw);
    if (up.ok && j) {
      usage = j.usage || null;
      verdict = parseVerdict((j.content || []).filter(c => c && c.type === 'text').map(c => c.text).join(''));
    }
  } catch (e) { verdict = null; }
  await store.checkFinish(st.u, st.key, st.ans, verdict, usage);
  return json(200, verdict === null ? { skip: true } : { ok: verdict }, req, env);
}

/* Sprachausgabe: {tl, text} → MP3. Schon erzeugte Aufnahmen kommen aus dem Cache oder dem Durable Object, neue von Google. */
async function speak(req, env, deps, auth) {
  if (!env.GOOGLE_TTS_KEY) return json(503, err('tts_off', 'Die Sprachausgabe ist auf dem Server nicht eingerichtet.'), req, env);
  let body = {};
  try { body = JSON.parse((await req.text()) || '{}') || {}; } catch (e) { return json(400, err('bad_json', 'Ungültige Anfrage.'), req, env); }
  const lang = TTS_LANG[String(body.tl || '')], text = cleanTts(body.text);
  if (!lang) return json(404, err('tts_lang', 'Für diese Sprache gibt es keine Stimme auf dem Server.'), req, env);
  if (!text) return json(400, err('bad_text', 'Kein Text.'), req, env);
  const key = await ttsKey(lang, text), audio = (bytes) => new Response(bytes, { status: 200,
    headers: Object.assign({ 'content-type': 'audio/mpeg', 'cache-control': 'private, max-age=31536000' }, corsHeaders(req, env)) });
  const edge = typeof caches !== 'undefined' && caches.default ? caches.default : null, ck = new Request('https://tts.recap.invalid/' + key);
  if (edge) { try { const hit = await edge.match(ck); if (hit) return audio(await hit.arrayBuffer()); } catch (e) { /* Cache ist nur Beschleunigung */ } }
  const store = deps.store(), st = await store.ttsStart(auth, key);
  if (!st.ok) { if (st.status === 401) await slow(); return json(st.status, st.body, req, env); }
  let b64 = st.audio;
  if (!b64) {
    const r = await synth(deps.fetch, env.GOOGLE_TTS_KEY, lang, text);
    if (!r.audio) return json(502, { error: { type: 'tts_failed', message: 'Google hat keine Aufnahme geliefert (' + r.error + ').', detail: r.detail } }, req, env);
    b64 = r.audio;
    await store.ttsPut(key, b64);
  }
  const bytes = fromB64(b64);
  if (edge && deps.waitUntil) deps.waitUntil(edge.put(ck, new Response(bytes, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=2592000' } })).catch(() => {}));
  return audio(bytes);
}
