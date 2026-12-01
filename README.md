# Reichweitenangst

Statische Webanwendung zur realistischen Einschätzung, Visualisierung und zum Vergleich der **Realen Reichweite** von Elektroautos auf dem deutschen Markt.
Kein Backend, kein Build-Schritt und keine externen Paketabhängigkeiten: Die Anwendung besteht aus nativem HTML, CSS und ES-Modulen und lässt sich direkt über GitHub Pages oder jeden statischen Webserver ausliefern.

## Kernfunktionen

- **Reichweiten-Karte:** Interaktive Leaflet-Karte mit **Startpunkt**-Suche (statische DACH-Städteliste mit 68 Städten, Kartenklick oder optionales GPS), **Wetterszenario**-Umschalter (Live-Wetter über Open-Meteo, Mild, Sommer, Winter, Frost + Regen/Gegenwind), **Fahrprofil** (Stadt bis Autobahn 150) sowie Luftlinien-Kreisen mit **Umwegfaktor** `1,25` (Einfach & Hin und Zurück).
- **Angst-Abbauer:** **Erreichbare Ziele** ab dem **Startpunkt**, interaktiver **Alltags-Check** (Pendeltage pro Ladung), **Schnelllade-Kontext** (DC-Peak, ca. 10–80-%-Ladedauer, 1-Stopp-Reichweite) sowie Fakten, Tipps und häufige Fragen.
- **Fahrzeugkatalog:** Alle für den deutschen Markt erfassten reinen E-Auto-**Fahrzeugvarianten** (`data/ev-models.json`), filterbar per Schnellfilter, Freitext, Marke, Karosserieform, Antrieb, minimaler **Realer Reichweite**, DC-Ladeleistung und nutzbarer Akkukapazität – live berechnet für die aktuellen Bedingungen.
- **Vergleichsliste:** Bis zu drei **Fahrzeugvarianten** (inkl. **Eigenes Fahrzeug**) gleichzeitig farblich unterscheidbar auf der Karte, verwaltbar im persistenten Vergleichs-Dock und nebeneinander im Kennzahlen-Vergleichsmodal mit Bestwert-Hervorhebung.

## Aufbau

| Datei / Ordner | Inhalt |
|---|---|
| `index.html`, `style.css` | Anwendungsoberfläche (Reichweiten-Karte & **Fahrzeugkatalog**) und helles Design-System |
| `js/app.js` | Einstiegspunkt, Zustand, Steuerung der Reichweiten-Karte, Ortssuche und Open-Meteo-Abruf |
| `js/domain.js` | Reines Domänenmodul (Reichweitenberechnung, Faktoren, Suche, **Eigenes Fahrzeug**) |
| `js/cities.js` | Kuratierte statische DACH-Städteliste (68 Städte, Standard-**Startpunkt** Frankfurt am Main) ohne Geocoding-API |
| `js/map.js` | Leaflet-Adapter (CARTO Positron & OpenStreetMap Detail, Mehr-Fahrzeug-Ringe mit **Umwegfaktor** `1,25`, Stadt-Marker) |
| `js/insights-domain.js`, `js/insights.js` | **Erreichbare Ziele**, **Alltags-Check**, **Schnelllade-Kontext** sowie Fakten, Tipps & FAQ |
| `js/catalog-domain.js`, `js/catalog.js` | **Fahrzeugkatalog** im EV-Database-Stil (Schnellfilter, Facetten, Sortierung, Paginierung) |
| `js/compare-domain.js`, `js/compare.js` | 3-Fahrzeug-**Vergleichsliste**, Vergleichs-Dock und Kennzahlen-Vergleichsmodal |
| `impressum.html`, `datenschutz.html` | Rechtliche Seiten (Vorlagen, vor Veröffentlichung ausfüllen) |
| `data/` | Fahrzeugdaten-Quellen und erzeugte `data/ev-models.json` (**Fahrzeugvarianten**), siehe [data/README.md](data/README.md) |
| `scripts/build-data.rb` | Statische Datenpipeline für `data/ev-models.json` aus OpenEV Data und eigenen Einträgen |
| `test/` | Automatisierte Tests für Frontend-Domänenlogik (`*.test.mjs`) und Datenpipeline (`build_data_test.rb`) |
| `vendor/leaflet/` | Leaflet 1.9.4, lokal eingebunden (BSD-2-Clause, kein externes CDN) |
| `GLOSSARY.md`, `docs/adr/` | Fachsprache ([GLOSSARY.md](GLOSSARY.md)) und Architekturentscheidungen ([ADR-0001](docs/adr/0001-statische-datenpipeline-statt-backend-datenbank.md), [ADR-0002](docs/adr/0002-umwegfaktor-kreise-statt-strassen-isochronen.md)) |

## Lokal ansehen

Da die Seite `data/ev-models.json` per `fetch` und JavaScript als ES-Module lädt, wird ein lokaler HTTP-Server benötigt, z. B.:

```bash
python3 -m http.server 8080
```

oder mit PHP:

```bash
php -S localhost:8080
```

Anschließend im Browser `http://localhost:8080` öffnen.

## Automatisierte Tests

Die Test-Suite nutzt ausschließlich die eingebauten Test-Runner von Node 22 und Ruby – ohne `npm install` oder zusätzliche Gems:

```bash
node --check js/*.js
node --test test/*.test.mjs
ruby test/build_data_test.rb
```

## Externe Dienste

- **CARTO Positron** (`basemaps.cartocdn.com`) – ruhiger Standard-Kartenstil auf Basis von OpenStreetMap-Daten.
- **OpenStreetMap** (`tile.openstreetmap.org`) – optionaler Detail-Kartenstil („OSM Detail“). Für stark besuchte Seiten empfiehlt sich ein eigener Kachel-Anbieter.
- **Open-Meteo** (`api.open-meteo.com`) – aktuelle Außentemperatur für den aktiven **Startpunkt** (Koordinaten auf eine Nachkommastelle gerundet). Die kostenlose Schnittstelle ist nur für nicht-kommerzielle Nutzung gedacht.

Leaflet (`vendor/leaflet/`), der **Fahrzeugkatalog** (`data/ev-models.json`) und die statische DACH-Städteliste (`js/cities.js`) werden vollständig lokal ausgeliefert.
