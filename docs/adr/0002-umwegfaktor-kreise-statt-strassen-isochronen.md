# Umwegfaktor-Kreise statt Straßen-Isochronen für die Echtzeit-Karte

Die **Reale Reichweite** wird auf der Karte als Luftlinien-Kreis um den **Startpunkt** dargestellt, dessen Radius über den **Umwegfaktor** (`1,25`) von der Straßenstrecke auf die Luftlinie umgerechnet wird, statt live echte Straßen-Isochronen über eine Routing-API zu berechnen.

## Betrachtete Optionen

- **Straßen-Isochronen über externe Routing-API** (z. B. OpenRouteService, Mapbox): Geometrisch genauer entlang des Straßennetzes, benötigt aber API-Keys, unterliegt Rate-Limits/Kosten und führt beim Ziehen von Wetter- oder Ladestand-Reglern zu spürbarer Latenz.
- **Umwegfaktor-Kreise im Browser (gewählt)**: Reagiert verzögerungsfrei in Echtzeit auf jeden Regler und Vergleich, funktioniert ohne API-Key, ohne Rate-Limits und rein statisch.

## Konsequenzen

- Die Karte bleibt bei jedem Szenario-Wechsel und im Mehr-Fahrzeug-Vergleich sofort responsiv.
- Die Orientierung gegen Reichweitenangst wird zusätzlich über konkrete **Erreichbare Ziele**, den **Alltags-Check** und **Schnelllade-Kontext** statt über komplexe Routing-Abfragen hergestellt.
- Eine optionale, per Klick ausgelöste Routen- oder Isochronen-Prüfung bleibt später ergänzbar, ohne das Kernmodell zu ändern.
