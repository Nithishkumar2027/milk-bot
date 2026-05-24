"use strict";

/**
 * src/db/migrate.js
 *
 * Schema migrations using a simple versioned approach.
 * Each migration is idempotent (IF NOT EXISTS / INSERT OR IGNORE).
 * Runs automatically on startup via src/index.js.
 *
 * To add a new migration: append to the MIGRATIONS array.
 * The migration_version table tracks which have been applied.
 */

const { getDB } = require("./index");
const logger = require("../utils/logger");
const { CONFIG_KEYS, DEFAULTS } = require("../utils/constants");

const MIGRATIONS = [
  {
    version: 1,
    name: "initial_schema",
    up(db) {
      // ── daily_logs ────────────────────────────────────────────────────────
      db.exec(`
        CREATE TABLE IF NOT EXISTS daily_logs (
          id                       INTEGER PRIMARY KEY AUTOINCREMENT,
          date                     TEXT    NOT NULL UNIQUE,      -- YYYY-MM-DD IST
          packets_consumed         INTEGER DEFAULT NULL,
          amount                   REAL    DEFAULT NULL,
          packets_ordered_next_day INTEGER DEFAULT NULL,
          payment_status           TEXT    NOT NULL DEFAULT 'pending'
                                   CHECK (payment_status IN ('pending', 'paid')),
          state                    TEXT    NOT NULL DEFAULT 'WAIT_CONSUMPTION'
                                   CHECK (state IN (
                                     'WAIT_CONSUMPTION',
                                     'PAYMENT_PENDING',
                                     'WAIT_NEXT_DAY',
                                     'COMPLETED'
                                   )),
          retry_count              INTEGER NOT NULL DEFAULT 0,
          last_prompted_at         TEXT    DEFAULT NULL,         -- UTC datetime string
          created_at               TEXT    NOT NULL DEFAULT (datetime('now')),
          updated_at               TEXT    NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_daily_logs_date
          ON daily_logs(date DESC);
      `);

      // Auto-update updated_at on every row change
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_daily_logs_updated_at
        AFTER UPDATE ON daily_logs
        FOR EACH ROW
        BEGIN
          UPDATE daily_logs
          SET    updated_at = datetime('now')
          WHERE  id = OLD.id;
        END;
      `);

      // ── config ─────────────────────────────────────────────────────────────
      db.exec(`
        CREATE TABLE IF NOT EXISTS config (
          key        TEXT NOT NULL PRIMARY KEY,
          value      TEXT NOT NULL,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TRIGGER IF NOT EXISTS trg_config_updated_at
        AFTER UPDATE ON config
        FOR EACH ROW
        BEGIN
          UPDATE config
          SET    updated_at = datetime('now')
          WHERE  key = OLD.key;
        END;
      `);

      // ── Seed default config values (only if not already present) ──────────
      const seedConfig = db.prepare(`
        INSERT OR IGNORE INTO config (key, value)
        VALUES (?, ?)
      `);

      const seedMany = db.transaction((pairs) => {
        for (const [key, value] of pairs) {
          seedConfig.run(key, String(value));
        }
      });

      seedMany([
        [CONFIG_KEYS.PRICE_PER_PACKET, DEFAULTS.PRICE_PER_PACKET],
        [CONFIG_KEYS.SCHEDULE_TIME, DEFAULTS.SCHEDULE_TIME],
      ]);

      logger.info("Migration 1: initial_schema applied");
    },
  },
];

/**
 * Applies all pending migrations in order.
 * Safe to call multiple times (idempotent).
 */
function runMigrations() {
  const db = getDB();

  // Create the migration tracker table
  db.exec(`
    CREATE TABLE IF NOT EXISTS migration_version (
      version    INTEGER NOT NULL PRIMARY KEY,
      name       TEXT    NOT NULL,
      applied_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const getApplied = db.prepare(
    "SELECT version FROM migration_version WHERE version = ?",
  );
  const markApplied = db.prepare(
    "INSERT INTO migration_version (version, name) VALUES (?, ?)",
  );

  for (const migration of MIGRATIONS) {
    const already = getApplied.get(migration.version);
    if (already) {
      logger.debug(
        `Migration ${migration.version} (${migration.name}) already applied, skipping`,
      );
      continue;
    }

    logger.info(`Applying migration ${migration.version}: ${migration.name}`);

    // Run inside a transaction so partial failure doesn't corrupt state
    const applyMigration = db.transaction(() => {
      migration.up(db);
      markApplied.run(migration.version, migration.name);
    });

    applyMigration();
    logger.info(`Migration ${migration.version} applied successfully`);
  }

  logger.info("All migrations up to date");
}

module.exports = { runMigrations };
