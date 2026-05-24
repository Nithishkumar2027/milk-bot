'use strict';

/**
 * src/db/repositories/configRepo.js
 *
 * Data Access Object for the config key-value store.
 * All methods synchronous.
 */

const { getDB } = require('../index');

let _stmts = null;

function stmts() {
  if (_stmts) return _stmts;
  const db = getDB();

  _stmts = {
    get: db.prepare('SELECT value FROM config WHERE key = ?'),

    set: db.prepare(`
      INSERT INTO config (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `),

    getAll: db.prepare('SELECT key, value FROM config ORDER BY key'),

    delete: db.prepare('DELETE FROM config WHERE key = ?'),
  };

  return _stmts;
}

/**
 * Get a config value by key.
 * @param {string} key
 * @returns {string|null}
 */
function get(key) {
  const row = stmts().get.get(key);
  return row ? row.value : null;
}

/**
 * Set (upsert) a config value.
 * @param {string} key
 * @param {string} value - Always stored as string
 */
function set(key, value) {
  return stmts().set.run(key, String(value));
}

/**
 * Get all config entries as a plain object.
 * @returns {Record<string, string>}
 */
function getAll() {
  const rows = stmts().getAll.all();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/**
 * Delete a config entry (use with caution).
 * @param {string} key
 */
function remove(key) {
  return stmts().delete.run(key);
}

module.exports = { get, set, getAll, remove };
