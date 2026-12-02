# Datenschutzerklärung – Meroday

> ENTWURF zur rechtlichen Prüfung. Stand: [[Datum]]. Für Nutzer in Österreich gilt die deutsche Fassung.

## 1. Wer ist verantwortlich?

Meroday ist eine App zur Dienstplanung, betrieben von **[[Firma, Rechtsform]]**, [[Adresse]],
[[Firmenbuchnummer / UID]], E-Mail: [[datenschutz@…]] („wir“).

Zwei Rollen sind zu unterscheiden:

- **Für Ihr Konto und den Betrieb der App** (Anmeldung, Sicherheit, Fehlerberichte) sind wir
  Verantwortlicher im Sinne der DSGVO.
- **Für die Dienstplan- und Mitarbeiterdaten, die ein Unternehmen einträgt** (Namen, Schichten,
  Kontaktdaten, hochgeladene Dienstpläne) ist das **Unternehmen, das Sie eingeladen hat (Ihr
  Arbeitgeber), Verantwortlicher**. Wir verarbeiten diese Daten nur in dessen Auftrag und nach
  dessen Weisung (Art. 28 DSGVO, Auftragsverarbeitungsvertrag). Fragen dazu, was Ihr Arbeitgeber
  mit Ihren Daten tut, richten Sie bitte zuerst an Ihren Arbeitgeber.

## 2. Welche Daten wir verarbeiten

| Daten                                   | Einzelheiten                                                                                                                                        | Zweck                                                                           | Rechtsgrundlage                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Konto                                   | Name, E-Mail-Adresse, Sprache, Passwort (nur als Hash bei unserem Authentifizierungsdienst), Anmeldesitzungen                                       | Konto einrichten und absichern                                                  | Art. 6 Abs. 1 lit. b                                                                                      |
| Unternehmen                             | Name, Branche, Adresse, Land, Zeitzone, Standorte, Abteilungen, Positionen                                                                          | Dienst für das Unternehmen erbringen                                            | Art. 6 Abs. 1 lit. b                                                                                      |
| Mitgliedschaft                          | Ihre Rolle (Inhaber, Manager, Mitarbeiter), Standort, Status, Einladung (E-Mail, Rolle, Ablauf; der Einladungscode wird nur als Hash gespeichert)   | Zugriffssteuerung und Onboarding                                                | Art. 6 Abs. 1 lit. b / f                                                                                  |
| Mitarbeiterdaten (von Managern erfasst) | Personalnummer, Telefon, Beschäftigungsart, vertragliche Wochenstunden, Eintritts- und Austrittsdatum, Abteilung, Standardposition                  | Schichtplanung                                                                  | Arbeitgeber: Art. 6 Abs. 1 lit. b / f, österreichisches Arbeitsrecht; wir handeln als Auftragsverarbeiter |
| Dienstpläne und Schichten               | Schichten, Pausen, Positionen, Notizen, Veröffentlichungsstatus, **geplante** Arbeitsstunden                                                        | Dienstpläne erstellen, veröffentlichen, anzeigen und geplante Stunden berechnen | wie oben                                                                                                  |
| Hochgeladene Dienstpläne (PDF)          | PDF-Datei, ausgelesene Zeilen, Zuordnung zu Mitarbeitern                                                                                            | Dienstplan-Import aus PDF                                                       | wie oben                                                                                                  |
| Benachrichtigungen                      | Nachrichten in der App zu veröffentlichten oder geänderten Dienstplänen und Erinnerungen, Ihre Einstellungen                                        | Über Planänderungen informieren                                                 | Art. 6 Abs. 1 lit. b / f                                                                                  |
| Push-Geräte                             | Zufällige Installations-ID, Push-Token, Plattform (iOS/Android), App-Version                                                                        | Zustellung von Push-Mitteilungen, die Sie aktiviert haben                       | Art. 6 Abs. 1 lit. a (Einwilligung über die Systemabfrage)                                                |
| Änderungsprotokoll                      | Wer wann was geändert hat, einschließlich früherer und neuer Werte von Dienstplan- und Mitgliederdaten                                              | Sicherheit, Nachvollziehbarkeit, Klärung von Streitfällen                       | Art. 6 Abs. 1 lit. f                                                                                      |
| Fehlerberichte                          | Technische Fehlerdaten, Geräte- und App-Version, Ihre interne Nutzer-ID. E-Mail-Adressen, Tokens und Anfrageinhalte werden vor dem Versand entfernt | Fehler finden und beheben                                                       | Art. 6 Abs. 1 lit. f                                                                                      |

Wir setzen **keine** Werbe- oder Analyse-Tracker ein, erheben **keine** Standortdaten und erfassen
**keine** Arbeitszeit und berechnen keinen Lohn. Die in der App gezeigten Stunden sind
ausschließlich **geplante** Stunden.

### Kalenderzugriff

Wenn Sie Schichten in den Kalender Ihres Telefons übernehmen, fragt die App nach der
Kalenderberechtigung. Sie legt nur selbst erstellte Termine im von Ihnen gewählten Kalender an
und ändert nur diese. Andere Kalendereinträge werden nicht verändert, Kalenderinhalte werden
nicht an unsere Server übertragen.

### Benachrichtigungen

