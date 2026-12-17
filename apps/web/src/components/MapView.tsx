'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl, { LngLatBounds, type Map as MapLibreMap, type MapLayerMouseEvent } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type {
  AtlasGeometry,
  AtlasMapFeature,
  AtlasMapFeatureCollection,
} from '@ak-atlas/contracts';

const INITIAL_CENTER: [number, number] = [6.955, 50.939];
const BBOX = '6.7,50.7,7.2,51.1';

function extendBoundsFromCoordinates(value: unknown, bounds: LngLatBounds) {
  if (!Array.isArray(value)) return;

  if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
    bounds.extend([value[0], value[1]]);
    return;
  }

  for (const child of value) extendBoundsFromCoordinates(child, bounds);
}

function extendBoundsFromGeometry(geometry: AtlasGeometry, bounds: LngLatBounds) {
  if (geometry.type === 'GeometryCollection') {
    for (const child of geometry.geometries) extendBoundsFromGeometry(child, bounds);
    return;
  }
  extendBoundsFromCoordinates(geometry.coordinates, bounds);
}

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [selected, setSelected] = useState<AtlasMapFeature | null>(null);
  const [featureCount, setFeatureCount] = useState(0);
  const [status, setStatus] = useState('Kartendaten werden geladen …');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: process.env.NEXT_PUBLIC_MAP_STYLE_URL || 'https://demotiles.maplibre.org/style.json',
      center: INITIAL_CENTER,
      zoom: 11.5,
      minZoom: 3,
      maxZoom: 18,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapRef.current = map;

    let disposed = false;

    map.on('load', async () => {
      try {
        const response = await fetch(`/api/v1/map/features?bbox=${encodeURIComponent(BBOX)}`, {
          cache: 'no-store',
        });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error || `API antwortet mit HTTP ${response.status}`);
        }

        const collection = (await response.json()) as AtlasMapFeatureCollection;
        if (disposed) return;

        if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
          throw new Error('Die API hat keine gültige GeoJSON FeatureCollection geliefert.');
        }

        const geoJson = collection as unknown as FeatureCollection;
        map.addSource('atlas-features', {
          type: 'geojson',
          data: geoJson,
        });

        map.addLayer({
          id: 'atlas-polygons-fill',
          type: 'fill',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'MultiPolygon']],
          paint: {
            'fill-color': '#176b61',
            'fill-opacity': 0.22,
          },
        });

        map.addLayer({
          id: 'atlas-polygons-outline',
          type: 'line',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'MultiPolygon']],
          paint: {
            'line-color': '#176b61',
            'line-width': 2,
          },
        });

        map.addLayer({
          id: 'atlas-lines',
          type: 'line',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'LineString'], ['==', ['geometry-type'], 'MultiLineString']],
          paint: {
            'line-color': '#176b61',
            'line-width': 3,
          },
        });

        map.addLayer({
          id: 'atlas-points',
          type: 'circle',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'Point'], ['==', ['geometry-type'], 'MultiPoint']],
          paint: {
            'circle-radius': 8,
            'circle-color': '#176b61',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        });

        const selectFeature = (event: MapLayerMouseEvent) => {
          const feature = event.features?.[0];
          const id = String(feature?.properties?.featureId ?? feature?.id ?? '');
          const found = collection.features.find((candidate) => candidate.id === id);
          if (found) setSelected(found);
        };

        for (const layer of ['atlas-polygons-fill', 'atlas-polygons-outline', 'atlas-lines', 'atlas-points']) {
          map.on('click', layer, selectFeature);
          map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
        }

        const bounds = new LngLatBounds();
        for (const feature of collection.features) {
          extendBoundsFromGeometry(feature.geometry, bounds);
        }
        if (!bounds.isEmpty()) {
          map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
        }

        setFeatureCount(collection.features.length);
        setStatus(
          collection.features.length === 1
            ? '1 veröffentlichte Geometrie aus PostGIS'
            : `${collection.features.length} veröffentlichte Geometrien aus PostGIS`
        );
      } catch (cause) {
        if (disposed) return;
        const message = cause instanceof Error ? cause.message : 'Unbekannter Fehler';
        setError(message);
        setStatus('Kartendaten konnten nicht geladen werden.');
      }
    });

    return () => {
      disposed = true;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  return (
    <section className="shell" aria-label="Interaktive Atlas-Karte">
      <div ref={containerRef} className="map" />
      <aside className="side">
        <h3>Atlas-Einträge</h3>
        <p>Datenquelle: {status}.</p>
        <p>{featureCount} Kartenobjekte im aktuellen Ausschnitt.</p>
        {error && <p role="alert"><strong>Fehler:</strong> {error}</p>}
        {selected ? (
          <article aria-live="polite">
            <h4>{selected.properties.title}</h4>
            <p>{selected.properties.summary || 'Keine Kurzbeschreibung vorhanden.'}</p>
            <p><b>Typ:</b> {selected.properties.itemType}</p>
            <p><b>Themen:</b> {selected.properties.topics.length ? selected.properties.topics.join(', ') : 'Keine Themen zugeordnet'}</p>
            <p><b>URL-Kennung:</b> {selected.properties.slug}</p>
          </article>
        ) : (
          <p>Wähle einen Punkt, eine Linie oder eine Fläche auf der Karte aus, um die zugehörigen Informationen zu sehen.</p>
        )}
        {featureCount === 0 && !error && (
          <p>Im aktuellen Kartenausschnitt gibt es keine veröffentlichten Geometrien. Entwürfe werden in der öffentlichen Karte absichtlich nicht angezeigt.</p>
        )}
        <hr />
        <p>Die Karte zeigt ausschließlich veröffentlichte Atlas-Einträge. Redaktionsentwürfe bleiben verborgen.</p>
      </aside>
    </section>
  );
}
