'use strict';

/**
 * src/utils/validators.js
 *
 * Pure validation functions.
 * Each returns { valid: boolean, error?: string, value?: any }
 * so callers can surface actionable errors to the user.
 */

const { DEFAULTS } = require('./constants');

/**
 * Validates a price-per-packet value.
 * @param {string|number} input
 */
function validatePrice(input) {
  const n = Number(input);
  if (isNaN(n) || !isFinite(n)) return { valid: false, error: 'Price must be a number. Example: `/setprice 24`' };
  if (n <= 0) return { valid: false, error: 'Price must be greater than ₹0.' };
  if (n > 10_000) return { valid: false, error: 'Price seems too high. Max ₹10,000.' };
  if (!Number.isInteger(n * 100)) return { valid: false, error: 'Max 2 decimal places. Example: `24` or `24.50`' };
  return { valid: true, value: n };
}

/**
 * Validates a UPI ID (VPA).
 * Format: localPart@handle — no spaces, no special chars except dot and hyphen.
 * @param {string} input
 */
function validateUpiId(input) {
  const trimmed = (input || '').trim();
  // Standard UPI VPA pattern
  const UPI_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/;
  if (!UPI_REGEX.test(trimmed)) {
    return { valid: false, error: 'Invalid UPI ID. Example: `vendor@upi` or `9876543210@paytm`' };
  }
  if (trimmed.length > 100) {
    return { valid: false, error: 'UPI ID too long.' };
  }
  return { valid: true, value: trimmed };
}

/**
 * Validates a UPI display name.
 * @param {string} input
 */
function validateUpiName(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) return { valid: false, error: 'Name cannot be empty.' };
  if (trimmed.length > 50) return { valid: false, error: 'Name too long (max 50 chars).' };
  // Prevent injection into UPI URL
  if (/[&=?#]/.test(trimmed)) return { valid: false, error: 'Name contains invalid characters.' };
  return { valid: true, value: trimmed };
}

/**
 * Validates a WhatsApp number.
 * Accepts: 10-digit local (IN), or full international with country code.
 * Normalizes to full international format (e.g. 919876543210).
 * @param {string} input
 */
function validateWhatsAppNumber(input) {
  const digits = (input || '').replace(/\D/g, '');

  if (digits.length === 10) {
    // Assume Indian number, prepend country code
    return { valid: true, value: `91${digits}` };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return { valid: true, value: digits };
  }
  if (digits.length >= 7 && digits.length <= 15) {
    // Accept international format as-is
    return { valid: true, value: digits };
  }
  return {
    valid: false,
    error:
      'Invalid number. Use 10-digit Indian number (9876543210) or full international format (919876543210).',
  };
}

/**
 * Validates and converts HH:MM time to a cron expression.
 * @param {string} input - e.g. "19:00" or "7:30"
 * @returns {{ valid: boolean, value?: string, error?: string }}
 */
function validateAndConvertTime(input) {
  const match = (input || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return { valid: false, error: 'Use HH:MM format. Example: `/settime 19:00`' };
  }
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);

  if (hours < 0 || hours > 23) return { valid: false, error: 'Hours must be 0–23.' };
  if (minutes < 0 || minutes > 59) return { valid: false, error: 'Minutes must be 0–59.' };

  // Cron: minute hour * * *
  const cronExpr = `${minutes} ${hours} * * *`;
  const humanTime = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} IST`;

  return { valid: true, value: cronExpr, humanTime };
}

/**
 * Validates a packet count (inline button value).
 * @param {number|string} n
 */
function validatePacketCount(n) {
  const num = parseInt(n, 10);
  if (isNaN(num) || num < 0 || num > DEFAULTS.MAX_PACKETS) {
    return { valid: false, error: `Packets must be 0–${DEFAULTS.MAX_PACKETS}.` };
  }
  return { valid: true, value: num };
}

module.exports = {
  validatePrice,
  validateUpiId,
  validateUpiName,
  validateWhatsAppNumber,
  validateAndConvertTime,
  validatePacketCount,
};
