export type AtlasItemType =
  | 'place'
  | 'project'
  | 'event'
  | 'publication'
  | 'actor'
  | 'concept';

export type GeoJSONPosition = [number, number] | [number, number, number];

export type AtlasGeometry =
  | { type: 'Point'; coordinates: GeoJSONPosition }
  | { type: 'MultiPoint'; coordinates: GeoJSONPosition[] }
  | { type: 'LineString'; coordinates: GeoJSONPosition[] }
  | { type: 'MultiLineString'; coordinates: GeoJSONPosition[][] }
  | { type: 'Polygon'; coordinates: GeoJSONPosition[][] }
  | { type: 'MultiPolygon'; coordinates: GeoJSONPosition[][][] }
  | { type: 'GeometryCollection'; geometries: AtlasGeometry[] };

export interface AtlasMapSource {
  id: string;
  title: string;
  citation: string | null;
  url: string | null;
  sourceType: string | null;
  license: string | null;
  accessedAt: string | null;
  note: string | null;
}

export interface AtlasMapFeatureProperties {
  featureId: string;
  itemId: string;
  slug: string;
  title: string;
  summary: string | null;
  itemType: AtlasItemType;
  topics: string[];
  sources: AtlasMapSource[];
}

export interface AtlasMapFeature {
  type: 'Feature';
  id: string;
  geometry: AtlasGeometry;
  properties: AtlasMapFeatureProperties;
}

export interface AtlasMapFeatureCollection {
  type: 'FeatureCollection';
  features: AtlasMapFeature[];
}

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponse<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  meta: { page: number; pageSize: number; total?: number; nextCursor?: string };
}

export interface MapFeaturesQuery {
  bbox: [west: number, south: number, east: number, north: number];
  types?: AtlasItemType[];
  topics?: string[];
  q?: string;
  limit?: number;
}
