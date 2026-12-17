# Atlas-Karteninteraktion: Patch installieren

Dieser Patch erweitert die bestehende MapLibre-Karte um:

- anklickbare Punkte, Linien und Flächen
- Detailansicht für ausgewählte Atlas-Einträge
- automatisches Heranzoomen beim Anklicken eines Kartenobjekts oder Listeneintrags
- Filter nach Eintragstyp
- Filter nach Themen (mehrere Themen werden als ODER-Verknüpfung behandelt)
- Ergebnisliste mit anklickbaren Einträgen

## Voraussetzungen

- Der vorherige PostGIS-/GeoJSON-API-Patch ist bereits installiert.
- `apps/web/src/app/api/v1/map/features/route.ts` liefert eine GeoJSON FeatureCollection mit den Eigenschaften `featureId`, `title`, `slug`, `summary`, `itemType` und `topics`.
- `@ak-atlas/contracts` enthält `AtlasMapFeature`, `AtlasMapFeatureCollection`, `AtlasGeometry` und `AtlasItemType`.

## Installation auf macOS

Im Projekt-Hauptordner ausführen:

```bash
unzip -o ~/Downloads/AK_Atlas_Map_Interaktion_Patch.zip
```

Das ZIP enthält nur die neue MapLibre-Komponente und ihr CSS-Modul. Die Datenbank, API-Route und `.env` werden nicht verändert.

Danach Next.js neu starten:

```bash
# Im Terminal mit dem laufenden Next.js-Prozess: Ctrl + C
pnpm --filter @ak-atlas/web dev
```

Website öffnen: http://localhost:3000

## Nutzung

- Kartenobjekt anklicken: Detailkarte wird angezeigt und der Ausschnitt zum Objekt bewegt.
- Eintrag in der Ergebnisliste anklicken: gleiche Auswahl- und Zoomfunktion.
- Eintragstyp-Checkboxen: nach Ort, Projekt, Ereignis, Publikation, Akteur:in oder Konzept filtern.
- Themen-Checkboxen: nach einem oder mehreren Themen filtern. Bei mehreren Themen genügt die Zuordnung zu mindestens einem ausgewählten Thema.
- „Alle“ setzt den jeweiligen Filter zurück; „Filter zurücksetzen“ setzt beide Filter zurück.

Hinweis: Die API lädt weiterhin den festgelegten Köln-Ausschnitt (`6.7,50.7,7.2,51.1`). Dynamisches Nachladen beim Verschieben der Karte ist nicht Bestandteil dieses Patches.
