"use strict";

/**
 * src/bot/handlers/commands/settings.js
 *
 * Config commands:
 *   /setprice      — Change price per packet
 *   /setupi        — Set UPI ID and display name
 *   /setwhatsapp   — Set vendor WhatsApp number
 *   /settime       — Change daily trigger time (HH:MM)
 *   /config        — View all current settings
 */

const configService = require("../../../services/configService");
const schedulerService = require("../../../services/schedulerService");
const { CONFIG_KEYS } = require("../../../utils/constants");
const {
  validatePrice,
  validateUpiId,
  validateUpiName,
  validateWhatsAppNumber,
  validateAndConvertTime,
} = require("../../../utils/validators");
const logger = require("../../../utils/logger");

// ── Helper ────────────────────────────────────────────────────────────────────

/**
 * Parses the argument(s) from a command message.
 * /setprice 24  → ['24']
 * /setupi vendor@upi Vendor Name  → ['vendor@upi', 'Vendor', 'Name']
 */
function parseArgs(ctx) {
  const text = ctx.message?.text?.trim() || "";
  const parts = text.split(/\s+/);
  return parts.slice(1); // Remove the command itself
}

// ── /setprice ─────────────────────────────────────────────────────────────────

/**
 * /setprice <amount>
 * Example: /setprice 24
 */
async function setPriceCommand(ctx) {
  const args = parseArgs(ctx);

  if (args.length === 0) {
    const current = configService.getPrice();
    await ctx.reply(
      `💰 Current price: *₹${current}/packet*\n\nTo change: \`/setprice 26\``,
      { parse_mode: "Markdown" },
    );
    return;
  }

  const result = validatePrice(args[0]);
  if (!result.valid) {
    await ctx.reply(`❌ ${result.error}`, { parse_mode: "Markdown" });
    return;
  }

  configService.set(CONFIG_KEYS.PRICE_PER_PACKET, result.value);
  logger.info("[cmd] /setprice", { newPrice: result.value });
  await ctx.reply(`✅ Price updated to *₹${result.value}/packet*`, {
    parse_mode: "Markdown",
  });
}

// ── /setupi ───────────────────────────────────────────────────────────────────

/**
 * /setupi <upi_id> [display name]
 * Examples:
 *   /setupi vendor@upi
 *   /setupi vendor@upi Ravi Kumar
 */
async function setUpiCommand(ctx) {
  const args = parseArgs(ctx);

  if (args.length === 0) {
    const currentId = configService.getUpiId() || "_not set_";
    const currentName = configService.getUpiName() || "_not set_";
    await ctx.reply(
      `🏦 *UPI Settings*\n\nID:   \`${currentId}\`\nName: ${currentName}\n\nTo set: \`/setupi vendor@upi Display Name\``,
      { parse_mode: "Markdown" },
    );
    return;
  }

  const upiResult = validateUpiId(args[0]);
  if (!upiResult.valid) {
    await ctx.reply(`❌ ${upiResult.error}`, { parse_mode: "Markdown" });
    return;
  }

  // Display name = rest of the args joined (optional)
  let displayName = args.slice(1).join(" ").trim();

  if (displayName) {
    const nameResult = validateUpiName(displayName);
    if (!nameResult.valid) {
      await ctx.reply(`❌ ${nameResult.error}`);
      return;
    }
    displayName = nameResult.value;
  }

  configService.set(CONFIG_KEYS.UPI_ID, upiResult.value);
  if (displayName) configService.set(CONFIG_KEYS.UPI_NAME, displayName);

  logger.info("[cmd] /setupi", { upiId: upiResult.value, name: displayName });
  await ctx.reply(
    `✅ UPI updated\n\nID: <code>${escapeHtml(upiResult.value)}</code>\nName: ${escapeHtml(displayName || "(unchanged)")}`,
    { parse_mode: "HTML" },
  );
}

function escapeHtml(text = "") {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ── /setwhatsapp ──────────────────────────────────────────────────────────────

/**
 * /setwhatsapp <number>
 * Examples:
 *   /setwhatsapp 9876543210
 *   /setwhatsapp 919876543210
 */
async function setWhatsAppCommand(ctx) {
  const args = parseArgs(ctx);

  if (args.length === 0) {
    const current = configService.getWhatsAppNumber() || "_not set_";
    await ctx.reply(
      `📱 *WhatsApp Number*\n\nCurrent: \`${current}\`\n\nTo set: \`/setwhatsapp 9876543210\``,
      { parse_mode: "Markdown" },
    );
    return;
  }

  const result = validateWhatsAppNumber(args[0]);
  if (!result.valid) {
    await ctx.reply(`❌ ${result.error}`, { parse_mode: "Markdown" });
    return;
  }

  configService.set(CONFIG_KEYS.WHATSAPP_NUMBER, result.value);
  logger.info("[cmd] /setwhatsapp", { number: result.value });
  await ctx.reply(`✅ WhatsApp number set to \`${result.value}\``, {
    parse_mode: "Markdown",
  });
}

// ── /settime ──────────────────────────────────────────────────────────────────

/**
 * /settime <HH:MM>
 * Example: /settime 19:00
 */
async function setTimeCommand(ctx) {
  const args = parseArgs(ctx);

  if (args.length === 0) {
    const current = configService.getScheduleTime();
    await ctx.reply(
      `⏰ *Daily Trigger*\n\nCurrent cron: \`${current}\`\n\nTo change: \`/settime 19:00\``,
      { parse_mode: "Markdown" },
    );
    return;
  }

  const result = validateAndConvertTime(args[0]);
  if (!result.valid) {
    await ctx.reply(`❌ ${result.error}`, { parse_mode: "Markdown" });
    return;
  }

  configService.set(CONFIG_KEYS.SCHEDULE_TIME, result.value);
  logger.info("[cmd] /settime", { cron: result.value });

  // Restart the scheduler with the new schedule
  schedulerService.restartDailyCron();

  await ctx.reply(
    `✅ Daily trigger updated to *${result.humanTime}*\n\nCron: \`${result.value}\``,
    { parse_mode: "Markdown" },
  );
}

// ── /config ───────────────────────────────────────────────────────────────────

/**
 * /config — Shows all current settings at a glance
 */
async function configCommand(ctx) {
  const price = configService.getPrice();
  const upiId = configService.getUpiId() || "❌ Not set";
  const upiName = configService.getUpiName() || "—";
  const waNumber = configService.getWhatsAppNumber() || "❌ Not set";
  const scheduleTime = configService.getScheduleTime();

  const lines = [
    `⚙️ <b>Bot Configuration</b>`,
    ``,
    `💰 Price/packet: <code>₹${escapeHtml(price)}</code>`,
    `🏦 UPI ID: <code>${escapeHtml(upiId)}</code>`,
    `🏦 UPI Name: ${escapeHtml(upiName)}`,
    `📱 WhatsApp: <code>${escapeHtml(waNumber)}</code>`,
    `⏰ Schedule: <code>${escapeHtml(scheduleTime)}</code> (IST)`,
    ``,
    `Use <code>/setprice</code>, <code>/setupi</code>, <code>/setwhatsapp</code>, <code>/settime</code> to update.`,
  ];

  await ctx.reply(lines.join("\n"), {
    parse_mode: "HTML",
  });
}

module.exports = {
  setPriceCommand,
  setUpiCommand,
  setWhatsAppCommand,
  setTimeCommand,
  configCommand,
};
