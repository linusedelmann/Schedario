// Recap-Server – Web Push (RFC 8291 Verschlüsselung, RFC 8292 VAPID), nur WebCrypto, keine Pakete.
const enc = new TextEncoder();

export function b64u(bytes) {
  let s = '';
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat(...parts) {
  const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/* Neues VAPID-Schlüsselpaar (einmalig, wird auf dem Server gespeichert) */
export async function makeVapid() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKey: b64u(pub), privateJwk: jwk };
}

/* VAPID-Token (JWT, ES256) für den Push-Dienst */
export async function vapidJwt(endpoint, vapid, subject, nowMs) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(header + '.' + claims)));
  return header + '.' + claims + '.' + b64u(sig);
}

/* Nachricht für ein Abo verschlüsseln (aes128gcm, ein Datensatz) */
export async function encryptPayload(sub, text) {
  const uaPublic = unb64u(sub.keys.p256dh), authSecret = unb64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const plain = concat(enc.encode(text), new Uint8Array([2]));   // 0x02 = letzter Datensatz
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));
  const rs = new Uint8Array([0, 0, 16, 0]);   // Datensatzgröße 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

/* Push senden. Ergebnis: {ok, status, gone, reason} – gone = Abo existiert nicht mehr (oder gehört zu einem anderen Schlüssel).
   Nur die Pflicht-Kopfzeilen: Topic und Urgency sind freiwillig, und Apple lehnt sie manchmal mit 400 ab.
   jwt: schon fertiges Token (Apple möchte es höchstens einmal pro Stunde neu). */
export async function sendPush(sub, payload, vapid, subject, fetchImpl, nowMs, ttl = 6 * 3600, jwt = null) {
  const body = await encryptPayload(sub, JSON.stringify(payload));
  const t = jwt || await vapidJwt(sub.endpoint, vapid, subject, nowMs);
  const res = await fetchImpl(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      TTL: String(ttl), Authorization: 'vapid t=' + t + ', k=' + vapid.publicKey
    },
    body
  });
  let detail = '', reason = '';
  if (!res.ok) {
    try { detail = (await res.text()).slice(0, 300); } catch (e) { /* egal */ }
    try { reason = String(JSON.parse(detail).reason || ''); } catch (e) { reason = ''; }
  }
  const gone = res.status === 404 || res.status === 410 || reason === 'VapidPkHashMismatch';
  return { ok: res.ok, status: res.status, gone, reason, detail };
}
