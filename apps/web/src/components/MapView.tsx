'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import maplibregl, {
  LngLatBounds,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import type {
  AtlasGeometry,
  AtlasItemType,
  AtlasMapFeature,
  AtlasMapFeatureCollection,
  AtlasMapSource,
} from '@ak-atlas/contracts';
import styles from './MapView.module.css';

const INITIAL_CENTER: [number, number] = [6.955, 50.939];
const BBOX = '6.7,50.7,7.2,51.1';

const ITEM_TYPES: { value: AtlasItemType; label: string }[] = [
  { value: 'place', label: 'Ort' },
  { value: 'project', label: 'Projekt' },
  { value: 'event', label: 'Ereignis' },
  { value: 'publication', label: 'Publikation' },
  { value: 'actor', label: 'Akteur:in' },
  { value: 'concept', label: 'Konzept' },
];

async function requestFeatures(query = ''): Promise<AtlasMapFeatureCollection> {
  const params = new URLSearchParams({ bbox: BBOX, limit: '1000' });
  if (query.trim()) params.set('q', query.trim());

  const response = await fetch(`/api/v1/map/features?${params.toString()}`, {
    cache: 'no-store',
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || `API antwortet mit HTTP ${response.status}`);
  }

  const collection = (await response.json()) as AtlasMapFeatureCollection;
  if (
    collection.type !== 'FeatureCollection' ||
    !Array.isArray(collection.features)
  ) {
    throw new Error('Die API hat keine gültige GeoJSON FeatureCollection geliefert.');
  }

  return collection;
}

