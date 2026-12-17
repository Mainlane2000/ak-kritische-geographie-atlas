# AK Kritische Geographie Köln – Atlas

Monorepo für eine offene Forschungs- und Wissensplattform.

**Stack:** Next.js, React, TypeScript, MapLibre GL JS, Directus, PostgreSQL + PostGIS, pnpm workspaces.

## Start lokal

```bash
cp .env.example .env
docker compose up -d db directus
pnpm install
pnpm --filter @ak-atlas/web dev
```

Web: http://localhost:3000 · Directus: http://localhost:8055

PostGIS-Schema installieren:

```bash
docker compose exec -T db psql -U atlas -d atlas < database/migrations/001_initial_schema.sql
```

## Enthalten

- `database/migrations/001_initial_schema.sql`: PostGIS-Datenmodell mit räumlichem Index
- `directus/`: Collection-Mapping und Rollen-/Rechtekonzept
- `packages/contracts/`: typisierte API-Verträge
- `apps/web/`: Next.js-App mit interaktiver MapLibre-Karte
- `apps/web/src/app/api/v1/map/features/route.ts`: veröffentlichte PostGIS-Geometrien als GeoJSON
- `docs/`: Architektur, API, ADRs, Roadmap und Produktionscheckliste

## Kartenfunktionen

- Anzeige von Punkten, Linien und Flächen aus PostGIS
- Filter nach Eintragstyp und Themen
- Anklickbare Kartenobjekte und Ergebnisliste
- Detailansicht und automatisches Heranzoomen
- Ausschließlich veröffentlichte Atlas-Einträge

Die Karte lädt derzeit einen festgelegten Ausschnitt um Köln. Die Bounding Box, das Ergebnislimit und Eintragstypen können über die GeoJSON-API abgefragt werden:

```text
/api/v1/map/features?bbox=6.7,50.7,7.2,51.1&types=place,project&limit=1000
```

## Weitere Befehle

```bash
pnpm build
pnpm typecheck
```

**Reifegrad:** ausführbares Projektgrundgerüst mit PostGIS-API und interaktiver Karte. Directus-Snapshot und Berechtigungen, Login, Geometrie-Editor, Importprozesse, Tests und Hosting-Konfiguration sind noch nächste Schritte.
