"use strict";

/**
 * src/services/whatsappService.js
 *
 * Generates WhatsApp click-to-chat links.
 *
 * Security note: We ONLY generate a wa.me link that the user taps manually.
 * We do NOT send WhatsApp messages programmatically — that would require
 * WhatsApp Business API and is out of scope.
 */

const { formatAmount } = require("./paymentService");

/**
 * Generates a WhatsApp click-to-chat URL.
 *
 * @param {{ number: string, packetsOrdered: number, amountPaid: number, packetsConsumed: number }} opts
 * @returns {string} - https://wa.me/... URL
 */
function generateWhatsAppLink({
  number,
  packetsOrdered,
  amountPaid,
  packetsConsumed,
}) {
  if (!number) throw new Error("WhatsApp number is required");

  const message = composeMessage({
    packetsOrdered,
    amountPaid,
    packetsConsumed,
  });
  const encoded = encodeURIComponent(message);

  return `https://wa.me/${number}?text=${encoded}`;
}

/**
 * Composes the WhatsApp message text.
 *
 * @param {{ packetsOrdered: number, amountPaid: number, packetsConsumed: number }} opts
 * @returns {string}
 */
function composeMessage({ packetsOrdered, amountPaid, packetsConsumed }) {
  const paymentLine =
    amountPaid > 0
      ? `Payment done ${formatAmount(amountPaid)} for today.`
      : `No payment due today.`;

  if (packetsOrdered === 0) {
    return `Hi, no milk required tomorrow. ${paymentLine}`;
  }

  if (packetsOrdered === 2) {
    // Default quantity — no need to mention order to vendor
    return `Hi. ${paymentLine}`;
  }

  // Any other quantity (1, 3, 4, 5) — inform vendor
  return (
    `Hi, please deliver ${packetsOrdered} milk packet${packetsOrdered !== 1 ? "s" : ""} tomorrow morning. ` +
    paymentLine
  );
}

module.exports = { generateWhatsAppLink, composeMessage };
