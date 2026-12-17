import { Pool } from 'pg';

// Connection from the Next.js server (running on the Mac host) to the
// PostgreSQL port published by Docker Compose on localhost:5432.
// Never import this module from a Client Component.

type GlobalWithAtlasPool = typeof globalThis & {
  atlasPostgresPool?: Pool;
};

const globalForAtlas = globalThis as GlobalWithAtlasPool;

export function getAtlasPool(): Pool {
  if (globalForAtlas.atlasPostgresPool) {
    return globalForAtlas.atlasPostgresPool;
  }

  const password = process.env.POSTGRES_PASSWORD;
  if (!password) {
    throw new Error(
      'POSTGRES_PASSWORD fehlt. Starte Next.js aus dem Projektordner mit den Variablen aus der .env-Datei.'
    );
  }

  const pool = new Pool({
    host: process.env.ATLAS_DB_HOST ?? '127.0.0.1',
    port: Number(process.env.ATLAS_DB_PORT ?? '5432'),
    database: process.env.POSTGRES_DB ?? 'atlas',
    user: process.env.POSTGRES_USER ?? 'atlas',
    password,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  globalForAtlas.atlasPostgresPool = pool;
  return pool;
}
