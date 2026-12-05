// Recap-Server – Sprachprofile: Welche Sprachen es gibt, wie Claude ein neues Profil erstellt und wie es geprüft wird.
// Ein Profil beschreibt eine Zielsprache für die App (Artikel, Genus, Personen, Sonderzeichen …) und enthält die
// Beispiele für den Import-Prompt. Es wird pro Sprache nur einmal erstellt und dann für alle Konten gespeichert.

export const LANG_MODEL = 'claude-opus-5-5';
export const LANG_MAX_TOKENS = 20000;
// In der App fest eingebaut – dafür wird nie ein Profil erstellt
export const BUILTIN = ['it', 'fr', 'en', 'es', 'pt', 'pb', 'ja', 'zh'];

// Sprachen, für die ein Profil erstellt werden darf: Code → [Deutsch, Englisch]
export const LANG_LIST = {
  it: ['Italienisch', 'Italian'], fr: ['Französisch', 'French'], en: ['Englisch', 'English'], es: ['Spanisch', 'Spanish'],
  pt: ['Portugiesisch (Portugal)', 'Portuguese (Portugal)'], pb: ['Portugiesisch (Brasilien)', 'Portuguese (Brazil)'], ja: ['Japanisch', 'Japanese'], zh: ['Chinesisch', 'Chinese (Mandarin)'],
  de: ['Deutsch', 'German'], nl: ['Niederländisch', 'Dutch'], sv: ['Schwedisch', 'Swedish'], no: ['Norwegisch', 'Norwegian (Bokmål)'],
  da: ['Dänisch', 'Danish'], is: ['Isländisch', 'Icelandic'], fi: ['Finnisch', 'Finnish'], et: ['Estnisch', 'Estonian'],
  pl: ['Polnisch', 'Polish'], cs: ['Tschechisch', 'Czech'], sk: ['Slowakisch', 'Slovak'], hu: ['Ungarisch', 'Hungarian'],
  ro: ['Rumänisch', 'Romanian'], hr: ['Kroatisch', 'Croatian'], sr: ['Serbisch', 'Serbian'], sl: ['Slowenisch', 'Slovenian'],
  bg: ['Bulgarisch', 'Bulgarian'], ru: ['Russisch', 'Russian'], uk: ['Ukrainisch', 'Ukrainian'], lt: ['Litauisch', 'Lithuanian'],
  lv: ['Lettisch', 'Latvian'], el: ['Griechisch', 'Greek'], sq: ['Albanisch', 'Albanian'], tr: ['Türkisch', 'Turkish'],
  ca: ['Katalanisch', 'Catalan'], eu: ['Baskisch', 'Basque'], ga: ['Irisch', 'Irish'], cy: ['Walisisch', 'Welsh'],
  la: ['Latein', 'Latin'], eo: ['Esperanto', 'Esperanto'], ar: ['Arabisch', 'Arabic'], he: ['Hebräisch', 'Hebrew'],
  fa: ['Persisch', 'Persian'], hi: ['Hindi', 'Hindi'], ur: ['Urdu', 'Urdu'], bn: ['Bengalisch', 'Bengali'],
  ko: ['Koreanisch', 'Korean'], vi: ['Vietnamesisch', 'Vietnamese'], th: ['Thailändisch', 'Thai'], id: ['Indonesisch', 'Indonesian'],
  ms: ['Malaiisch', 'Malay'], tl: ['Tagalog', 'Tagalog'], sw: ['Swahili', 'Swahili'], ka: ['Georgisch', 'Georgian'],
  hy: ['Armenisch', 'Armenian'], ku: ['Kurdisch (Kurmandschi)', 'Kurdish (Kurmanji)'], af: ['Afrikaans', 'Afrikaans']
};

const RESERVED = ['k', 'm', 'g', 'det', 'indet', 'pl', 'plalt', 'plinfo', 'alt', 'info', 'src', 'thema', 'def', 'inf', 'formen', 'forms', 'tempus',
  'satz', 'a', 'q', 'kurz', 'items', 'sprache', 'typ', 'wort', 'w', 'it'];

