# Reichweitenangst

Webanwendung zur realistischen Einschätzung, Visualisierung und zum Vergleich der Reichweite von Elektroautos auf dem deutschen Markt mit dem Ziel, Reichweitenangst abzubauen.

## Sprache

**Fahrzeugkatalog**:
Die durchsuch- und filterbare Sammlung aller für den deutschen Markt erfassten reinen Elektroautos.
_Vermeiden_: Datenbank, Modellliste, Fahrzeugliste

**Fahrzeugvariante**:
Ein einzelner Eintrag im **Fahrzeugkatalog** mit eindeutiger Kombination aus Marke, Modell, Ausführung und technischen Eckdaten (Akku, WLTP-Werte); technisch identische Modelljahre werden darin als Baujahr-Spanne gebündelt.
_Vermeiden_: Auto, Modell, Eintrag, Zeile

**Eigenes Fahrzeug**:
Eine manuell konfigurierte Kombination aus nutzbarer Akkukapazität und WLTP-Verbrauch für Fahrzeuge außerhalb des **Fahrzeugkatalogs** oder für Was-wäre-wenn-Tests.
_Vermeiden_: Custom Car, Manuelle Werte, Freie Eingabe

**Vergleichsliste**:
Die aktive Auswahl von bis zu drei **Fahrzeugvarianten** aus dem **Fahrzeugkatalog**, deren **Reale Reichweite** und Kennzahlen unter identischen Bedingungen gleichzeitig auf der Karte und nebeneinander verglichen werden.
_Vermeiden_: Favoriten, Merkliste, Auswahl

**Startpunkt**:
Der geografische Ausgangsort auf der Karte, von dem aus die erreichbare Strecke dargestellt wird.
_Vermeiden_: Standort, Position

**Reale Reichweite**:
Die geschätzte nutzbare Fahrstrecke einer **Fahrzeugvariante** unter Berücksichtigung von Ladestand, Reserve, **Fahrprofil** und **Wetterszenario**.
_Vermeiden_: Geschätzte Reichweite, Netto-Reichweite

**Umwegfaktor**:
Das Verhältnis von realer Straßenstrecke zu direkter Luftlinie, über das die **Reale Reichweite** in den dargestellten Kartenradius umgerechnet wird.
_Vermeiden_: Korrekturfaktor, Luftlinienfaktor

**Wetterszenario**:
Eine voreingestellte Kombination aus Außentemperatur und optionalen Witterungseinflüssen (z. B. aktuelles Wetter am **Startpunkt**, Sommer, Winter, Frost, Regen/Gegenwind) zur schnellen Simulation der **Realen Reichweite**.
_Vermeiden_: Preset, Wettermodus, Temperaturprofil

**Fahrprofil**:
Die typische Strecken- und Geschwindigkeitscharakteristik (z. B. Stadt, Landstraße, Autobahn 120/150 km/h), die den Grundverbrauch skaliert.
_Vermeiden_: Modus, Geschwindigkeit, Streckentyp

**Erreichbare Ziele**:
Konkrete Städte ab dem **Startpunkt**, die innerhalb der **Realen Reichweite** (einfach oder hin und zurück) ohne Ladestopp liegen.
_Vermeiden_: Ziele, Städteliste, POIs

**Alltags-Check**:
Die Umrechnung der **Realen Reichweite** in eine greifbare Alltagsgröße (z. B. Anzahl Pendeltage pro Akkuladung).
_Vermeiden_: Alltagstauglichkeit, Tagesreichweite

**Schnelllade-Kontext**:
Orientierungswert aus DC-Ladeleistung und typischer Nachladedauer (10–80 %) einer **Fahrzeugvariante**, um Langstrecken-Pausen greifbar zu machen.
_Vermeiden_: Ladekurve, Ladezeitrechner
