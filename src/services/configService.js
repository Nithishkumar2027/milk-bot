'use strict';

/**
 * src/services/configService.js
 *
 * Wraps configRepo with an in-memory TTL cache.
 * Provides typed getters so callers don't have to cast strings.
 *
 * Cache is invalidated on every write (set()), so reads after writes
 * always return fresh data.
 */

const configRepo = require('../db/repositories/configRepo');
const { CONFIG_KEYS, DEFAULTS } = require('../utils/constants');

const CACHE_TTL_MS = 60_000; // 1 minute

// Map<key, { value: string, ts: number }>
const _cache = new Map();

function _isFresh(entry) {
  return entry && Date.now() - entry.ts < CACHE_TTL_MS;
}

// ── Core cache-aware get/set ──────────────────────────────────────────────────

/**
 * Get a raw string config value.
 * Returns null if the key doesn't exist in the DB.
 * @param {string} key
 * @returns {string|null}
 */
function get(key) {
  const cached = _cache.get(key);
  if (_isFresh(cached)) return cached.value;

  const value = configRepo.get(key);
  _cache.set(key, { value, ts: Date.now() });
  return value;
}

/**
 * Set a config value. Immediately invalidates the cache entry.
 * @param {string} key
 * @param {string|number} value
 */
function set(key, value) {
  configRepo.set(key, String(value));
  // Invalidate immediately so the next get() reads fresh
  _cache.delete(key);
}

/**
 * Dump all config (for /config command or debugging).
 * @returns {Record<string, string>}
 */
function getAll() {
  return configRepo.getAll();
}

// ── Typed getters (the recommended API for services) ─────────────────────────

/**
 * Price per packet in rupees.
 * @returns {number}
 */
function getPrice() {
  const raw = get(CONFIG_KEYS.PRICE_PER_PACKET);
  const n = raw ? Number(raw) : NaN;
  return isNaN(n) ? DEFAULTS.PRICE_PER_PACKET : n;
}

/**
 * UPI Virtual Payment Address (VPA).
 * @returns {string|null}
 */
function getUpiId() {
  return get(CONFIG_KEYS.UPI_ID) || null;
}

/**
 * UPI display name (shown on the payment screen).
 * @returns {string}
 */
function getUpiName() {
  return get(CONFIG_KEYS.UPI_NAME) || '';
}

/**
 * WhatsApp number (international format, e.g. 919876543210).
 * @returns {string|null}
 */
function getWhatsAppNumber() {
  return get(CONFIG_KEYS.WHATSAPP_NUMBER) || null;
}

/**
 * Cron expression for daily trigger.
 * @returns {string}
 */
function getScheduleTime() {
  return get(CONFIG_KEYS.SCHEDULE_TIME) || DEFAULTS.SCHEDULE_TIME;
}

module.exports = {
  get,
  set,
  getAll,
  getPrice,
  getUpiId,
  getUpiName,
  getWhatsAppNumber,
  getScheduleTime,
};