/* Beispielprofil im Prompt (Spanisch, wie in der App eingebaut) */
export const EXAMPLE =
{
 "code": "es",
 "de": "Spanisch",
 "en": "Spanish",
 "self": "español",
 "flag": "ES",
 "dir": "ltr",
 "spaces": true,
 "genders": [
  "m",
  "f"
 ],
 "dets": [
  "el",
  "la"
 ],
 "indets": [
  "un",
  "una"
 ],
 "plArts": [
  "los",
  "las"
 ],
 "articles": [
  "el",
  "la",
  "los",
  "las",
  "un",
  "una",
  "unos",
  "unas"
 ],
 "persons": [
  "yo",
  "tú",
  "él / ella / usted",
  "nosotros",
  "vosotros",
  "ellos / ellas / ustedes"
 ],
 "personsArePronouns": true,
 "pronouns": [
  "yo",
  "tú",
  "él",
  "ella",
  "usted",
  "nosotros",
  "nosotras",
  "vosotros",
  "vosotras",
  "ellos",
  "ellas",
  "ustedes"
 ],
 "elide": [],
 "infEndings": [
  "ar",
  "er",
  "ir",
  "ír",
  "arse",
  "erse",
  "irse",
  "írse"
 ],
 "accents": [
  "á",
  "é",
  "í",
  "ó",
  "ú",
  "ñ",
  "ü",
  "¿",
  "¡"
 ],
 "s": {
  "genus": "masculino / femenino",
  "det": "artículo determinado",
  "indet": "artículo indeterminado",
  "meaning": "significado",
  "plural": "plural",
  "def": "¿Qué palabra?"
 },
 "tense": "Presente",
 "done": "¡Hecho!",
 "rules": [
  {
   "det": "el",
   "g": "f",
   "de": "Feminine Nomen mit betontem a- oder ha- am Anfang haben im Singular el und un: el agua, un hacha. Im Plural wieder las.",
   "en": "Feminine nouns beginning with a stressed a- or ha- take el and un in the singular: el agua, un hacha. The plural is las again."
  }
 ],
 "extra": [],
 "prompt": {
  "teacher": "Spanischlehrer",
  "pool": [
   "el desayuno",
   "la comida",
   "la cena"
  ],
  "expr": [
   "Ausdrücke mit tener",
   "Expressions with tener",
   "Auf Spanisch, mit tener",
   "In Spanish, with tener",
   "Tiene hambre."
  ],
  "ask": "¿Cuántos años tienes?",
  "opp": [
   [
    "abierto",
    "cerrado",
    "offen ↔ geschlossen",
    "open ↔ closed"
   ],
   [
    "cansado",
    "descansado",
    "müde ↔ ausgeruht",
    "tired ↔ rested"
   ],
   [
    "temprano",
    "tarde",
    "früh ↔ spät",
    "early ↔ late"
   ]
  ],
  "oppEx": "Adjektive (grande – pequeño), Adverbien und Präpositionen (siempre – nunca, con – sin, encima – debajo), Verben (abrir – cerrar, llegar – salir) und Nomen mit Artikel (la entrada – la salida, el día – la noche)",
  "oppAmbig": "viejo – nuevo oder joven, perder – ganar oder encontrar",
  "nounAns": "el gimnasio, el reloj",
  "verb": [
   "hablar",
   "sprechen",
   "to speak",
   "Presente",
   [
    "hablo",
    "hablas",
    "habla",
    "hablamos",
    "habláis",
    "hablan"
   ],
   "regelmäßig, -ar",
   "regular, -ar"
  ],
  "persons": "yo, tú, él/ella/usted, nosotros, vosotros, ellos/ellas/ustedes",
  "refl": "me lavo, te lavas, …",
  "pronouns": "ohne Subjektpronomen",
  "noun": [
   "amigo",
   "m",
   "el",
   "un",
   "los amigos",
   "der Freund",
   "the friend"
  ],
  "genusSpec": "g = \"m\", \"f\" oder \"m/f\". ",
  "nounSpec": "det = el | la (bei m/f z. B. \"el/la\"; feminine Nomen mit betontem a- wie agua: det \"el\", indet \"un\"). indet = un | una. ",
  "plSpec": "pl = Plural mit bestimmtem Artikel (los, las), immer angeben; nur weglassen, wenn das Wort keinen gebräuchlichen Plural hat. ",
  "alt": "bici",
  "plinfo": "-z wird zu -ces",
  "voc": [
   "buenos días",
   "guten Morgen; guten Tag",
   "good morning"
  ],
  "ruleTheme": [
   "Bestimmter Artikel",
   "Definite article"
  ],
  "rule": [
   "Welcher bestimmte Artikel steht vor femininen Nomen, die mit betontem *a-* beginnen, z. B. *agua*?",
   "Which definite article goes before feminine nouns beginning with a stressed *a-*, such as *agua*?",
   "**el** – *el agua, el águila, el hambre* (im Plural *las aguas*)",
   "el"
  ],
  "cloze": [
   "Mañana ___ al cine con mis amigos.",
   "voy",
   "Morgen gehe ich mit meinen Freunden ins Kino.",
   "Tomorrow I am going to the cinema with my friends.",
   "ir: voy, vas, va …",
   "ir: voy, vas, va …"
  ],
  "clozeTheme": [
   "Unregelmäßige Verben",
   "Irregular verbs"
  ],
  "trans": [
   "Hoy como una pizza.",
   "Setze ins pretérito perfecto.",
   "Put into the pretérito perfecto.",
   "Hoy he comido una pizza."
  ],
  "def": [
   "darse prisa",
   "sich beeilen",
   "to hurry",
   "hacer algo rápidamente"
  ],
  "rulesFrom": "z. B. ser oder estar; es la una / son las dos; tú oder usted; el sábado = am Samstag, los sábados = samstags; Verneinung mit no … nunca",
  "check": "Akzente (está, café, tú – tu), ñ, umgekehrte Frage- und Ausrufezeichen (¿…?, ¡…!), Angleichung der Adjektive",
  "rulesWhen": "z. B. wann el, la, los, las und un, una stehen; ser oder estar; was die Endungen -o, -a über das Genus sagen; die Endungen einer Konjugation",
  "traps": "z. B. Maskulina auf -a (el día, el problema); stammverändernde Verben (e → ie, o → ue); ser und estar; Akzente, die die Bedeutung ändern (tú – tu, sí – si)",
  "tenses": {
   "b1": "pretérito perfecto, pretérito indefinido und imperfecto (und wann welches), futuro simple, Objektpronomen (lo, la, le, se lo), Komparativ und Superlativ, Relativsätze mit que und donde",
   "b2": "presente de subjuntivo, condicional, Bedingungssätze mit si, Passiv (ser + participio, pasiva refleja), indirekte Rede, gerundio, Konnektoren (aunque, para que, a pesar de)",
   "c1": "imperfecto und pluscuamperfecto de subjuntivo, Zeitenfolge, irreale Bedingungssätze, Nominalisierungen, Konnektoren und Register (formell, umgangssprachlich), Redewendungen"
  },
  "tenseNames": "\"Pretérito indefinido\", \"Imperfecto\", \"Presente de subjuntivo\"",
  "colloc": "tomar una decisión, tener cuidado"
 },
 "starter": [
  {
   "k": "nomen",
   "es": "amigo",
   "g": "m",
   "det": "el",
   "indet": "un",
   "pl": "los amigos",
   "m": "der Freund",
   "info": "Nomen-Karten: Genus, Artikel und Bedeutung – später fragt die App auch den Plural."
  },
  {
   "k": "verb",
   "inf": "ser",
   "m": "sein",
   "tempus": "Presente",
   "formen": [
    "soy",
    "eres",
    "es",
    "somos",
    "sois",
    "son"
   ],
   "info": "Verb-Karten: erst die ganze Tabelle, danach einzelne Formen in zufälliger Reihenfolge."
  },
  {
   "k": "muster",
   "thema": "Essen und Trinken",
   "q": "Auf Spanisch, mit Artikel",
   "sprache": "de-es",
   "info": "Themenkarten bündeln zusammengehörige Wörter. Jede Runde fragt 2 bis 3 davon, neue und zuletzt falsche zuerst.",
   "items": [
    {
     "f": "das Frühstück",
     "a": "el desayuno"
    },
    {
     "f": "das Mittagessen",
     "a": "la comida",
     "alt": [
      "el almuerzo"
     ]
    },
    {
     "f": "das Abendessen",
     "a": "la cena"
    },
    {
     "f": "das Wasser",
     "a": "el agua"
    },
    {
     "f": "das Brot",
     "a": "el pan"
    }
   ]
  },
  {
   "k": "muster",
   "thema": "Gegenteile · Eigenschaften",
   "q": "Was ist das Gegenteil?",
   "sprache": "es-es",
   "beidseitig": true,
   "info": "Gegenteile werden in beide Richtungen gefragt.",
   "items": [
    {
     "f": "grande",
     "a": "pequeño",
     "g": "groß ↔ klein"
    },
    {
     "f": "abierto",
     "a": "cerrado",
     "g": "offen ↔ geschlossen"
    },
    {
     "f": "caliente",
     "a": "frío",
     "g": "warm, heiß ↔ kalt"
    }
   ]
  },
  {
   "k": "regel",
   "thema": "Bestimmter Artikel",
   "q": "Welcher bestimmte Artikel steht vor femininen Nomen, die mit betontem *a-* beginnen, z. B. *agua*?",
   "a": "**el** – *el agua, el águila, el hambre* (im Plural *las aguas*)",
   "kurz": [
    "el"
   ],
   "info": "Regel-Karten fragen die Grammatik hinter den Beispielen ab."
  },
  {
   "k": "luecke",
   "thema": "Unregelmäßige Verben",
   "satz": "Mañana ___ al cine con mis amigos.",
   "a": "voy",
   "m": "Morgen gehe ich mit meinen Freunden ins Kino.",
   "info": "ir: voy, vas, va … Lückensätze: Die Regel im Satz anwenden."
  }
 ]
};

