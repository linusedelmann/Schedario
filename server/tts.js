// Recap-Server – Sprachausgabe mit Google Cloud Text-to-Speech (Chirp 3: HD), jede Aufnahme nur einmal erzeugt.
// Gespeichert wird im Durable Object (für alle Konten) und zusätzlich im Cloudflare-Cache am Rand.
export const TTS_VERSION = 1;          // erhöhen, wenn Stimme oder Tempo wechseln: dann werden Aufnahmen neu erzeugt
export const TTS_VOICE = 'Aoede';      // Chirp-3-HD-Stimme (gibt es in allen unterstützten Sprachen)
export const TTS_RATE = 0.92;          // etwas langsamer als normal, zum Mitsprechen
export const TTS_MAX = 200;            // Zeichen pro Aufnahme
export const TTS_PER_DAY = 600;        // neue Aufnahmen pro Konto und Tag (schon gespeicherte zählen nicht)

/* App-Sprachcode → Google-Sprachcode. Sprachen ohne Eintrag liest das Handy selbst vor. */
export const TTS_LANG = {
  it: 'it-IT', fr: 'fr-FR', en: 'en-GB', es: 'es-ES', pt: 'pt-PT', pb: 'pt-BR', ja: 'ja-JP', zh: 'cmn-CN', de: 'de-DE',
  nl: 'nl-NL', sv: 'sv-SE', no: 'nb-NO', da: 'da-DK', is: 'is-IS', fi: 'fi-FI', et: 'et-EE', pl: 'pl-PL', cs: 'cs-CZ',
  sk: 'sk-SK', hu: 'hu-HU', ro: 'ro-RO', hr: 'hr-HR', sr: 'sr-RS', sl: 'sl-SI', bg: 'bg-BG', ru: 'ru-RU', uk: 'uk-UA',
  lt: 'lt-LT', lv: 'lv-LV', el: 'el-GR', tr: 'tr-TR', ca: 'ca-ES', eu: 'eu-ES', cy: 'cy-GB', ar: 'ar-XA', he: 'he-IL',
  hi: 'hi-IN', ur: 'ur-IN', bn: 'bn-IN', ko: 'ko-KR', vi: 'vi-VN', th: 'th-TH', id: 'id-ID', ms: 'ms-MY', tl: 'fil-PH',
  sw: 'sw-KE', af: 'af-ZA'
};
/* Diese Google-Sprachen haben Chirp-3-HD-Stimmen; die übrigen bekommen Googles Standardstimme der Sprache */
const CHIRP = 'ar-XA bn-IN bg-BG hr-HR cs-CZ da-DK nl-NL en-GB en-US et-EE fi-FI fr-FR de-DE el-GR he-IL hi-IN hu-HU id-ID it-IT ja-JP ko-KR lv-LV lt-LT cmn-CN nb-NO pl-PL pt-BR ro-RO ru-RU sr-RS sk-SK sl-SI es-ES sw-KE sv-SE th-TH tr-TR uk-UA ur-IN vi-VN'.split(' ');

export function cleanTts(t) {
  return String(t == null ? '' : t).replace(/\*+/g, '').replace(/_{2,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TTS_MAX);
}
/* Sehr kurze Einzelwörter (z. B. „qui“) liefert die HD-Stimme manchmal stumm oder wie eine Abkürzung; mit Punkt klappt es */
export const speakText = (text) => /^[^\s.!?…。！？]{1,4}$/u.test(text) ? text + '.' : text;
export async function ttsKey(lang, text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([TTS_VERSION, lang, TTS_VOICE, TTS_RATE, speakText(text)])));
  return [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
/* Eine Aufnahme bei Google bestellen; Ergebnis: MP3 als Base64 oder null */
export async function synth(fetcher, key, lang, text) {
  const ask = (voice) => fetcher('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ input: { text: speakText(text) }, voice, audioConfig: { audioEncoding: 'MP3', speakingRate: TTS_RATE } })
  });
  let r = CHIRP.indexOf(lang) >= 0 ? await ask({ languageCode: lang, name: lang + '-Chirp3-HD-' + TTS_VOICE }) : null;
  if (!r || r.status === 400) r = await ask({ languageCode: lang });   // keine HD-Stimme: Standardstimme der Sprache
  if (!r.ok) return { error: r.status, detail: (await r.text()).slice(0, 300) };
  const j = await r.json();
  if (!j || !j.audioContent || j.audioContent.length < 800) return { error: 502, detail: 'leere oder zu kurze Aufnahme' };   // < ca. 600 Byte: praktisch Stille
  return { audio: j.audioContent };
}
export function fromB64(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
