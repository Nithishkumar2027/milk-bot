'use strict';

/**
 * src/db/index.js
 *
 * SQLite connection singleton.
 * Uses better-sqlite3 (synchronous API) — ideal for a single-user personal bot
 * where concurrency is not a concern and synchronous calls are simpler and safer.
 *
 * The DB is initialized once and reused across all modules via module caching.
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const appConfig = require('../config/app');
const logger = require('../utils/logger');

let _db = null;

/**
 * Returns the singleton DB connection, creating it on first call.
 * @returns {import('better-sqlite3').Database}
 */
function getDB() {
  if (_db) return _db;

  const dbPath = path.resolve(process.cwd(), appConfig.db.path);
  const dbDir = path.dirname(dbPath);

  // Ensure the data directory exists (important for Railway volumes)
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
    logger.info(`Created database directory: ${dbDir}`);
  }

  _db = new Database(dbPath, {
    // Verbose logging only in dev — logs every SQL statement executed
    verbose: appConfig.app.isDev
      ? (sql) => logger.debug(`[SQL] ${sql}`)
      : null,
  });

  // Performance & safety pragmas
  _db.pragma('journal_mode = WAL');     // Write-ahead log: better concurrency
  _db.pragma('foreign_keys = ON');      // Enforce FK constraints
  _db.pragma('synchronous = NORMAL');   // Safe default with WAL
  _db.pragma('cache_size = -64000');    // 64 MB page cache
  _db.pragma('busy_timeout = 5000');    // Wait up to 5s on lock contention

  logger.info(`Database connected: ${dbPath}`);
  return _db;
}

/**
 * Closes the database connection gracefully.
 * Call this on process shutdown.
 */
function closeDB() {
  if (_db) {
    _db.close();
    _db = null;
    logger.info('Database connection closed');
  }
}

module.exports = { getDB, closeDB };