/* Auftrag an Claude für ein neues Profil */
export function langPrompt(code) {
  const n = LANG_LIST[code] || [code, code];
  return [
    'Du erstellst ein Sprachprofil für Recap, eine Karteikarten-App für Erwachsene, die eine Fremdsprache im Unterricht lernen (Volkshochschule, Sprachkurs).',
    'Die Lernenden sprechen Deutsch (manche Englisch). Neue Zielsprache: ' + n[0] + ' (' + n[1] + ', ISO-Code "' + code + '").',
    '',
    'Das Profil steuert zweierlei:',
    '1. Wie die App Karten baut und Antworten prüft: Artikel, Genus, Personen für die Konjugation, Pronomen, Sonderzeichen für die Tastaturleiste.',
    '2. Den Prompt, mit dem Claude später aus Unterrichtsmaterial Lernkarten erzeugt (Feld "prompt"): Beispiele und Hinweise in der Zielsprache, Erklärtexte auf Deutsch.',
    '',
    'Hier das Profil für Spanisch als Muster. Erstelle das Profil für ' + n[0] + ' genau in diesem Format, mit denselben Feldern:',
    JSON.stringify(EXAMPLE, null, 1),
    '',
    'FELDER',
    '- code: "' + code + '". de, en: Name der Sprache auf Deutsch und Englisch ("' + n[0] + '", "' + n[1] + '"). self: Name in der Sprache selbst. flag: Ländercode (zwei Großbuchstaben).',
    '- dir: "ltr" oder "rtl" (Arabisch, Hebräisch, Persisch, Urdu). spaces: false, wenn Wörter nicht durch Leerzeichen getrennt werden (z. B. Thai).',
    '- genders: grammatische Genera aus "m", "f", "n", "c" (Utrum); [] wenn die Sprache kein Genus hat.',
    '- dets / indets: bestimmte bzw. unbestimmte Artikel im Singular, die man bei einem Nomen abfragen kann (Auswahlknöpfe); [] wenn es keine gibt oder sie nicht vor dem Nomen stehen (z. B. angehängte Artikel wie im Schwedischen, Rumänischen, Bulgarischen: dann [] und die Formen über "rules"/"traps" im Prompt erklären).',
    '- plArts: Artikel im Plural. articles: alle Artikelformen, die vor einem Nomen stehen können und beim Vergleich von Antworten entfernt werden; Formen mit Apostroph enden auf \' (z. B. "l\'").',
    '- persons: Beschriftungen der Konjugationstabelle in Reihenfolge (höchstens 8). Bei Personalformen die Pronomen ("ja", "ty", "on / ona / ono" …). Gibt es keine Personalformen, aber feste Grundformen (z. B. Japanisch), deren Namen und personsArePronouns: false. Gibt es gar keine Konjugation (z. B. Chinesisch), [] – dann kein "verb" im prompt.',
    '- pronouns: alle Subjektpronomen als einzelne Wörter (werden aus getippten Antworten entfernt). elide: Verkürzungen vor Vokal, z. B. [{"i":0,"before":"aeiouh","as":"j\'"}]; meist [].',
    '- infEndings: typische Endungen der Grundform (Infinitiv); [] wenn es keine gibt. accents: Sonderzeichen für die Tastaturleiste (höchstens 20, einzelne Zeichen); [] bei eigener Schrift, die man ohnehin mit einer eigenen Tastatur tippt.',
    '- s: Fachbegriffe in der Zielsprache (genus, det, indet, meaning, plural, def = Frage "Welches Wort?"); leer lassen, was es nicht gibt.',
    '- tense: Name des Präsens bzw. der Grundformen in der Zielsprache. done: kurzer Ausruf "Geschafft!" in der Zielsprache.',
    '- rules: Erklärungen zu Artikelformen, die die App bei einem Nomen anzeigt: [{"det":"…","g":"m|f|n"(optional),"de":"…","en":"…"}]; meist [] oder 1 bis 3 Einträge.',
    '- extra: Zusatzangaben, die bei Wörtern abgefragt werden, wenn die Schrift allein nicht reicht: z. B. Umschrift bei nicht lateinischer Schrift, die man nicht aussprechen kann, Aspektpartner bei russischen Verben (höchstens 3). Form: {"key":"kleinbuchstaben","de":"…","en":"…","s":"Begriff in der Zielsprache","alt":true wenn die Angabe auch als Antwort gelten soll,"on":["nomen","verb","vokabel"],"spec":"Anweisung für den Import, beginnt mit dem Schlüssel in Anführungszeichen"}. Für Sprachen mit lateinischer Schrift meist []. Wenn extra gesetzt ist, zeige die Schlüssel in prompt.nounExtra / verbExtra / vocExtra.',
    '- starter: 4 bis 6 Beispielkarten für das Beispieldeck neuer Konten, im Format des Imports (wie im Muster): ein "nomen", ein "verb" (bzw. "vokabel", wenn es keine Konjugation gibt), eine Themenkarte "muster" mit 5 Einträgen (Essen und Trinken), eine Gegenteil-Themenkarte (sprache "' + code + '-' + code + '", beidseitig, mit g), eine "regel" und ein "luecke". Die Zielsprache steht beim Nomen unter dem Schlüssel "' + code + '". Ganz einfache Wörter (A1). "info" = ein kurzer Satz auf Deutsch, der erklärt, wie die App diese Kartenart abfragt (wie im Muster).',
    '- starterB und starterC: genauso aufgebaut, aber für Niveau B1–B2 (z. B. Thema „Arbeit und Beruf“, Vergangenheitszeit, abstraktere Gegenteile) und C1–C2 (z. B. Thema „Meinung und Diskussion“, Konjunktiv oder vergleichbare Strukturen, Redewendungen). Gleiche Kartenarten, gleiche Felder, Wörter passend zum Niveau.',
    '- prompt: alle Felder wie im Muster, mit Beispielen in der Zielsprache und Erklärungen auf Deutsch. noun = [Wort, g, det, indet, Plural mit Artikel, Bedeutung deutsch mit Artikel, Bedeutung englisch mit "the"]; leere Strings, wo es nichts gibt. verb = [Infinitiv, deutsch, englisch, tempus, [Formen in der Reihenfolge von persons], Info deutsch, Info englisch]; weglassen, wenn persons leer ist. genusSpec, nounSpec, plSpec: vollständige Sätze, die erklären, welche Werte g, det, indet und pl haben (oder dass es sie nicht gibt). tenses: was auf B1, B2 und C1 dazukommt. verbSpec, verbLevel, focus, vocExtra, nounExtra, verbExtra: optional, nur wenn die Sprache sie braucht (siehe Beschreibung oben).',
    '',
    'Alle Beispiele müssen korrekt, typisch für Lehrbücher und zum Niveau A1 passend sein (außer tenses, trans, def). Schreibe Wörter der Zielsprache in ihrer üblichen Schrift.',
    'Antworte ausschließlich mit dem JSON-Objekt, ohne Einleitung, ohne Markdown, ohne Codeblock.'
  ].join('\n');
}

