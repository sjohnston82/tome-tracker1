// Run explicitly for a reviewed release, never as an automatic application startup.
// Credentials stay in the deployment environment. Logs contain counts only.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { PrismaClient } = require('@prisma/client');
const tables = ['users', 'authors', 'books', 'works', 'series', 'series_entries', 'book_contents', 'reading_sessions', 'reading_logs', 'collection_imports', 'wishlist_items', 'journal_entries', 'reading_reflections', 'loans', 'reading_time', 'reading_items', 'password_reset_tokens', 'undo_actions'];
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const canonical = value => value instanceof Date ? value.toISOString() : typeof value === 'bigint' ? value.toString() : Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
const digest = value => createHash('sha256').update(value).digest('hex');
async function snapshot(db, columns) {
  return db.$transaction(async tx => {
    const result = {};
    for (const [table, fields] of Object.entries(columns)) {
      const rows = await tx.$queryRawUnsafe(`SELECT ${fields.map(quote).join(',')} FROM ${quote(table)}`);
      if (rows.length > 200000) throw new Error('Release snapshot limit exceeded. Review the database separately.');
      const encoded = rows.map(row => JSON.stringify(canonical(row))).sort();
      result[table] = { count: rows.length, digest: digest(JSON.stringify(encoded)) };
    }
    return result;
  }, { isolationLevel: 'RepeatableRead', timeout: 60000 });
}
async function main() {
  if (!process.env.DATABASE_URL) throw new Error('A deployment database is required.');
  const db = new PrismaClient();
  try {
    const migrationsPath = path.join(__dirname, '..', 'prisma', 'migrations');
    const names = fs.readdirSync(migrationsPath, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    const applied = await db.$queryRawUnsafe('SELECT migration_name, checksum, finished_at, rolled_back_at FROM "_prisma_migrations"');
    if (applied.some(row => !row.finished_at && !row.rolled_back_at)) throw new Error('An unfinished database migration needs review.');
    for (const row of applied.filter(row => row.finished_at && !row.rolled_back_at)) {
      if (!names.includes(row.migration_name)) throw new Error('The database contains an unexpected migration. Release stopped.');
      const sql = fs.readFileSync(path.join(migrationsPath, row.migration_name, 'migration.sql'), 'utf8'), lf = sql.replaceAll('\r\n', '\n');
      if (![sql, lf, lf.replaceAll('\n', '\r\n')].some(value => digest(value) === row.checksum)) throw new Error(`Reviewed migration differs from database history: ${row.migration_name}`);
    }
    const schema = await db.$queryRawUnsafe("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position");
    const columns = {};
    for (const row of schema) if (tables.includes(row.table_name)) (columns[row.table_name] ??= []).push(row.column_name);
    if (!columns.users || !columns.books) throw new Error('The expected Tome Tracker database was not found.');
    const before = await snapshot(db, columns);
    console.log(JSON.stringify({ migrationReview: 'verified', existingCounts: Object.fromEntries(Object.entries(before).map(([name, row]) => [name, row.count])), pending: names.filter(name => !applied.some(row => row.migration_name === name && row.finished_at && !row.rolled_back_at)) }));
    const migration = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: process.env, timeout: 180000 });
    const redact = text => String(text || '').replaceAll(process.env.DATABASE_URL, '[database connection]').replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[database connection]');
    if (migration.status !== 0) { console.error(redact(migration.stdout), redact(migration.stderr)); throw new Error('Migration did not complete. The prior application remains the release target.'); }
    const after = await snapshot(db, columns);
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('Existing records changed during the release snapshot window. Review before publishing; concurrent application writes may also cause this guard.');
    console.log(JSON.stringify({ migrationsApplied: true, existingRecordsUnchanged: true, accounts: after.users.count, physicalBooks: after.books.count }));
  } finally { await db.$disconnect(); }
}
if (require.main === module) main().catch(error => { const message = error instanceof Error ? error.message : 'Release verification failed.'; console.error(process.env.DATABASE_URL ? message.replaceAll(process.env.DATABASE_URL, '[database connection]') : message); process.exitCode = 1; });
module.exports = { canonical, digest, snapshot };
