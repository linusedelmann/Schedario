# Recap auf deinem eigenen Server

(Recap hieß früher Schedario. Technische Namen wie der Worker `schedario` bleiben gleich.)

Mit dem Server

- kann **jeder** Recap nutzen: Wer die Adresse öffnet und auf **Los geht’s** tippt, bekommt ein eigenes Konto mit eigenen Karten,
- hat jedes Konto ein **Claude-Guthaben** (Standard: einmalig 1,20 €, wird nicht zurückgesetzt). Ist es aufgebraucht, geht Lernen weiter, nur Importe und Beispielsätze nicht mehr,
- gibt es ein **Gesamtlimit** für alle Gäste zusammen (Standard: 20 € pro Monat), damit dich niemand mit vielen neuen Konten viel Geld kostet,
- hast **du** (mit dem Zugangscode) ein Konto ohne Limit und siehst in den Optionen alle anderen Konten. Das Guthaben jedes Kontos ist immer der Wert von `GUTHABEN_EUR`,
- liegen Karten und Lernstand auf dem Server: automatisches Backup, mehrere Geräte (zweites Gerät per 8-stelligem Code),
- erinnert die App jeden Tag zur gewählten Uhrzeit, wenn Karten fällig sind,
- bleibt dein Claude-API-Key auf dem Server. Niemand braucht einen eigenen.

Der Server läuft bei **Cloudflare** im kostenlosen Plan. Die Einrichtung dauert etwa 10 Minuten und geht am besten am Computer.

---

## 1. Cloudflare-Konto anlegen

1. Öffne <https://dash.cloudflare.com/sign-up> und lege ein kostenloses Konto an.
2. Bestätige deine E-Mail-Adresse.

## 2. Server aus dem GitHub-Repo erstellen

1. Im Cloudflare-Dashboard links **Workers & Pages** öffnen.
2. **Create application** → bei **Import a repository** auf **Get started**.
3. **GitHub** verbinden. Cloudflare fragt nach Zugriff: wähle das Repo **Schedario** aus.
4. Repo **Schedario** auswählen und so einstellen:
   - **Project name:** `schedario` (genau so, sonst schlägt der Build fehl)
   - **Root directory** (unter *Advanced settings* bzw. *Build settings*): `server`
   - **Build command:** leer lassen
   - **Deploy command:** `npx wrangler deploy`
5. **Save and Deploy**. Beim ersten Mal fragt Cloudflare evtl. nach einer *workers.dev-Subdomain*: einen beliebigen Namen wählen, z. B. deinen Vornamen.
6. Nach 1–2 Minuten steht oben die Adresse deines Servers, etwa
   `https://schedario.deinname.workers.dev`. Die brauchst du gleich.

Ab jetzt wird der Server bei jeder Änderung im Repo automatisch neu gebaut. Updates kommen also wie bisher von selbst.

## 3. API-Key und Zugangscode hinterlegen

Im Worker **schedario** → **Settings** → **Variables and Secrets** → **Add**:

| Type   | Name                | Value |
|--------|---------------------|-------|
| Secret | `ANTHROPIC_API_KEY` | dein Claude-API-Key (`sk-ant-…`) |
| Secret | `ZUGANGSCODE`       | dein persönliches Passwort, mind. 10 Zeichen, z. B. vier zufällige Wörter: `limone-treno-faro-42` |

Jeweils **Deploy** bzw. **Save** drücken. Wichtig: Typ **Secret**, nicht *Text*.

> Der Zugangscode ist nur für dich: Mit ihm meldest du dich als Besitzer an (ohne Limit, mit Konten-Liste).
> Gäste brauchen ihn nicht. Lege in der Claude Console trotzdem ein Ausgabenlimit fest – das ist die letzte Sicherung.

Test: Öffne `https://schedario.deinname.workers.dev/api/hello` im Browser. Es sollte `{"schedario":true,…}` erscheinen.

### Impressum (wichtig, bevor du Recap teilst)

Name und Anschrift stehen absichtlich nicht im öffentlichen Repository, sondern in Cloudflare. Ebenfalls unter **Variables and Secrets**, Typ **Text**:

| Name                  | Beispiel |
|-----------------------|----------|
| `IMPRESSUM_NAME`      | `Vorname Nachname` |
| `IMPRESSUM_ANSCHRIFT` | `Straße 1 \| 12345 Stadt` (Zeilen mit `\|` trennen) |
| `IMPRESSUM_EMAIL`     | `recap@deine-domain.de` |

