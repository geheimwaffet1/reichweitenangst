# Fahrzeugdaten

Die Webseite lädt ausschließlich die statisch erzeugte Datei `data/ev-models.json`. Diese Datei wird von der Datenpipeline erzeugt und nicht von Hand bearbeitet.

```
quellen/openev.json   Rohdaten von OpenEV Data (wird per --update aktualisiert)
quellen/eigene.csv    eigene Ergänzungen, Korrekturen und Entfernungen
ev-models.json        Ergebnis (gebündelte Fahrzeugvarianten), wird ausgeliefert
```

## Daten neu erzeugen & testen

```bash
ruby scripts/build-data.rb            # nur zusammenführen
ruby scripts/build-data.rb --update   # vorher neueste OpenEV-Version laden
ruby test/build_data_test.rb          # Pipeline-Tests (Ruby minitest)
```

Das Skript filtert reine Elektroautos für den deutschen Markt (`markets` enthält `DE`, ohne PHEV/Hybrid), prüft Plausibilitätsgrenzen (`battery_net_kwh >= 15`, `wltp_consumption_kwh_100km` zwischen `9` und `30` kWh/100 km) und zeigt am Ende Hinweise an, z. B. fehlende Quellen oder unplausible Werte.
Zeilen mit Fehlern werden übersprungen, der Rest wird trotzdem übernommen.

## Aufbau von `ev-models.json` (14-Felder-Schema)

Technisch identische Modelljahre (gleiche Marke, Modellbezeichnung, nutzbare Akkukapazität, WLTP-Reichweite und WLTP-Verbrauch) werden in der Pipeline zu einer **Fahrzeugvariante** mit Baujahr-Spanne (`year_min`–`year_max`) gebündelt. Optionale Zusatzfelder werden dabei aus dem jeweils neuesten verfügbaren Modelljahr der Gruppe ergänzt.

Jede Zeile im `data`-Array entspricht den 14 Spalten aus `fields`:

| # | Feld | Typ | Bedeutung |
|---|---|---|---|
| 0 | `make` | String | Hersteller / Marke, z. B. `Volkswagen` |
| 1 | `model` | String | Modell- und Variantenbezeichnung ohne Baujahr, z. B. `ID.3 PRO S` |
| 2 | `year_min` | Integer | Frühestes zusammengefasstes Modelljahr |
| 3 | `year_max` | Integer | Jüngstes zusammengefasstes Modelljahr |
| 4 | `battery_net_kwh` | Float | Nutzbare Akkukapazität in kWh (auf 1 Nachkommastelle gerundet) |
| 5 | `wltp_range_km` | Integer | Kombinierte WLTP-Reichweite in km |
| 6 | `wltp_consumption_kwh_100km` | Float | WLTP-Verbrauch in kWh/100 km (aus Akku ÷ Reichweite oder eigener Angabe) |
| 7 | `dc_max_kw` | Integer \| `null` | Maximale DC-Schnellladeleistung in kW |
| 8 | `ac_max_kw` | Float \| `null` | Maximale AC-Ladeleistung in kW |
| 9 | `is_800v` | Boolean | `true` bei 800-Volt-Architektur (Spannungsklasse oder Nennspannung ≥ 700 V) |
| 10 | `body_style` | String | Normalisierte deutsche Karosseriekategorie (`SUV / Crossover`, `Limousine`, `Kompakt / Kleinwagen`, `Kombi`, `Van / Bus`, `Coupé / Cabrio`, `Sonstige`) |
| 11 | `drivetrain` | String \| `null` | Antriebsart: `FWD`, `RWD`, `AWD` oder `null` |
| 12 | `power_kw` | Integer \| `null` | Systemleistung in kW |
| 13 | `heat_pump` | Boolean \| `null` | Wärmepumpe vorhanden (`true`, `false` oder `null`) |

## eigene.csv bearbeiten

Trennzeichen ist das Semikolon, Dezimalzahlen dürfen mit Komma oder Punkt geschrieben werden.
Die Datei lässt sich in Excel oder Numbers öffnen (als CSV mit Semikolon, UTF-8 speichern).

| Spalte | Pflicht | Bedeutung |
|---|---|---|
| `aktion` | ja | `neu`, `korrektur` oder `entfernen` |
| `marke` | ja | wie auf der Webseite angezeigt, z. B. `Volkswagen` |
| `modell` | ja | wie auf der Webseite angezeigt, ohne Jahr, z. B. `ID.3 PRO S` |
| `jahr` | ja | Modelljahr |
| `akku_netto_kwh` | bei `neu` | nutzbare Akkukapazität |
| `wltp_reichweite_km` | bei `neu` | WLTP-Reichweite (kombiniert) |
| `wltp_verbrauch_kwh_100km` | nein | wird sonst aus Akku ÷ Reichweite berechnet |
| `quelle` | empfohlen | Link zum Herstellerdatenblatt o. Ä. |
| `abgerufen_am` | empfohlen | Datum, an dem die Quelle geprüft wurde |
| `notiz` | nein | freie Anmerkung |

- **neu**: fügt ein Modell hinzu, das in OpenEV fehlt.
- **korrektur**: überschreibt nur die ausgefüllten Werte eines vorhandenen Modells.
- **entfernen**: nimmt ein Modell aus der Liste.

Zeilen, deren `aktion` mit `#` beginnt, werden ignoriert.

Bitte keine Werte aus fremden Datenbanken (z. B. EV Database, ADAC) übernehmen,
sondern Herstellerangaben oder eigene Quellen verwenden.
