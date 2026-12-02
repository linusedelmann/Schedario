# Recap auf deinem eigenen Server

(Recap hieß früher Schedario. Technische Namen wie der Worker `schedario` bleiben gleich.)

Mit dem eigenen Server

- liegen Karten und Lernstand zusätzlich auf dem Server: automatisches Backup, mehrere Geräte,
- erinnert dich die App jeden Tag zu deiner Uhrzeit, wenn Karten fällig sind,
- bleibt dein Claude-API-Key auf dem Server. Auf dem Handy gibst du nur einmal einen Zugangscode ein.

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
| Secret | `ZUGANGSCODE`       | ein langes Passwort, mind. 10 Zeichen, z. B. vier zufällige Wörter: `limone-treno-faro-42` |

Jeweils **Deploy** bzw. **Save** drücken. Wichtig: Typ **Secret**, nicht *Text*.

> Der Zugangscode schützt deinen API-Key: Ohne ihn kann niemand über deinen Server Claude nutzen oder deine Karten sehen.
> Lege in der Claude Console trotzdem ein Ausgabenlimit fest.

Test: Öffne `https://schedario.deinname.workers.dev/api/hello` im Browser. Es sollte `{"schedario":true}` erscheinen.

## 4. Karten umziehen (einmalig)

1. Öffne auf dem iPhone die **bisherige** App (Schedario) (vom Home-Bildschirm).
2. **Optionen** → **Eigener Server**: Adresse und Zugangscode eintragen → **Verbinden**.
   Deine Karten und dein Lernstand werden auf den Server hochgeladen.
3. Öffne jetzt `https://schedario.deinname.workers.dev` in **Safari** → **Teilen** → **Zum Home-Bildschirm**.
4. Die neue App (Recap) öffnen, Zugangscode eingeben → **Anmelden**. Deine Karten kommen vom Server.
5. Das alte Symbol kannst du löschen. (Die alte App funktioniert aber weiter und gleicht ebenfalls ab.)

## 5. Erinnerungen einschalten

In der **neuen** App: **Optionen** → **Erinnerungen** → **Täglich erinnern** einschalten, Uhrzeit wählen, Mitteilungen erlauben.
Mit **Test-Erinnerung senden** siehst du sofort, ob es klappt.

Die Erinnerung kommt nur, wenn an dem Tag Karten fällig sind. Sie sagt, wie viele.
Funktioniert auf dem iPhone ab iOS 16.4, und nur in der App vom Home-Bildschirm.

---

## Was der Server speichert

- deine Decks, Karten und deinen Lernstand (wie auf dem Handy),
- für die Erinnerungen: Uhrzeit, Zeitzone und wie viele Karten an den nächsten Tagen fällig sind,
- das Push-Abo deines Handys.

Er sieht nichts von deinen anderen Apps oder deiner Handynutzung.

## Wenn etwas nicht klappt

- **„Der Zugangscode stimmt nicht“**: Tippfehler? Groß-/Kleinschreibung zählt.
- **„Auf dem Server fehlt der Zugangscode / API-Key“**: Schritt 3 prüfen (Typ *Secret*, Name genau so).
- **Build schlägt fehl**: Project name muss `schedario` sein, Root directory `server`.
- **Keine Erinnerung**: In den iPhone-Einstellungen → Mitteilungen → Recap erlauben. App vom Home-Bildschirm öffnen, nicht in Safari.