Die App zeigt die Angaben unter **Optionen → Impressum** und in der **Datenschutzerklärung**. Solange sie fehlen, siehst du dort (als Besitzer) einen Hinweis.

### Limits anpassen (optional)

Ebenfalls unter **Variables and Secrets**, Typ **Text**:

| Name                       | Standard | Bedeutung |
|----------------------------|----------|-----------|
| `GUTHABEN_EUR`             | `1.2`    | Guthaben jedes Kontos (einmalig, kein Reset). Gilt für alle Konten, auch bestehende |
| `BUDGET_MONAT_EUR`         | `20`     | Höchstens so viel dürfen alle Gäste zusammen pro Kalendermonat verbrauchen (neu ab dem 1., 01:00 Uhr deutscher Zeit) |
| `USD_PRO_EUR`              | `1.15`   | Umrechnung: Claude rechnet in US-Dollar ab |
| `KONTEN_PRO_TAG`           | `4`      | So viele neue Konten pro Tag insgesamt (alle Netze zusammen) |
| `KONTEN_PRO_TAG_UND_NETZ`  | `30`     | So viele neue Konten pro Tag aus einem Netz (z. B. Schul-WLAN) |

Karten erstellt Claude Opus 5.5, Beispielsätze und Übersetzungen Claude Haiku 5.5 (Gäste dürfen Opus, Sonnet und Haiku nutzen).
Abgerechnet wird nach den Listenpreisen von Anthropic, also genau das, was es dich kostet. Ein Import einer Unterrichtsstunde kostet mit Opus
etwa 8–15 Cent, ein Beispielsatz mit Haiku weniger als einen Zehntelcent. 1,20 € reichen also für etwa 10 bis 15 Unterrichtsstunden.

## 4. App aufs iPhone

1. Öffne `https://schedario.deinname.workers.dev` in **Safari** → **Teilen** → **Zum Home-Bildschirm**.
2. Die App vom Home-Bildschirm öffnen.
   - **Du:** **Ich habe einen Code** → deinen Zugangscode eingeben → **Anmelden**.
   - **Alle anderen:** **Los geht’s**. Fertig.
3. Zweites Gerät (z. B. iPad): auf dem ersten Gerät **Optionen** → **Auf anderem Gerät nutzen**,
   auf dem zweiten **Ich habe einen Code** und den angezeigten Code eingeben (15 Minuten gültig).

Wichtig fürs iPhone: Die App vom Home-Bildschirm hat einen eigenen Speicher, getrennt von Safari.
Deshalb erst aufs Home-Bildschirm legen, dann **Los geht’s** – die App weist in Safari darauf hin.

## 5. Erinnerungen einschalten

In der App: **Optionen** → **Erinnerungen** → **Täglich erinnern** einschalten, Uhrzeit wählen, Mitteilungen erlauben.
Mit **Test-Erinnerung senden** siehst du sofort, ob es klappt.

Die Erinnerung kommt nur, wenn an dem Tag Karten fällig sind. Sie sagt, wie viele.
Funktioniert auf dem iPhone ab iOS 16.4, und nur in der App vom Home-Bildschirm.

---

## Sprachen

Beim Anlegen eines Kontos wählt man die Sprache und das Niveau. Danach liegt ein kleines Beispieldeck mit 4 bis 6 Karten bereit, das zeigt, wie Recap fragt.

- **Eingebaut:** Italienisch, Französisch, Englisch, Spanisch, Portugiesisch (Portugal und Brasilien), Japanisch, Chinesisch.
- **Alle anderen** (rund 50, Liste in `server/langs.js`): Beim ersten Mal erstellt Claude Opus 5.5 ein Sprachprofil (Artikel, Genus, Konjugation, Sonderzeichen, Beispiele für den Import, Beispielkarten). Der Server prüft es und speichert es für alle; jede Sprache wird nur einmal erstellt. Das dauert ein bis zwei Minuten und kostet etwa 10 bis 15 Cent. Bei Gästen geht das ins gemeinsame Monatsbudget (nicht ins eigene Guthaben); höchstens 10 neue Sprachen pro Tag.
- Generatoren (Zahlen, Uhrzeit, Datum …) und die eingebaute Liste der Gegenteile gibt es nur für Italienisch und Französisch. In den anderen Sprachen macht Claude daraus Themenkarten.

## Falsche Antworten nachprüfen

