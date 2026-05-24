'use strict';

/**
 * src/services/paymentService.js
 *
 * Generates UPI deep links.
 *
 * Security notes:
 * - We ONLY generate a clickable link. The user initiates the payment manually.
 * - No UPI PIN bypass, no payment verification, no webhook receipt.
 * - Payment confirmation is manual ("Mark as Paid" button).
 */

/**
 * Generates a UPI deep link.
 *
 * Spec: https://www.npci.org.in/PDF/UPI_Linking_Specs_ver_1.6.pdf
 *
 * @param {{ upiId: string, upiName?: string, amount: number, note?: string }} opts
 * @returns {string} - upi:// deep link
 */
function generateUPILink({ upiId, upiName = '', amount, note = 'Milk Payment' }) {
  if (!upiId) throw new Error('UPI ID is required to generate payment link');
  if (typeof amount !== 'number' || amount < 0) throw new Error('Invalid amount');

  const params = new URLSearchParams({
    pa: upiId,                     // Payee address (VPA)
    pn: upiName || 'Milk Vendor',  // Payee name
    am: amount.toFixed(2),         // Amount (2 decimal places)
    cu: 'INR',                     // Currency
    tn: note,                      // Transaction note
  });

  return `upi://pay?${params.toString()}`;
}

/**
 * Formats amount as a human-readable rupee string.
 * @param {number} amount
 * @returns {string} e.g. "₹72.00" or "₹72" when no paise
 */
function formatAmount(amount) {
  if (amount === 0) return '₹0';
  const rounded = Math.round(amount * 100) / 100;
  // Drop trailing ".00" for whole numbers
  return `₹${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(2)}`;
}

module.exports = { generateUPILink, formatAmount };
