// Recap-Server – Claude-Preise und Kosten einer Anfrage.
// Preise in US-Dollar pro Million Tokens (Stand Dezember 2026, platform.claude.com/docs/en/about-claude/pricing).
// Tokens × Preis pro Million = Kosten in Millionstel Dollar (µ$) – so bleibt alles ganzzahlig.
export const PRICES = {
  'claude-sonnet-5-5': { in: 2, out: 10, cw: 2.5, cr: 0.10 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cw: 0.125, cr: 0.01, long: { over: 100000, in: 0.50, out: 2.50, cw: 0.625, cr: 0.05 } },
  'claude-opus-5-5': { in: 4, out: 20, cw: 5, cr: 0.20 },
  'claude-fable-5-2': { in: 10, out: 50, cw: 12.5, cr: 1 }
};
// Was Gäste nutzen dürfen (dein eigenes Konto darf alles)
export const GUEST_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
// Was eine Gast-Anfrage enthalten darf (keine Werkzeuge, keine Zusatzdienste)
export const GUEST_KEYS = ['model', 'max_tokens', 'messages', 'system', 'stream', 'thinking', 'temperature', 'top_p', 'top_k', 'stop_sequences', 'metadata'];
export const GUEST_MAX_TOKENS = 64000;

export function costMicro(model, u) {
  const p = PRICES[model];
  if (!p || !u) return 0;
  const inp = u.input_tokens || 0, cw = u.cache_creation_input_tokens || 0, cr = u.cache_read_input_tokens || 0, out = u.output_tokens || 0;
  const r = p.long && (u.prompt || inp + cw + cr) > p.long.over ? p.long : p;   // prompt: Länge der Anfrage, wenn nur Ausgabe abgerechnet wird
  return Math.ceil(inp * r.in + cw * r.cw + cr * r.cr + out * r.out);
}

/* Problem einer Gast-Anfrage als Text, sonst null */
export function guestProblem(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.messages)) return 'Ungültige Anfrage.';
  if (GUEST_MODELS.indexOf(b.model) < 0) return 'Dieses Modell ist hier nicht freigegeben.';
  for (const k in b) if (GUEST_KEYS.indexOf(k) < 0) return 'Diese Art von Anfrage ist hier nicht freigegeben (' + k + ').';
  if (!(b.max_tokens > 0 && b.max_tokens <= GUEST_MAX_TOKENS)) return 'Zu viele Tokens auf einmal angefragt.';
  return null;
}

/* Verbrauch aus einer Claude-Antwort lesen (Stream oder JSON) und abrechnen.
   Sparsam mit Rechenzeit (kostenloser Cloudflare-Plan: wenige Millisekunden CPU pro Anfrage):
   Der Stream wird NICHT Ereignis für Ereignis zerlegt. Gelesen werden nur der Anfang (message_start mit den
   Eingabe-Tokens) und das Ende (message_delta mit den Ausgabe-Tokens); dazwischen werden nur Bytes gezählt.
   bill(teil) bekommt:
   1. bei message_start die Eingabe und einen Vorschuss auf die Ausgabe (o.advance Tokens),
   2. unterwegs, falls die Antwort länger wird, weitere Abschläge (grob aus der Datenmenge geschätzt),
   3. am Ende die Differenz zur echten Zahl (auch nach unten).
   Bricht die Abrechnung unterwegs ab, ist so wenigstens der Vorschuss gebucht. Gibt den Verbrauch zurück. */
const BYTES_PER_TOKEN = 40;     // SSE: ~110 Bytes Hülle pro Ereignis, wenige Tokens pro Ereignis – vorsichtig geschätzt
const STEP = 4000;              // Abschlag alle so viele geschätzte Tokens
export async function meter(stream, type, bill, o) {
  const reader = stream.getReader(), advance = Math.max(0, (o && o.advance) | 0);
  const pay = (u) => { if (bill) bill(u); };
  const sse = /event-stream/.test(type || '');
  if (!sse) {
    const dec = new TextDecoder();
    let buf = '';
    try { for (;;) { const r = await reader.read(); if (r.done) break; buf += dec.decode(r.value, { stream: true }); } } catch (e) { /* abgebrochen */ }
    let j = null;
    try { j = JSON.parse(buf); } catch (e) { j = null; }
    if (j && j.usage) pay(Object.assign({ start: true }, j.usage));
    return j && j.usage ? j.usage : null;
  }
  const headDec = new TextDecoder();
  let head = '', usage = null, prompt = 0, paid = 0, bytes = 0, tail = new Uint8Array(0);
  const startFrom = (txt) => {
    const i = txt.indexOf('"message_start"');
    if (i < 0) return false;
    const m = /"usage"\s*:\s*(\{[^{}]*\})/.exec(txt.slice(i, i + 4000));
    if (!m) return false;
    try { usage = JSON.parse(m[1]); } catch (e) { return false; }
    prompt = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
    paid = advance;
    pay({ input_tokens: usage.input_tokens || 0, cache_creation_input_tokens: usage.cache_creation_input_tokens || 0, cache_read_input_tokens: usage.cache_read_input_tokens || 0, output_tokens: advance, prompt, start: true });
    return true;
  };
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      const v = r.value;
      bytes += v.byteLength;
      if (!usage && head.length < 16000) { head += headDec.decode(v, { stream: true }); startFrom(head); }
      // nur die letzten Bytes aufheben, dort steht am Ende message_delta
      if (v.byteLength >= 4096) tail = v.slice(-4096);
      else { const t = new Uint8Array(Math.min(4096, tail.byteLength + v.byteLength)), keep = t.byteLength - v.byteLength; t.set(tail.subarray(tail.byteLength - keep)); t.set(v, keep); tail = t; }
      const est = Math.floor(bytes / BYTES_PER_TOKEN);
      if (usage && est - paid >= STEP) { pay({ output_tokens: est - paid, prompt }); paid = est; }
    }
  } catch (e) { /* abgebrochen: mit dem rechnen, was da ist */ }
  if (!usage) return null;
  const end = new TextDecoder().decode(tail), k = end.lastIndexOf('"message_delta"');
  let out = null;
  if (k >= 0) { const m = /"output_tokens"\s*:\s*(\d+)/.exec(end.slice(k)); if (m) out = parseInt(m[1], 10); }
  if (out == null) out = Math.max(paid, Math.ceil(bytes / BYTES_PER_TOKEN));   // kein Ende gesehen: Schätzung, nie weniger als schon gebucht
  usage.output_tokens = out;
  if (out !== paid) pay({ output_tokens: out - paid, prompt });   // ausgleichen (auch nach unten)
  return usage;
}
