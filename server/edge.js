// Schedario-Server – Eingang: App ausliefern, Zugangscode prüfen, Claude weiterreichen, Rest an das Durable Object.
export const ALLOW_HEADERS = 'content-type, x-schedario-code, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access';

function origins(env, req) {
  const own = new URL(req.url).origin;
  return [own].concat(String(env.ORIGINS || 'https://linusedelmann.github.io').split(',').map(s => s.trim()).filter(Boolean));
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
/* gleich lange Strings in konstanter Zeit vergleichen */
function same(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

/* deps: {fetch, store: () => Stub mit api(method, path, text) und tick()} */
export async function handleFetch(req, env, deps) {
  const url = new URL(req.url), path = url.pathname;
  if (path.indexOf('/api/') !== 0) return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Nicht gefunden', { status: 404 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req, env) });
  if (path === '/api/hello') return json(200, { schedario: true }, req, env);

  const code = String(env.ZUGANGSCODE || '');
  if (code.length < 10) return json(500, { error: { type: 'setup', message: 'Auf dem Server fehlt der Zugangscode (Secret ZUGANGSCODE, mindestens 10 Zeichen).' } }, req, env);
  if (!same(req.headers.get('x-schedario-code'), code)) {
    await new Promise(r => setTimeout(r, 400));   // Raten bremsen
    return json(401, { error: { type: 'schedario_code', message: 'Der Zugangscode stimmt nicht.' } }, req, env);
  }

  // Claude: Anfrage mit dem API-Key des Servers weiterreichen, Antwort (Stream) unverändert zurück
  if (path === '/api/v1/messages' || path === '/api/v1/models') {
    if (!env.ANTHROPIC_API_KEY) return json(500, { error: { type: 'setup', message: 'Auf dem Server fehlt der API-Key (Secret ANTHROPIC_API_KEY).' } }, req, env);
    if ((path === '/api/v1/messages') !== (req.method === 'POST')) return json(405, { error: { type: 'method', message: 'Methode nicht erlaubt.' } }, req, env);
    const h = { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': req.headers.get('anthropic-version') || '2023-06-01', 'content-type': 'application/json' };
    if (req.headers.get('anthropic-beta')) h['anthropic-beta'] = req.headers.get('anthropic-beta');
    let up;
    try {
      const body = req.method === 'POST' ? await req.arrayBuffer() : undefined;
      up = await deps.fetch('https://api.anthropic.com' + path.slice(4) + url.search, { method: req.method, headers: h, body });
    } catch (e) {
      return json(502, { error: { type: 'upstream', message: 'Der Server erreicht Claude gerade nicht.' } }, req, env);
    }
    const out = Object.assign({ 'cache-control': 'no-store' }, corsHeaders(req, env));
    ['content-type', 'retry-after', 'request-id'].forEach(k => { const v = up.headers.get(k); if (v) out[k] = v; });
    return new Response(up.body, { status: up.status, headers: out });
  }

  const text = req.method === 'POST' ? await req.text() : '';
  if (text.length > 8e6) return json(413, { error: { type: 'too_big', message: 'Zu viele Daten auf einmal.' } }, req, env);
  const r = await deps.store().api(req.method, path, text);
  return json(r.status, r.body, req, env);
}
