'use strict';

/**
 * src/utils/constants.js
 *
 * Single source of truth for all magic strings and numbers.
 * Using Object.freeze() to prevent accidental mutation at runtime.
 */

/**
 * FSM states for the daily flow.
 * Transition map:
 *   WAIT_CONSUMPTION → PAYMENT_PENDING → WAIT_NEXT_DAY → COMPLETED
 */
const STATES = Object.freeze({
  WAIT_CONSUMPTION: 'WAIT_CONSUMPTION',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  WAIT_NEXT_DAY: 'WAIT_NEXT_DAY',
  COMPLETED: 'COMPLETED',
});

const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
});

/** Keys for the config key-value store */
const CONFIG_KEYS = Object.freeze({
  PRICE_PER_PACKET: 'price_per_packet',
  UPI_ID: 'upi_id',
  UPI_NAME: 'upi_name',
  WHATSAPP_NUMBER: 'whatsapp_number',
  SCHEDULE_TIME: 'schedule_time',
});

/** Fallback defaults used when config keys are not set in DB */
const DEFAULTS = Object.freeze({
  PRICE_PER_PACKET: 24,
  SCHEDULE_TIME: '0 19 * * *', // 7:00 PM every day
  MAX_PACKETS: 5,
  MAX_RETRIES: 3,
  RETRY_INTERVAL_MINUTES: 10,
  DEFAULT_PACKETS: 2,
});

/**
 * Inline button callback_data prefixes.
 * Format: <PREFIX><VALUE>_<DATE>
 * Example: c3_20240115  → consume 3 on Jan 15 2024
 *          o2_20240115  → order 2 for Jan 16 2024
 *          mp_20240115  → mark paid for Jan 15 2024
 *
 * Date is embedded to prevent stale buttons from a previous day
 * affecting the current flow. Max 64 bytes per Telegram limits.
 */
const CB = Object.freeze({
  CONSUME_PREFIX: 'c',   // c{n}_{date}
  ORDER_PREFIX: 'o',     // o{n}_{date}
  MARK_PAID: 'mp',       // mp_{date}
});

module.exports = { STATES, PAYMENT_STATUS, CONFIG_KEYS, DEFAULTS, CB };
