'use strict';

/**
 * src/utils/dateUtils.js
 *
 * All date operations are performed in IST (Asia/Kolkata, UTC+5:30).
 * We never use new Date() raw in business logic — always go through these helpers.
 *
 * SQLite stores dates as TEXT in YYYY-MM-DD format.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // UTC+5:30

/**
 * Returns current date in IST as a YYYY-MM-DD string.
 * @returns {string} e.g. "2024-01-15"
 */
function getTodayIST() {
  const utcNow = Date.now();
  const istNow = new Date(utcNow + IST_OFFSET_MS);
  return toDateString(istNow);
}

/**
 * Returns current Date object adjusted to IST.
 * @returns {Date}
 */
function getNowIST() {
  return new Date(Date.now() + IST_OFFSET_MS);
}

/**
 * Converts a Date to YYYY-MM-DD string.
 * @param {Date} date
 * @returns {string}
 */
function toDateString(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns YYYYMMDD compact form for use in callback data.
 * @param {string} dateStr - YYYY-MM-DD
 * @returns {string} e.g. "20240115"
 */
function toCompact(dateStr) {
  return dateStr.replace(/-/g, '');
}

/**
 * Parses a compact date string back to YYYY-MM-DD.
 * @param {string} compact - e.g. "20240115"
 * @returns {string} e.g. "2024-01-15"
 */
function fromCompact(compact) {
  if (!compact || compact.length !== 8) return null;
  return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
}

/**
 * Returns YYYY-MM prefix for the current IST month.
 * Used for monthly summary queries.
 * @returns {string} e.g. "2024-01"
 */
function getCurrentMonthPrefix() {
  const today = getTodayIST();
  return today.slice(0, 7); // "YYYY-MM"
}

/**
 * Returns the number of minutes elapsed since a given ISO timestamp string.
 * @param {string} isoTimestamp - UTC ISO string as stored by SQLite datetime('now')
 * @returns {number}
 */
function minutesSince(isoTimestamp) {
  if (!isoTimestamp) return Infinity;
  const thenMs = new Date(isoTimestamp + 'Z').getTime(); // SQLite stores UTC without Z
  return (Date.now() - thenMs) / 60_000;
}

/**
 * Human-readable date string in IST.
 * @param {string} dateStr - YYYY-MM-DD
 * @returns {string} e.g. "15 Jan 2024"
 */
function toHuman(dateStr) {
  const [y, m, d] = dateStr.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${parseInt(d, 10)} ${months[parseInt(m, 10) - 1]} ${y}`;
}

module.exports = { getTodayIST, getNowIST, toDateString, toCompact, fromCompact, getCurrentMonthPrefix, minutesSince, toHuman };
