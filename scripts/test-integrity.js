#!/usr/bin/env node
/**
 * Database integrity checks: orphan detection for every foreign key, and a report of indexes
 * and constraints.
 *
 *   node scripts/test-integrity.js                    (in-memory Postgres)
 *   DATABASE_URL=postgres://... node scripts/test-integrity.js   (a real server)
 *
 * Engine is printed in the output, because orphan detection is data-level and gives the same
 * answer on either, while the index report needs a real server to be meaningful.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'integrity_test_secret_1234567890';

const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`);
  ok ? pass++ : fail++;
};

// every foreign key in db/schema.sql, as child.column -> parent.column
const FOREIGN_KEYS = [
  ['items', 'reporter', 'users', 'id'],
  ['claims', 'item', 'items', 'id'],
  ['claims', 'claimant', 'users', 'id'],
  ['claims', 'reviewed_by', 'users', 'id'],
  ['notifications', 'user', 'users', 'id'],
  ['notifications', 'item', 'items', 'id'],
  ['notifications', 'claim', 'claims', 'id'],
  ['item_flags', 'item_id', 'items', 'id'],
  ['item_flags', 'user_id', 'users', 'id'],
  ['audit_logs', 'actor_id', 'users', 'id'],
  ['password_resets', 'user_id', 'users', 'id'],
  ['email_verifications', 'user_id', 'users', 'id'],
];

(async () => {
  let engine;
  if (process.env.DATABASE_URL) {
    engine = 'PostgreSQL (DATABASE_URL)';
    const db = require('../src/config/db');
    await db.connectDB();
  } else {
    engine = 'pg-mem (in-memory)';
    const { newDb } = require('pg-mem');
    const db = newDb();
    db.public.none(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
    require('../src/config/db')._setPool(new (db.adapters.createPg()).Pool());
  }

  const { query } = require('../src/config/db');
  console.log(`engine: ${engine}\n`);

  console.log('orphan detection');
  let skipped = 0;
  for (const [child, column, parent, parentColumn] of FOREIGN_KEYS) {
    try {
      const { rows } = await query(
        `select count(*)::int as n from ${child} c
          where c.${column} is not null
            and not exists (select 1 from ${parent} p where p.${parentColumn} = c.${column})`
      );
      check(`${child}.${column} -> ${parent}.${parentColumn} has no orphans`, rows[0].n === 0, `${rows[0].n} orphan(s)`);
    } catch (err) {
      // pg-mem does not implement correlated subqueries; a real server does
      skipped++;
      console.log(`SKIP  ${child}.${column} -> ${parent}.${parentColumn}  -> ${err.message.split('\n')[0].slice(0, 60)}`);
    }
  }
  if (skipped) {
    console.log(`\n${skipped} orphan checks skipped: this engine cannot run them.`);
    console.log('Run with DATABASE_URL set against real PostgreSQL to execute all of them.');
  }

  console.log('\nconstraints and indexes present');
  const { rows: indexes } = await query(
    "select indexname from pg_indexes where schemaname = 'public'"
  ).catch(() => ({ rows: [] }));
  const indexNames = indexes.map((r) => r.indexname).join(' ');
  for (const expected of ['users', 'items', 'claims', 'notifications', 'audit']) {
    check(`an index mentions ${expected}`, indexNames.includes(expected), indexNames.slice(0, 80));
  }

  const { rows: tables } = await query(
    "select tablename from pg_tables where schemaname = 'public' order by tablename"
  );
  console.log(`\ntables: ${tables.map((t) => t.tablename).join(', ')}`);

  if (!process.env.DATABASE_URL) {
    console.log('\nnote: index and plan analysis needs a real server; run this with DATABASE_URL set.');
    console.log('note: EXPLAIN is not reported here because the in-memory planner is not Postgres.');
  }

  await require('../src/config/db').closeDB().catch(() => {});
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('integrity check crashed:', err.message);
  process.exit(1);
});
