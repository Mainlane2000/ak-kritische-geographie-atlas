import { NextResponse } from 'next/server';
import type { QueryResultRow } from 'pg';
import type {
  AtlasGeometry,
  AtlasItemType,
  AtlasMapFeature,
  AtlasMapFeatureCollection,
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
  const typeFilter = requestedTypes.length > 0
    ? 'AND ai.item_type = ANY($6::text[])'
    : '';
  if (requestedTypes.length > 0) values.push(requestedTypes);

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
          ST_AsGeoJSON(sf.geom, 6)::json AS geometry
        FROM public.spatial_features AS sf
        INNER JOIN public.atlas_items AS ai ON ai.id = sf.item_id
        LEFT JOIN LATERAL (
          SELECT jsonb_agg(t.label ORDER BY t.label) AS labels
          FROM public.item_topics AS it
          INNER JOIN public.topics AS t ON t.id = it.topic_id
          WHERE it.item_id = ai.id
        ) AS topic_agg ON TRUE
        WHERE ai.status = 'published'
          AND ai.published_at IS NOT NULL
          AND ST_Intersects(
            sf.geom,
            ST_MakeEnvelope($1, $2, $3, $4, 4326)
          )
          ${typeFilter}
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
      },
    }));

    const response: AtlasMapFeatureCollection = {
      type: 'FeatureCollection',
      features,
    };

    return NextResponse.json(response, {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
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