Push-Nachrichten enthalten nur allgemeine Texte, keine Namen, Zeiten oder Orte. Details werden
nach dem Öffnen in der App geladen. Sie können Benachrichtigungen jederzeit in der App oder in
den Systemeinstellungen deaktivieren.

## 3. Empfänger (Auftragsverarbeiter)

| Empfänger                         | Zweck                                                                                          | Ort                                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Supabase (Infrastruktur bei AWS)  | Datenbank, Authentifizierung, Dateispeicher, Serverfunktionen                                  | EU (Irland, eu-west-1)                                                                                    |
| Expo (650 Industries, Inc.)       | Zustellung von Push-Mitteilungen; Dienst zum Erstellen und Verteilen der App                   | USA (Übermittlung auf Basis von Standardvertragsklauseln bzw. Angemessenheitsbeschluss, soweit anwendbar) |
| Apple, Google                     | Push-Zustellung auf Ihr Gerät; App-Stores                                                      | weltweit, nach deren Bedingungen                                                                          |
| Google Cloud Vision (EU-Endpunkt) | Texterkennung nur für **eingescannte** PDFs und nur, wenn das Unternehmen diese Funktion nutzt | EU                                                                                                        |
| Sentry                            | Fehlerberichte                                                                                 | EU-Region [[nach Einrichtung bestätigen]]                                                                 |
| Cloudflare                        | Hosting der Web-Version                                                                        | weltweites Edge-Netzwerk                                                                                  |
| [[E-Mail-Anbieter]]               | Versand von Registrierungs- und Passwort-Reset-E-Mails                                         | [[Ort]]                                                                                                   |

Innerhalb eines Unternehmens sehen Manager die Daten ihres Standorts und Inhaber das gesamte
Unternehmen. Mitarbeiter sehen nur ihre eigenen Schichten und die für die Arbeit nötigen
Informationen. Verschiedene Unternehmen können die Daten der jeweils anderen nicht sehen. Wir
verkaufen keine Daten.

## 4. Speicherdauer

- Konto- und Unternehmensdaten: solange das Konto bzw. Unternehmen besteht, danach Löschung oder
  Anonymisierung gemäß Punkt 6, sofern keine gesetzliche Aufbewahrungspflicht besteht.
- Hochgeladene Dienstplan-PDFs: automatische Löschung nach der vom Unternehmen festgelegten Frist
  (Standard 365 Tage, einstellbar 30 bis 3650 Tage). Ausgelesene Zeilen und daraus erstellte
  Schichten bleiben als Dienstplandaten bestehen.
- Push-Zustellprotokolle: 30 Tage. Push-Geräte, die 270 Tage nicht aktiv waren, werden entfernt.
- Änderungsprotokoll: [[Aufbewahrungsdauer festlegen]].
- Fehlerberichte: [[in Sentry eingestellte Dauer, z. B. 90 Tage]].
- Backups: [[Dauer]].

## 5. Sicherheit

Verbindungen sind verschlüsselt (TLS). Die Daten der Unternehmen sind durch Zugriffsregeln auf
Datenbankebene (Row Level Security) getrennt. Hochgeladene Dateien liegen in einem privaten
Bereich und sind nur für berechtigte Manager zugänglich. Die Anmeldung auf Ihrem Telefon wird im
sicheren Speicher von iOS (Keychain) bzw. Android (Keystore) abgelegt.

## 6. Ihre Rechte

Sie haben das Recht auf **Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit**
und **Widerspruch** gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 15 bis 21
DSGVO). Eine erteilte Einwilligung (Push-Mitteilungen) können Sie jederzeit mit Wirkung für die
Zukunft widerrufen.

Anfragen richten Sie bitte an [[datenschutz@…]]. Ist Ihr Arbeitgeber Verantwortlicher, leiten wir
die Anfrage an ihn weiter oder unterstützen ihn bei der Beantwortung.

Sie können Ihre Daten in der App unter Profil > Konto & Datenschutz selbst **exportieren** und
Ihr Konto selbst **löschen**. Beim Löschen werden Ihr Profil, Ihre Mitgliedschaften,
Mitarbeiterdaten, Benachrichtigungen und Geräte entfernt. Ihre Schichten bleiben ohne Ihren Namen
als offene Schichten im Dienstplan des Unternehmens; Einträge im Änderungsprotokoll und in
Einladungen, die Sie nennen, werden anonymisiert. Der einzige Inhaber eines Unternehmens kann
das Konto nicht in der App löschen; kontaktieren Sie uns, um die Inhaberschaft zu übertragen oder
das Unternehmen zu schließen.

Beschwerden können Sie bei der österreichischen Aufsichtsbehörde einbringen:
**Datenschutzbehörde**, Barichgasse 40–42, 1030 Wien, www.dsb.gv.at, oder bei der Behörde Ihres
gewöhnlichen Aufenthaltsorts.

## 7. Kinder

Meroday richtet sich an Berufstätige, nicht an Personen unter 16 Jahren. Wir erheben keine Daten
von Personen unter 16 Jahren wissentlich.

## 8. Änderungen

Wir passen diese Erklärung an, wenn sich die App oder die Rechtslage ändert, und informieren Sie
bei wesentlichen Änderungen in der App.
