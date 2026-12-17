import { NextResponse } from 'next/server';
import type { QueryResultRow } from 'pg';
import type {
  AtlasGeometry,
  AtlasItemType,
  AtlasMapFeature,
  AtlasMapFeatureCollection,
  AtlasMapSource,
} from '@ak-atlas/contracts';
import { getAtlasPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_BBOX: [number, number, number, number] = [6.7, 50.7, 7.2, 51.1];
const ALLOWED_TYPES = new Set<AtlasItemType>([
  'place',
  'project',
  'event',
  'publication',
  'actor',
  'concept',
]);

interface MapFeatureRow extends QueryResultRow {
  feature_id: string;
  item_id: string;
  slug: string;
  title: string;
  summary: string | null;
  item_type: AtlasItemType;
  topics: string[] | null;
  sources: AtlasMapSource[] | null;
  geometry: AtlasGeometry;
}

function parseBbox(value: string | null): [number, number, number, number] | null {
  if (!value) return DEFAULT_BBOX;
  const parts = value.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;

  const [west, south, east, north] = parts;
  if (
    west < -180 || east > 180 || south < -90 || north > 90 ||
    west >= east || south >= north
  ) {
    return null;
  }

  return [west, south, east, north];
}

function escapeLike(value: string): string {
  return value.replace(/[!%_]/g, (character) => `!${character}`);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const bbox = parseBbox(url.searchParams.get('bbox'));

  if (!bbox) {
    return NextResponse.json(
      { error: 'Ungültige bbox. Erwartet werden west,south,east,north.' },
      { status: 400 }
    );
  }

  const requestedLimit = Number.parseInt(url.searchParams.get('limit') ?? '1000', 10);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), 3000)
    : 1000;

  const requestedTypes = (url.searchParams.get('types') ?? '')
    .split(',')
    .map((type) => type.trim())
    .filter(Boolean);

  const invalidTypes = requestedTypes.filter(
    (type) => !ALLOWED_TYPES.has(type as AtlasItemType)
  );
  if (invalidTypes.length > 0) {
    return NextResponse.json(
      { error: `Unbekannte Eintragstypen: ${invalidTypes.join(', ')}` },
      { status: 400 }
    );
  }

  const values: unknown[] = [...bbox, limit];
  let nextParameter = 6;

  const typeFilter = requestedTypes.length > 0
    ? `AND ai.item_type::text = ANY($${nextParameter++}::text[])`
    : '';
  if (requestedTypes.length > 0) values.push(requestedTypes);

  const rawSearch = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
  const searchFilter = rawSearch
    ? `AND (
        ai.title ILIKE $${nextParameter} ESCAPE '!'
        OR COALESCE(ai.summary, '') ILIKE $${nextParameter} ESCAPE '!'
        OR ai.slug ILIKE $${nextParameter} ESCAPE '!'
        OR EXISTS (
          SELECT 1
          FROM public.item_topics AS search_it
          INNER JOIN public.topics AS search_t ON search_t.id = search_it.topic_id
          WHERE search_it.item_id = ai.id
            AND (
              search_t.label ILIKE $${nextParameter} ESCAPE '!'
              OR COALESCE(search_t.description, '') ILIKE $${nextParameter} ESCAPE '!'
            )
        )
        OR EXISTS (
          SELECT 1
          FROM public.item_sources AS search_is
          INNER JOIN public.sources AS search_s ON search_s.id = search_is.source_id
          WHERE search_is.item_id = ai.id
            AND (
              search_s.title ILIKE $${nextParameter} ESCAPE '!'
              OR COALESCE(search_s.citation, '') ILIKE $${nextParameter} ESCAPE '!'
              OR COALESCE(search_s.source_type, '') ILIKE $${nextParameter} ESCAPE '!'
              OR COALESCE(search_is.note, '') ILIKE $${nextParameter} ESCAPE '!'
            )
        )
      )`
    : '';
  if (rawSearch) values.push(`%${escapeLike(rawSearch)}%`);

  try {
    const result = await getAtlasPool().query<MapFeatureRow>(
      `
        SELECT
          sf.id::text AS feature_id,
          ai.id::text AS item_id,
          ai.slug,
          ai.title,
          ai.summary,
          ai.item_type::text AS item_type,
          COALESCE(topic_agg.labels, '[]'::jsonb) AS topics,
          COALESCE(source_agg.sources, '[]'::jsonb) AS sources,
          ST_AsGeoJSON(sf.geom, 6)::json AS geometry
        FROM public.spatial_features AS sf
        INNER JOIN public.atlas_items AS ai ON ai.id = sf.item_id
        LEFT JOIN LATERAL (
          SELECT jsonb_agg(t.label ORDER BY t.label) AS labels
          FROM public.item_topics AS it
          INNER JOIN public.topics AS t ON t.id = it.topic_id
          WHERE it.item_id = ai.id
        ) AS topic_agg ON TRUE
        LEFT JOIN LATERAL (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', s.id::text,
              'title', s.title,
              'citation', s.citation,
              'url', s.url,
              'sourceType', s.source_type,
              'license', s.license,
              'accessedAt', s.accessed_at,
              'note', source_link.note
            ) ORDER BY s.title
          ) AS sources
          FROM public.item_sources AS source_link
          INNER JOIN public.sources AS s ON s.id = source_link.source_id
          WHERE source_link.item_id = ai.id
        ) AS source_agg ON TRUE
        WHERE ai.status = 'published'
          AND ai.published_at IS NOT NULL
          AND ST_Intersects(
            sf.geom,
            ST_MakeEnvelope($1, $2, $3, $4, 4326)
          )
          ${typeFilter}
          ${searchFilter}
        ORDER BY ai.title, sf.id
        LIMIT $5
      `,
      values
    );

    const features: AtlasMapFeature[] = result.rows.map((row) => ({
      type: 'Feature',
      id: row.feature_id,
      geometry: row.geometry,
      properties: {
        featureId: row.feature_id,
        itemId: row.item_id,
        slug: row.slug,
        title: row.title,
        summary: row.summary,
        itemType: row.item_type,
        topics: row.topics ?? [],
        sources: row.sources ?? [],
      },
    }));

    const response: AtlasMapFeatureCollection = {
      type: 'FeatureCollection',
      features,
    };

    return NextResponse.json(response, {
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('[api/v1/map/features] Datenbankabfrage fehlgeschlagen:', error);
    return NextResponse.json(
      { error: 'Kartendaten konnten nicht geladen werden.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
