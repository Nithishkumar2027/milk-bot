'use strict';

/**
 * src/db/repositories/logsRepo.js
 *
 * Data Access Object for the daily_logs table.
 * All methods are synchronous (better-sqlite3).
 *
 * Business logic does NOT belong here — keep this as a thin data layer.
 */

const { getDB } = require('../index');

// ── Prepared statements (lazy-initialized to avoid DB-not-ready issues) ───────
let _stmts = null;

function stmts() {
  if (_stmts) return _stmts;
  const db = getDB();

  _stmts = {
    findByDate: db.prepare(`
      SELECT * FROM daily_logs WHERE date = ?
    `),

    create: db.prepare(`
      INSERT INTO daily_logs (date, state, payment_status, retry_count)
      VALUES (@date, @state, @payment_status, @retry_count)
    `),

    update: db.prepare(`
      UPDATE daily_logs
      SET
        packets_consumed         = COALESCE(@packets_consumed, packets_consumed),
        amount                   = COALESCE(@amount, amount),
        packets_ordered_next_day = COALESCE(@packets_ordered_next_day, packets_ordered_next_day),
        payment_status           = COALESCE(@payment_status, payment_status),
        state                    = COALESCE(@state, state),
        retry_count              = COALESCE(@retry_count, retry_count),
        last_prompted_at         = COALESCE(@last_prompted_at, last_prompted_at)
      WHERE date = @date
    `),

    /** Returns logs where state != COMPLETED — used by retry scheduler */
    findIncomplete: db.prepare(`
      SELECT * FROM daily_logs
      WHERE state != 'COMPLETED'
      ORDER BY date DESC
    `),

    /** Monthly aggregation for /summary */
    monthlySummary: db.prepare(`
      SELECT
        COUNT(*)                                             AS total_days,
        SUM(packets_consumed)                               AS total_packets,
        SUM(amount)                                         AS total_amount,
        SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END)    AS paid_count,
        SUM(CASE WHEN payment_status = 'pending' THEN 1 ELSE 0 END)  AS pending_count,
        SUM(CASE WHEN payment_status = 'paid' THEN amount ELSE 0 END) AS paid_amount,
        SUM(CASE WHEN payment_status = 'pending' THEN amount ELSE 0 END) AS pending_amount
      FROM daily_logs
      WHERE date LIKE ? || '%'
        AND state = 'COMPLETED'
    `),

    /** Last N completed entries for insights */
    recentCompleted: db.prepare(`
      SELECT * FROM daily_logs
      WHERE state = 'COMPLETED'
      ORDER BY date DESC
      LIMIT ?
    `),

    /** All completed entries in a month */
    monthlyDetail: db.prepare(`
      SELECT date, packets_consumed, amount, payment_status, packets_ordered_next_day
      FROM daily_logs
      WHERE date LIKE ? || '%'
        AND state = 'COMPLETED'
      ORDER BY date ASC
    `),
  };

  return _stmts;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Find a log entry by date string (YYYY-MM-DD).
 * @param {string} date
 * @returns {object|undefined}
 */
function findByDate(date) {
  return stmts().findByDate.get(date);
}

/**
 * Create a new daily log entry.
 * @param {{ date: string, state: string, payment_status: string, retry_count: number }} data
 */
function create(data) {
  return stmts().create.run(data);
}

/**
 * Partially update a daily log entry.
 * Only provided fields are updated (COALESCE pattern in SQL).
 * @param {string} date
 * @param {object} fields - Any subset of daily_logs columns
 */
function update(date, fields) {
  return stmts().update.run({
    date,
    packets_consumed: fields.packets_consumed ?? null,
    amount: fields.amount ?? null,
    packets_ordered_next_day: fields.packets_ordered_next_day ?? null,
    payment_status: fields.payment_status ?? null,
    state: fields.state ?? null,
    retry_count: fields.retry_count ?? null,
    last_prompted_at: fields.last_prompted_at ?? null,
  });
}

/**
 * Returns all logs not yet in COMPLETED state.
 * @returns {object[]}
 */
function findIncomplete() {
  return stmts().findIncomplete.all();
}

/**
 * Returns aggregated stats for a given month prefix (YYYY-MM).
 * @param {string} monthPrefix - e.g. "2024-01"
 * @returns {object}
 */
function getMonthlySummary(monthPrefix) {
  return stmts().monthlySummary.get(monthPrefix);
}

/**
 * Returns last N completed log entries.
 * @param {number} limit
 * @returns {object[]}
 */
function getRecentCompleted(limit = 7) {
  return stmts().recentCompleted.all(limit);
}

/**
 * Returns all completed entries for a month.
 * @param {string} monthPrefix
 * @returns {object[]}
 */
function getMonthlyDetail(monthPrefix) {
  return stmts().monthlyDetail.all(monthPrefix);
}

module.exports = {
  findByDate,
  create,
  update,
  findIncomplete,
  getMonthlySummary,
  getRecentCompleted,
  getMonthlyDetail,
};
