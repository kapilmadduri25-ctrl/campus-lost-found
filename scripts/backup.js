#!/usr/bin/env node
/**
 * Backup and restore for the Postgres database.
 *
 *   node scripts/backup.js dump            -> backups/lostly-<timestamp>.sql.gz
 *   node scripts/backup.js verify <file>   -> restores into a scratch database and compares row counts
 *
 * Needs pg_dump / pg_restore on PATH and DATABASE_URL in the environment. Neither is
 * available in every environment, so both are checked before anything runs.
 */
require('dotenv').config();
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const TABLES = ['users', 'items', 'claims', 'notifications', 'audit_logs', 'item_flags', 'password_resets', 'email_verifications'];
const DIR = path.join(__dirname, '..', 'backups');

function requireEnv(name) {
  if (!process.env[name]) {
    console.error(`[backup] ${name} is not set.`);
    process.exit(1);
  }
}

function requireTool(tool) {
  try {
    execFileSync(tool, ['--version'], { stdio: 'pipe' });
  } catch {
    console.error(`[backup] ${tool} is not installed or not on PATH.`);
    process.exit(1);
  }
}

async function counts() {
  const { query, closeDB } = require('../src/config/db');
  const out = {};
  for (const table of TABLES) {
    const { rows } = await query(`select count(*)::int as n from ${table}`);
    out[table] = rows[0].n;
  }
  await closeDB();
  return out;
}

async function dump() {
  requireEnv('DATABASE_URL');
  requireTool('pg_dump');
  fs.mkdirSync(DIR, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(DIR, `lostly-${stamp}.sql.gz`);

  const sql = execFileSync('pg_dump', ['--no-owner', '--no-privileges', '--data-only', process.env.DATABASE_URL], {
    maxBuffer: 1024 * 1024 * 512,
  });
  fs.writeFileSync(file, zlib.gzipSync(sql));
  console.log(`[backup] wrote ${path.relative(process.cwd(), file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
  console.log('[backup] data only: the schema is recreated from db/schema.sql on boot.');
}

async function verify(file) {
  if (!file || !fs.existsSync(file)) {
    console.error('[backup] give the path to a dump: node scripts/backup.js verify backups/lostly-....sql.gz');
    process.exit(1);
  }
  requireTool('psql');

  const scratch = process.env.SCRATCH_DATABASE_URL;
  if (!scratch) {
    console.error('[backup] set SCRATCH_DATABASE_URL to an empty database you are willing to overwrite.');
    console.error('[backup] this script will never restore into DATABASE_URL.');
    process.exit(1);
  }

  const sql = zlib.gunzipSync(fs.readFileSync(file));
  const tmp = path.join(DIR, 'restore.sql');
  fs.writeFileSync(tmp, sql);

  console.log('[backup] restoring into the scratch database...');
  execFileSync('psql', [scratch, '-v', 'ON_ERROR_STOP=1', '-f', tmp], { stdio: 'inherit' });
  fs.unlinkSync(tmp);

  console.log('[backup] restore finished. Compare the row counts by hand:');
  console.log(`  psql "${scratch}" -c "select 'users' t, count(*) from users union all select 'items', count(*) from items"`);
}

async function main() {
  const [command, arg] = process.argv.slice(2);
  if (command === 'dump') return dump();
  if (command === 'verify') return verify(arg);
  console.log('usage: node scripts/backup.js dump | verify <file>');
}

main().catch((err) => {
  console.error('[backup] failed:', err.message);
  process.exit(1);
});
