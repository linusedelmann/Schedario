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
export const GUEST_MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'];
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
  if (GUEST_MODELS.indexOf(b.model) < 0) return 'Dieses Modell ist hier nicht freigegeben. Bitte in den Optionen Sonnet oder Haiku wählen.';
  for (const k in b) if (GUEST_KEYS.indexOf(k) < 0) return 'Diese Art von Anfrage ist hier nicht freigegeben (' + k + ').';
  if (!(b.max_tokens > 0 && b.max_tokens <= GUEST_MAX_TOKENS)) return 'Zu viele Tokens auf einmal angefragt.';
  return null;
}

/* Verbrauch aus einer Claude-Antwort lesen (Stream oder JSON) und schrittweise abrechnen:
   bill(teil) bekommt zuerst die Eingabe (sobald Claude anfängt), dann die Ausgabe in Stücken.
   So geht auch bei einem abgebrochenen Stream nichts verloren. Gibt den Gesamtverbrauch zurück. */
export async function meter(stream, type, bill) {
  const reader = stream.getReader(), dec = new TextDecoder(), STEP = 2000;
  let buf = '', usage = null, done = false, chars = 0, paid = 0, prompt = 0;
  const pay = (u) => { if (bill) bill(u); };
  const line = (l) => {
    if (l.indexOf('data:') !== 0) return;
    let ev;
    try { ev = JSON.parse(l.slice(5).trim()); } catch (e) { return; }
    if (ev.type === 'message_start' && ev.message && ev.message.usage) {
      usage = Object.assign({}, ev.message.usage);
      prompt = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
      pay({ input_tokens: usage.input_tokens || 0, cache_creation_input_tokens: usage.cache_creation_input_tokens || 0, cache_read_input_tokens: usage.cache_read_input_tokens || 0, output_tokens: 0, start: true });
    } else if (ev.type === 'message_delta' && ev.usage) { usage = Object.assign(usage || {}, ev.usage); done = true; }
    else if (ev.type === 'content_block_delta' && ev.delta) {
      chars += String(ev.delta.text || ev.delta.thinking || ev.delta.partial_json || '').length;
      const est = Math.floor(chars / 3);
      if (usage && est - paid >= STEP) { pay({ output_tokens: est - paid, prompt }); paid = est; }
    }
  };
  const sse = /event-stream/.test(type || '');
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      buf += dec.decode(r.value, { stream: true });
      if (sse) { const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(line); }
    }
  } catch (e) { /* abgebrochen: mit dem rechnen, was da ist */ }
  if (!sse) {
    let j = null;
    try { j = JSON.parse(buf); } catch (e) { j = null; }
    if (j && j.usage) pay(Object.assign({ start: true }, j.usage));
    return j && j.usage ? j.usage : null;
  }
  if (buf) line(buf);
  if (!usage) return null;
  if (!done) usage.output_tokens = Math.max(usage.output_tokens || 0, Math.ceil(chars / 3));
  if ((usage.output_tokens || 0) !== paid) pay({ output_tokens: (usage.output_tokens || 0) - paid, prompt });   // Schätzung ausgleichen (auch nach unten)
  return usage;
}