/* ---------- Prüfen ---------- */
const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max || 600) : '';
const strs = (v, max, len) => Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, len || 60)).slice(0, max || 20) : [];
const tuple = (v, n, len) => Array.isArray(v) && v.length === n && v.every(x => typeof x === 'string') ? v.map(x => x.trim().slice(0, len || 400)) : null;

/* Erstes JSON-Objekt aus Claudes Antwort */
export function extractJson(text) {
  const t = String(text || ''), a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
}

/* Gibt ein bereinigtes Profil zurück oder wirft einen Fehler mit kurzer Begründung */
export function cleanProfile(p, code) {
  const bad = (why) => { throw new Error(why); };
  if (!p || typeof p !== 'object') bad('kein Objekt');
  const P = p.prompt && typeof p.prompt === 'object' ? p.prompt : bad('prompt fehlt');
  const persons = strs(p.persons, 8, 40);
  const out = {
    code, de: str(p.de, 40) || (LANG_LIST[code] || [code])[0], en: str(p.en, 40) || (LANG_LIST[code] || [code, code])[1],
    self: str(p.self, 40), flag: str(p.flag, 3).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || code.toUpperCase(),
    dir: p.dir === 'rtl' ? 'rtl' : 'ltr', spaces: p.spaces !== false,
    genders: strs(p.genders, 4, 1).filter(x => /^(m|f|n|c)$/.test(x)),
    dets: strs(p.dets, 8, 12), indets: strs(p.indets, 8, 12), plArts: strs(p.plArts, 8, 12), articles: strs(p.articles, 30, 12),
    persons, personsArePronouns: p.personsArePronouns !== false, pronouns: strs(p.pronouns, 40, 20),
    elide: (Array.isArray(p.elide) ? p.elide : []).filter(e => e && Number.isInteger(e.i) && e.i >= 0 && e.i < persons.length && typeof e.as === 'string' && typeof e.before === 'string')
      .slice(0, 4).map(e => ({ i: e.i, before: e.before.slice(0, 40), as: e.as.slice(0, 8) })),
    infEndings: strs(p.infEndings, 20, 8), accents: strs(p.accents, 24, 3),
    s: {}, tense: str(p.tense, 40), done: str(p.done, 30),
    rules: (Array.isArray(p.rules) ? p.rules : []).filter(r => r && (typeof r.det === 'string' || typeof r.indet === 'string')).slice(0, 6)
      .map(r => { const o = { de: str(r.de, 300), en: str(r.en, 300) }; if (r.det) o.det = str(r.det, 12); if (r.indet) o.indet = str(r.indet, 12); if (/^(m|f|n|c)$/.test(r.g || '')) o.g = r.g; return o; }),
    extra: (Array.isArray(p.extra) ? p.extra : []).filter(e => e && /^[a-z]{2,12}$/.test(e.key || '') && RESERVED.indexOf(e.key) < 0 && e.key !== code && typeof e.de === 'string').slice(0, 3)
      .map(e => ({ key: e.key, de: str(e.de, 30), en: str(e.en, 30) || str(e.de, 30), s: str(e.s, 30), alt: !!e.alt, on: strs(e.on, 3, 8).filter(k => ['nomen', 'verb', 'vokabel'].indexOf(k) >= 0), spec: str(e.spec, 300) })),
    prompt: {}
  };
  const s0 = p.s && typeof p.s === 'object' ? p.s : {};
  ['genus', 'det', 'indet', 'meaning', 'plural', 'def'].forEach(k => { out.s[k] = str(s0[k], 40); });
  if (!out.de || !out.en) bad('Name fehlt');

  const Q = out.prompt, need = (k, v) => { if (v == null || v === '') bad('prompt.' + k + ' fehlt oder ist ungültig'); Q[k] = v; };
  need('teacher', str(P.teacher, 60));
  need('pool', tuple(P.pool, 3, 60));
  need('expr', tuple(P.expr, 5, 120));
  need('ask', str(P.ask, 120));
  const opp = (Array.isArray(P.opp) ? P.opp : []).map(x => tuple(x, 4, 80)).filter(Boolean).slice(0, 4);
  need('opp', opp.length ? opp : null);
  need('nounAns', str(P.nounAns, 120));
  need('noun', tuple(P.noun, 7, 120));
  need('voc', tuple(P.voc, 3, 120));
  need('rule', tuple(P.rule, 4, 300));
  need('cloze', tuple(P.cloze, 6, 200));
  need('trans', tuple(P.trans, 4, 200));
  need('def', tuple(P.def, 4, 200));
  ['oppEx', 'rulesFrom', 'check', 'rulesWhen', 'traps'].forEach(k => need(k, str(P[k], 600)));
  const T = P.tenses && typeof P.tenses === 'object' ? P.tenses : {};
  need('tenses', str(T.b1) && str(T.b2) && str(T.c1) ? { b1: str(T.b1), b2: str(T.b2), c1: str(T.c1) } : null);
  ['oppAmbig', 'persons', 'refl', 'pronouns', 'genusSpec', 'nounSpec', 'plSpec', 'alt', 'plinfo', 'tenseNames', 'colloc', 'focus', 'verbSpec', 'verbLevel']
    .forEach(k => { const v = str(P[k], 600); if (v) Q[k] = v; });
  const ct = tuple(P.clozeTheme, 2, 60);
  if (ct) Q.clozeTheme = ct;
  const rt = tuple(P.ruleTheme, 2, 60);
  if (rt) Q.ruleTheme = rt;
  // Verb nur, wenn die Formen zu persons passen
  if (persons.length && Array.isArray(P.verb) && P.verb.length === 7 && Array.isArray(P.verb[4]) && P.verb[4].length === persons.length) {
    const v = P.verb.map((x, i) => i === 4 ? x.map(f => str(f, 80)) : str(x, 120));
    if (v[0] && v[4].every(Boolean)) Q.verb = v;
  }
  const keys = out.extra.map(e => e.key);
  ['nounExtra', 'verbExtra', 'vocExtra'].forEach(k => {
    const o = P[k];
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    const c = {};
    keys.forEach(key => { const v = str(o[key], 80); if (v) c[key] = v; });
    if (Object.keys(c).length) Q[k] = c;
  });
  out.starter = cleanStarter(p.starter, code, out.extra.map(e => e.key));
  if (out.starter.length < 4) bad('starter braucht 4 bis 6 Beispielkarten');
  ['starterB', 'starterC'].forEach(k => {   // höhere Niveaus: freiwillig, sonst gilt das A1-Deck
    const st = cleanStarter(p[k], code, out.extra.map(e => e.key));
    if (st.length >= 4) out[k] = st;
  });
  if (JSON.stringify(out).length > 60000) bad('zu groß');
  return out;
}

