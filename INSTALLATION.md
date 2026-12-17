# Atlas-Suche und Quellenanzeige installieren

Dieser Patch erweitert den bestehenden PostGIS-/MapLibre-Prototyp um:

- serverseitige Suche innerhalb des aktuell abgefragten Kartenausschnitts;
- Suche in Titel, Kurzbeschreibung, URL-Kennung, Themen, Quellentiteln, Quellenangaben, Quellentypen und Quellenanmerkungen;
- Ausgabe der zugeordneten Quellen aus `sources` und `item_sources` in der GeoJSON-API;
- Anzeige von Quellenangabe, Link, Quellentyp, Lizenz, Abrufdatum und individueller Anmerkung im Detailbereich;
- Prüfung externer Quell-URLs auf `http`/`https`, bevor sie als Link angezeigt werden.

Die API zeigt weiterhin nur Atlas-Einträge mit `status = 'published'` und gesetztem `published_at`. Die Suche bleibt auf den aktuell angefragten BBOX-Ausschnitt begrenzt (im Prototyp Köln). Dynamisches Nachladen beim Verschieben der Karte ist nicht enthalten.

## Enthaltene Dateien

- `apps/web/src/app/api/v1/map/features/route.ts`
- `apps/web/src/components/MapView.tsx`
- `apps/web/src/components/MapView.module.css`
- `packages/contracts/src/index.ts`

Es werden keine Datenbanktabellen, Directus-Einstellungen oder `.env`-Dateien verändert. Es werden keine neuen npm-Abhängigkeiten benötigt.

## Installation auf macOS

Im Projekt-Hauptordner ausführen.

1. Laufenden Next.js-Server im Terminal mit `Ctrl + C` stoppen.
2. Vorhandene Dateien sichern:

```bash
mkdir -p ~/Desktop/atlas-vor-suche-quellen
cp apps/web/src/app/api/v1/map/features/route.ts ~/Desktop/atlas-vor-suche-quellen/route.ts
cp apps/web/src/components/MapView.tsx ~/Desktop/atlas-vor-suche-quellen/MapView.tsx
cp apps/web/src/components/MapView.module.css ~/Desktop/atlas-vor-suche-quellen/MapView.module.css
cp packages/contracts/src/index.ts ~/Desktop/atlas-vor-suche-quellen/contracts-index.ts
```

3. ZIP im Projekt-Hauptordner entpacken:

```bash
unzip -o ~/Downloads/AK_Atlas_Suche_Quellen_Patch.zip
```

4. TypeScript prüfen:

```bash
pnpm --filter @ak-atlas/web typecheck
```

5. Entwicklungsserver starten:

```bash
pnpm --filter @ak-atlas/web dev
```

Website: http://localhost:3000

## Testen

In einem zweiten Terminal:

```bash
curl -sS -i "http://localhost:3000/api/v1/map/features?bbox=6.7,50.7,7.2,51.1"
```

Die JSON-Properties jedes Features enthalten nun zusätzlich `sources`, ein Array mit Quellenmetadaten und der individuellen Verknüpfungsanmerkung.

Suche beispielhaft nach einem Testquellentitel:

```bash
curl -sS "http://localhost:3000/api/v1/map/features?bbox=6.7,50.7,7.2,51.1&q=Testquelle"
```

Die Weboberfläche bietet rechts im Seitenbereich das Suchfeld „Atlas durchsuchen“. Die Suche findet Treffer in Titeln, Kurzbeschreibungen, Slugs, Themen und Quellen. Nach Auswahl eines Kartenobjekts oder Listeneintrags erscheinen die verknüpften Quellen in der Detailansicht.

## Einschränkung

Die Suche ist derzeit auf den im API-Aufruf übergebenen Kartenausschnitt beschränkt. Der Prototyp verwendet standardmäßig den Kölner Ausschnitt `6.7,50.7,7.2,51.1`. Für eine atlasweite Suche und dynamisches Nachladen beim Verschieben/Zoomen ist ein weiterer Ausbauschritt erforderlich.

## Rückgängig machen

Next.js stoppen und die vier zuvor gesicherten Dateien aus `~/Desktop/atlas-vor-suche-quellen` an die ursprünglichen Pfade zurückkopieren. Die Datenbank wurde von diesem Patch nicht verändert.
