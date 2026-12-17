# PostGIS → API → MapLibre Patch

Dieser Patch ersetzt den bisherigen API-Platzhalter und die MapLibre-Beispieldaten durch eine echte serverseitige Abfrage auf PostGIS.

## Enthaltene Dateien

- `apps/web/package.json`: ergänzt `pg`, `@types/pg` und `@types/geojson`
- `apps/web/src/lib/db.ts`: serverseitiger PostgreSQL-Pool
- `apps/web/src/app/api/v1/map/features/route.ts`: GeoJSON-API, nur `published`-Einträge
- `apps/web/src/components/MapView.tsx`: rendert Punkte, Linien und Flächen aus der API
- `packages/contracts/src/index.ts`: gemeinsame GeoJSON-Verträge

## Installation auf macOS

Im Terminal in den Projekt-Hauptordner wechseln (dort, wo `pnpm-workspace.yaml` liegt), dann den Patch entpacken und Abhängigkeiten installieren:

```bash
unzip -o ~/Downloads/AK_Atlas_PostGIS_Map_API_Patch.zip
pnpm install
```

Die API läuft auf dem Mac-Host und verbindet sich zu Docker über `127.0.0.1:5432`. Deshalb müssen die Werte aus der Projekt-`.env` an den Next.js-Prozess exportiert werden. Im Projekt-Hauptordner:

```bash
set -a
source .env
set +a
pnpm --filter @ak-atlas/web dev
```

Die Variable `POSTGRES_PASSWORD` muss dabei dem aktuellen PostgreSQL-Passwort entsprechen. Das Passwort wird nur serverseitig verwendet und nicht mit `NEXT_PUBLIC_` veröffentlicht.

## Tests

API im Browser oder Terminal öffnen:

```bash
curl "http://localhost:3000/api/v1/map/features?bbox=6.7,50.7,7.2,51.1"
```

Die Antwort ist eine GeoJSON-`FeatureCollection`. Die API gibt nur Einträge mit `status = 'published'` und gesetztem `published_at` zurück. Das vorhandene Testobjekt `Testeintrag Atlas` steht auf `draft` und wird deshalb erwartungsgemäß nicht in der öffentlichen Karte angezeigt.

Die Karte zeigt zunächst einen leeren Ausschnitt mit entsprechendem Hinweis, bis mindestens eine Geometrie veröffentlicht ist.

## Wichtig

- Keine Tabellen oder vorhandenen Daten werden durch diesen Patch verändert.
- Die API verbindet sich mit der lokalen PostGIS-Datenbank über den veröffentlichten Docker-Port.
- Der API-Endpunkt liefert keine Entwürfe aus.
- Vor einer Veröffentlichung im Internet müssen Directus-/Datenbank-Netzwerk, Berechtigungen, TLS, Hosting und Tile-Provider-Attribution separat abgesichert werden.