/* Beispielkarten: nur bekannte Kartenarten und Felder, Texte gekürzt */
const STARTER_KINDS = ['nomen', 'verb', 'vokabel', 'muster', 'regel', 'luecke', 'umformung'];
const STARTER_KEYS = ['k', 'thema', 'q', 'a', 'satz', 'm', 'info', 'inf', 'tempus', 'g', 'det', 'indet', 'pl', 'plinfo', 'sprache', 'aufgabe'];
function cleanStarter(list, code, extraKeys) {
  if (!Array.isArray(list)) return [];
  const keys = STARTER_KEYS.concat([code], extraKeys);
  return list.filter(r => r && typeof r === 'object' && STARTER_KINDS.indexOf(r.k) >= 0).slice(0, 6).map(r => {
    const o = {};
    keys.forEach(k => { if (typeof r[k] === 'string' && r[k].trim()) o[k] = r[k].trim().slice(0, 300); });
    if (r.beidseitig === true) o.beidseitig = true;
    ['formen', 'kurz', 'alt'].forEach(k => { const v = strs(r[k], 8, 80); if (v.length) o[k] = v; });
    if (Array.isArray(r.items)) {
      const items = r.items.filter(it => it && typeof it.f === 'string' && typeof it.a === 'string').slice(0, 8).map(it => {
        const x = { f: it.f.trim().slice(0, 120), a: it.a.trim().slice(0, 120) };
        if (typeof it.g === 'string' && it.g.trim()) x.g = it.g.trim().slice(0, 120);
        const alt = strs(it.alt, 4, 80);
        if (alt.length) x.alt = alt;
        return x;
      });
      if (items.length >= 2) o.items = items;
    }
    return o;
  }).filter(o => o.k === 'muster' ? !!o.items : (o.m || o.a || o.q));
}
