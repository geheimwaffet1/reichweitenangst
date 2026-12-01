# Statische JSON-Auslieferung statt Laufzeit-Datenbank

`reichweitenangst` trennt **Datenbeschaffung/Pflege** von der **Auslieferung an die Webseite**. Die Webseite selbst betreibt keinen Datenbank-Server und kein Backend, sondern lädt eine statisch erzeugte JSON-Datei für den **Fahrzeugkatalog** (~50–80 KB komprimiert selbst bei >1.000 **Fahrzeugvarianten**).

Für die Datenbeschaffung nutzen wir einen **hybriden, anbieterunabhängigen Ansatz**: die freie OpenEV-Data-Kopie (`CDLA-Permissive-2.0`) im Repo als Startbasis, kombiniert mit kuratierten Einträgen (`data/quellen/eigene.csv`) und künftig einem eigenen halbautomatischen Extraktor für offizielle Hersteller-Datenblätter/PDFs (mit Quellenlink und Plausibilitätsprüfung). Fremde Vergleichsportale (z. B. EV Database, ADAC) werden aus rechtlichen Gründen (§ 87a UrhG) ausdrücklich nicht gecrawlt.

## Betrachtete Optionen

- **Eigene Laufzeit-Datenbank + Backend-API**: Sinnvoll nur bei Schreibzugriffen durch Besucher (Accounts, Community-Einträge); verursacht dauerhaften Serverbetrieb, Latenz und Hosting-Kosten.
- **100 % manueller Neuaufbau ohne OpenEV**: Hoher Initialaufwand bis zur nutzbaren DE-Marktabdeckung.
- **Hybride Pflege-Pipeline + statischer JSON-Export (gewählt)**: Sofortige Marktabdeckung ohne Drittanbieter-Lock-in; die Pflege-Schicht (CSV, SQLite, Hersteller-Extraktor) bleibt jederzeit austauschbar, während die Webseite kostenlos, ausfallsicher und verzögerungsfrei statisch läuft.

## Konsequenzen

- Neue Modelle und Korrekturen werden über die Datenpipeline (`scripts/build-data.rb`, `eigene.csv`, künftig Hersteller-Extraktor) gepflegt und als statisches JSON neu exportiert.
- Listenpreise und andere täglich schwankende Daten werden bewusst nicht in den **Fahrzeugkatalog** aufgenommen.
- Sollten später echte Schreib-Features für Besucher (z. B. Community-Verbräuche) hinzukommen, wird diese Entscheidung neu bewertet.
