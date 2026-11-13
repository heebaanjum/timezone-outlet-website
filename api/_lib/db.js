const { Pool } = require('pg');
const { ConfigError } = require('./errors');
const { SCHEMA_VERSION, SCHEMA_SQL } = require('./schema');

let pool = null;
let schemaReady = null;

function getPool() {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) {
    throw new ConfigError('The order database is not configured (missing DATABASE_URL).');
  }
  pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000,
  });
  pool.on('error', (err) => console.error('[db] idle connection error', err.message));
  return pool;
}

async function migrate(p) {
  try {
    const r = await p.query("SELECT value FROM tz_meta WHERE key = 'schema_version'");
    if (r.rows[0] && Number(r.rows[0].value) >= SCHEMA_VERSION) return;
  } catch (err) {
    if (err.code !== '42P01') throw err; // 42P01 = table doesn't exist yet (first run)
  }
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(7203141)');
    await client.query(SCHEMA_SQL);
    await client.query(
      "INSERT INTO tz_meta (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
      [String(SCHEMA_VERSION)]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function ensureSchema() {
  if (!schemaReady) {
    schemaReady = migrate(getPool()).catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

async function query(text, params) {
  await ensureSchema();
  return getPool().query(text, params);
}

async function withTransaction(fn) {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { query, withTransaction };