Hält die App eine getippte Antwort für falsch, zeigt sie das sofort an und fragt im Hintergrund Claude Haiku 5.5, ob sie
nicht doch richtig ist (z. B. ein gleichbedeutendes Wort oder eine andere übliche Wortstellung). Das kostet ungefähr
0,004 Cent pro Antwort, abgerechnet vom Guthaben des Kontos. Ist die Antwort richtig, wird das Urteil korrigiert, auch
wenn man schon bei der nächsten Karte ist, und die Antwort wird als weitere richtige Antwort in der Karte gespeichert.
Mit dem Zurück-Pfeil oben in der Lernrunde lässt sich die letzte Bewertung rückgängig machen. Der Server merkt sich jedes Urteil (Schlüssel `chk:…`):
Wer dieselbe Karte hat und dieselbe Antwort tippt, bekommt das Urteil ohne neue Anfrage. Offline, ohne Guthaben oder
bei Auswahlknöpfen, Konjugationstabellen, Zahlen und Uhrzeiten prüft die App wie bisher allein.

## Vorlesen (Google-Stimmen)

Mit dem Lautsprecher-Knopf liest die App Wörter und Sätze vor. Am besten klingt das mit den neuronalen Stimmen
von Google (Chirp 3: HD). Jede Aufnahme wird nur einmal erzeugt und dann auf dem Server für alle gespeichert.
Die erste Million Zeichen pro Monat ist kostenlos, danach 30 $ pro Million; ein Wort hat etwa 15 Zeichen.
Ohne Key (oder offline) liest die Stimme des Handys vor.

1. Auf [console.cloud.google.com](https://console.cloud.google.com) ein Projekt anlegen, z. B. „recap“.
2. Links **Abrechnung**: ein Rechnungskonto verknüpfen (auch für die kostenlose Menge nötig).
   Tipp: unter **Budgets und Benachrichtigungen** ein Budget von z. B. 5 € mit E-Mail-Warnung anlegen.
3. **APIs und Dienste → Bibliothek**: „Cloud Text-to-Speech API“ suchen und **Aktivieren**.
4. **APIs und Dienste → Anmeldedaten → Anmeldedaten erstellen → API-Schlüssel**.
   Den Schlüssel bearbeiten: unter **API-Einschränkungen** „Schlüssel einschränken“ und nur
   „Cloud Text-to-Speech API“ auswählen, speichern.
5. In Cloudflare beim Worker **schedario → Einstellungen → Variablen und Geheimnisse → Hinzufügen**:
   Typ **Geheimnis**, Name `GOOGLE_TTS_KEY`, Wert = der Schlüssel, dann **Bereitstellen**.

Die App lädt beim Start einer Lernrunde die Aufnahmen aller Karten der Runde still vor, damit sie auch offline da sind.
Pro Konto werden höchstens 600 neue Aufnahmen am Tag erzeugt (schon gespeicherte zählen nicht).
Portugiesisch (Portugal) und einige kleinere Sprachen haben keine Chirp-Stimme; dort nimmt Google seine Standardstimme.

## Was der Server speichert

- pro Konto: Decks, Karten und Lernstand (wie auf dem Handy), den Verbrauch an Claude-Guthaben,
- für die Erinnerungen: Uhrzeit, Zeitzone und wie viele Karten an den nächsten Tagen fällig sind, das Push-Abo,
- keine Namen, keine E-Mail-Adressen und keine IP-Adressen (nur ein nicht umkehrbarer Kurzwert, um zu viele neue Konten aus einem Netz zu bremsen).

Er sieht nichts von anderen Apps oder der Handynutzung. Wer **Konto löschen** antippt, löscht alles auf dem Server.
Konten ohne Karten und ohne Verbrauch, die 30 Tage nicht benutzt wurden, räumt der Server von selbst auf.

## Von Version 1 (nur ein Konto)

Beim ersten Start nach dem Update gehören alle Karten, die schon auf dem Server liegen, automatisch dir (Besitzer).
Deine Geräte bleiben angemeldet. Nichts zu tun.

## Wenn etwas nicht klappt

- **„Der Zugangscode stimmt nicht“**: Tippfehler? Groß-/Kleinschreibung zählt.
- **„Dieser Code stimmt nicht oder ist abgelaufen“**: Codes fürs zweite Gerät gelten 15 Minuten und nur einmal. Einfach neu erzeugen.
- **„Auf dem Server fehlt der API-Key“**: Schritt 3 prüfen (Typ *Secret*, Name genau so).
- **Build schlägt fehl**: Project name muss `schedario` sein, Root directory `server`.
- **Keine Erinnerung**: In den iPhone-Einstellungen → Mitteilungen → Recap erlauben. App vom Home-Bildschirm öffnen, nicht in Safari.