function extendBoundsFromCoordinates(value: unknown, bounds: LngLatBounds) {
  if (!Array.isArray(value)) return;

  if (
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  ) {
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

function zoomToGeometry(map: MapLibreMap, geometry: AtlasGeometry) {
  const bounds = new LngLatBounds();
  extendBoundsFromGeometry(geometry, bounds);
  if (bounds.isEmpty()) return;

  if (geometry.type === 'Point') {
    map.flyTo({
      center: [geometry.coordinates[0], geometry.coordinates[1]],
      zoom: Math.max(map.getZoom(), 14),
      duration: 850,
      essential: true,
    });
    return;
  }

  map.fitBounds(bounds, { padding: 64, maxZoom: 14, duration: 850 });
}

function asFeatureCollection(features: AtlasMapFeature[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features as unknown as FeatureCollection['features'],
  };
}

function typeLabel(value: AtlasItemType) {
  return ITEM_TYPES.find((item) => item.value === value)?.label ?? value;
}

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function SourceDetails({ source }: { source: AtlasMapSource }) {
  const href = safeHttpUrl(source.url);

  return (
    <li className={styles.sourceItem}>
      <strong className={styles.sourceTitle}>{source.title}</strong>
      {source.citation && <p className={styles.sourceCitation}>{source.citation}</p>}
      {href && (
        <a className={styles.sourceLink} href={href} target="_blank" rel="noreferrer noopener">
          Quelle öffnen
        </a>
      )}
      <dl className={styles.sourceMeta}>
        {source.sourceType && <div><dt>Quellentyp</dt><dd>{source.sourceType}</dd></div>}
        {source.license && <div><dt>Lizenz</dt><dd>{source.license}</dd></div>}
        {source.accessedAt && <div><dt>Abgerufen am</dt><dd>{source.accessedAt}</dd></div>}
      </dl>
      {source.note && (
        <p className={styles.sourceNote}>
          <strong>Anmerkung:</strong> {source.note}
        </p>
      )}
    </li>
  );
}

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const allFeaturesRef = useRef<AtlasMapFeature[]>([]);

  const [features, setFeatures] = useState<AtlasMapFeature[]>([]);
  const [selected, setSelected] = useState<AtlasMapFeature | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<AtlasItemType[]>(
    ITEM_TYPES.map((item) => item.value)
  );
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [searchValue, setSearchValue] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [status, setStatus] = useState('Kartendaten werden geladen …');
  const [error, setError] = useState<string | null>(null);

  const topicOptions = useMemo(
    () =>
      Array.from(new Set(features.flatMap((feature) => feature.properties.topics ?? [])))
        .sort((a, b) => a.localeCompare(b, 'de')),
    [features]
  );

  const filteredFeatures = useMemo(
    () =>
      features.filter((feature) => {
        const typeMatches = selectedTypes.includes(feature.properties.itemType);
        const topicMatches =
          selectedTopics.length === 0 ||
          feature.properties.topics.some((topic) => selectedTopics.includes(topic));
        return typeMatches && topicMatches;
      }),
    [features, selectedTypes, selectedTopics]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: process.env.NEXT_PUBLIC_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty',
      center: INITIAL_CENTER,
      zoom: 11.5,
      minZoom: 3,
      maxZoom: 18,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');
    mapRef.current = map;

    let disposed = false;

    map.on('load', async () => {
      try {
        const collection = await requestFeatures();
        if (disposed) return;

        allFeaturesRef.current = collection.features;
        setFeatures(collection.features);

        map.addSource('atlas-features', {
          type: 'geojson',
          data: asFeatureCollection(collection.features),
        });

        map.addLayer({
          id: 'atlas-polygons-fill',
          type: 'fill',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'MultiPolygon']],
          paint: { 'fill-color': '#176b61', 'fill-opacity': 0.22 },
        });

        map.addLayer({
          id: 'atlas-polygons-outline',
          type: 'line',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'MultiPolygon']],
          paint: { 'line-color': '#176b61', 'line-width': 2 },
        });

        map.addLayer({
          id: 'atlas-lines',
          type: 'line',
          source: 'atlas-features',
          filter: ['any', ['==', ['geometry-type'], 'LineString'], ['==', ['geometry-type'], 'MultiLineString']],
          paint: { 'line-color': '#176b61', 'line-width': 3 },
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
          const mapFeature = event.features?.[0];
          const id = String(mapFeature?.properties?.featureId ?? mapFeature?.id ?? '');
          const found = allFeaturesRef.current.find((candidate) => candidate.id === id);
          if (!found) return;
          setSelected(found);
          zoomToGeometry(map, found.geometry);
        };

        for (const layer of ['atlas-polygons-fill', 'atlas-polygons-outline', 'atlas-lines', 'atlas-points']) {
          map.on('click', layer, selectFeature);
          map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
        }

        const bounds = new LngLatBounds();
        for (const feature of collection.features) extendBoundsFromGeometry(feature.geometry, bounds);
        if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 64, maxZoom: 13, duration: 500 });

        setStatus(
          collection.features.length === 1
            ? '1 veröffentlichte Geometrie aus PostGIS'
            : `${collection.features.length} veröffentlichte Geometrien aus PostGIS`
        );
        setMapReady(true);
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

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const source = mapRef.current.getSource('atlas-features') as GeoJSONSource | undefined;
    source?.setData(asFeatureCollection(filteredFeatures));

    if (selected && !filteredFeatures.some((feature) => feature.id === selected.id)) {
      setSelected(null);
    }
  }, [filteredFeatures, mapReady, selected]);

  const loadSearch = async (query: string) => {
    setIsSearching(true);
    setError(null);
    setStatus(query ? 'Suche wird ausgeführt …' : 'Kartendaten werden geladen …');

    try {
      const collection = await requestFeatures(query);
      allFeaturesRef.current = collection.features;
      setFeatures(collection.features);
      setSelected(null);
      setAppliedSearch(query);
      setStatus(
        `${collection.features.length} Treffer im aktuellen Kartenausschnitt` +
        (query ? ` für „${query}“` : '')
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unbekannter Fehler';
      setError(message);
      setStatus('Die Suche konnte nicht ausgeführt werden.');
    } finally {
      setIsSearching(false);
    }
  };

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await loadSearch(searchValue.trim());
  };

  const clearSearch = async () => {
    setSearchValue('');
    await loadSearch('');
  };

  const toggleType = (type: AtlasItemType) => {
    setSelectedTypes((current) =>
      current.includes(type) ? current.filter((value) => value !== type) : [...current, type]
    );
  };

  const toggleTopic = (topic: string) => {
    setSelectedTopics((current) =>
      current.includes(topic) ? current.filter((value) => value !== topic) : [...current, topic]
    );
  };

  const chooseFeature = (feature: AtlasMapFeature) => {
    setSelected(feature);
    if (mapRef.current) zoomToGeometry(mapRef.current, feature.geometry);
  };

  const resetFilters = () => {
    setSelectedTypes(ITEM_TYPES.map((item) => item.value));
    setSelectedTopics([]);
    setSelected(null);
    void clearSearch();
  };

  return (
    <section className={styles.shell} aria-label="Interaktive Atlas-Karte">
      <div ref={containerRef} className={styles.map} />

      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div>
            <p className={styles.eyebrow}>AK KRITISCHE GEOGRAPHIE KÖLN</p>
            <h2>Atlas-Einträge</h2>
          </div>
          <span className={styles.count} aria-label={`${filteredFeatures.length} Kartenobjekte`}>
            {filteredFeatures.length}
          </span>
        </div>

        <p className={styles.status}>{status}</p>
        {error && <p className={styles.error} role="alert"><strong>Fehler:</strong> {error}</p>}

        <form className={styles.searchForm} onSubmit={submitSearch} role="search">
          <label className={styles.searchLabel} htmlFor="atlas-search">Atlas durchsuchen</label>
          <div className={styles.searchRow}>
            <input
              id="atlas-search"
              className={styles.searchInput}
              type="search"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Titel, Thema oder Quelle …"
              maxLength={120}
            />
            <button className={styles.searchButton} type="submit" disabled={isSearching}>
              {isSearching ? '…' : 'Suchen'}
            </button>
          </div>
          {(appliedSearch || searchValue) && (
            <button type="button" className={styles.textButton} onClick={() => void clearSearch()} disabled={isSearching}>
              Suche zurücksetzen
            </button>
          )}
          <p className={styles.help}>Sucht in Titeln, Kurzbeschreibungen, Themen und Quellen des aktuellen Kartenausschnitts.</p>
        </form>

        <div className={styles.filterGroup}>
          <div className={styles.filterHeading}>
            <h3>Eintragstyp</h3>
            <button type="button" className={styles.textButton} onClick={() => setSelectedTypes(ITEM_TYPES.map((item) => item.value))}>Alle</button>
          </div>
          <div className={styles.options}>
            {ITEM_TYPES.map((item) => (
              <label className={styles.option} key={item.value}>
                <input type="checkbox" checked={selectedTypes.includes(item.value)} onChange={() => toggleType(item.value)} />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className={styles.filterGroup}>
          <div className={styles.filterHeading}>
            <h3>Themen</h3>
            <button type="button" className={styles.textButton} onClick={() => setSelectedTopics([])}>Alle</button>
          </div>
          {topicOptions.length > 0 ? (
            <div className={styles.options}>
              {topicOptions.map((topic) => (
                <label className={styles.option} key={topic}>
                  <input type="checkbox" checked={selectedTopics.includes(topic)} onChange={() => toggleTopic(topic)} />
                  <span>{topic}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className={styles.muted}>Für die geladenen Einträge sind keine Themen vorhanden.</p>
          )}
          <p className={styles.help}>Bei mehreren ausgewählten Themen genügt die Zuordnung zu mindestens einem Thema.</p>
        </div>

        <div className={styles.listHeading}>
          <h3>Ergebnisse</h3>
          <button type="button" className={styles.textButton} onClick={resetFilters}>Filter zurücksetzen</button>
        </div>

        {filteredFeatures.length > 0 ? (
          <div className={styles.featureList}>
            {filteredFeatures.map((feature) => (
              <button
                type="button"
                key={feature.id}
                className={`${styles.featureButton} ${selected?.id === feature.id ? styles.featureButtonActive : ''}`}
                onClick={() => chooseFeature(feature)}
              >
                <span className={styles.featureTitle}>{feature.properties.title}</span>
                <span className={styles.featureMeta}>
                  {typeLabel(feature.properties.itemType)}
                  {feature.properties.topics.length > 0 ? ` · ${feature.properties.topics.join(', ')}` : ''}
                  {feature.properties.sources.length > 0 ? ` · ${feature.properties.sources.length} Quelle(n)` : ''}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>
            {error
              ? 'Die Kartendaten konnten nicht geladen werden.'
              : 'Keine Einträge entsprechen der Suche oder den aktuellen Filtern. Entwürfe werden in der öffentlichen Karte nicht angezeigt.'}
          </p>
        )}

        {selected && (
          <article className={styles.detail} aria-live="polite">
            <div className={styles.detailHeading}>
              <h3>Ausgewählter Eintrag</h3>
              <button type="button" className={styles.textButton} onClick={() => setSelected(null)}>Schließen</button>
            </div>
            <h4>{selected.properties.title}</h4>
            <p>{selected.properties.summary || 'Keine Kurzbeschreibung vorhanden.'}</p>
            <dl className={styles.details}>
              <div><dt>Typ</dt><dd>{typeLabel(selected.properties.itemType)}</dd></div>
              <div><dt>Themen</dt><dd>{selected.properties.topics.length ? selected.properties.topics.join(', ') : 'Keine Themen zugeordnet'}</dd></div>
              <div><dt>URL-Kennung</dt><dd>{selected.properties.slug}</dd></div>
            </dl>

            <section className={styles.sourcesSection}>
              <h5>Quellen und Nachweise</h5>
              {selected.properties.sources.length > 0 ? (
                <ul className={styles.sourceList}>
                  {selected.properties.sources.map((source) => <SourceDetails key={source.id} source={source} />)}
                </ul>
              ) : (
                <p className={styles.muted}>Für diesen Eintrag sind keine Quellen hinterlegt.</p>
              )}
            </section>
          </article>
        )}

        <p className={styles.footerNote}>
          Die öffentliche Karte zeigt ausschließlich veröffentlichte Atlas-Einträge mit Veröffentlichungsdatum. Die Suche ist auf den aktuell abgefragten Kartenausschnitt begrenzt.
        </p>
      </aside>
    </section>
  );
}
