"use strict";

/**
 * src/services/flowService.js
 *
 * The heart of the bot — implements the daily milk workflow as a finite state machine.
 *
 * State transitions:
 *   [scheduler trigger]
 *        │
 *        ▼
 *   WAIT_CONSUMPTION ──(user picks N packets)──▶ PAYMENT_PENDING
 *                                                      │
 *                            ┌── amount = 0 ───────────┤
 *                            ▼                         ▼
 *                      WAIT_NEXT_DAY  ◀──── (Mark as Paid)
 *                            │
 *                            ▼
 *                        COMPLETED
 *
 * Design principles:
 * - flowService is bot-agnostic. It receives a `sendFn` callback and calls it.
 * - All DB operations are synchronous (better-sqlite3).
 * - The module is idempotent: calling initDailyFlow twice for the same date is safe.
 */

const { Markup } = require("telegraf");

const { STATES, PAYMENT_STATUS, DEFAULTS, CB } = require("../utils/constants");
const logsRepo = require("../db/repositories/logsRepo");
const configService = require("./configService");
const paymentService = require("./paymentService");
const whatsappService = require("./whatsappService");
const { getTodayIST, toCompact, minutesSince } = require("../utils/dateUtils");
const logger = require("../utils/logger");

// ── Keyboard builders ─────────────────────────────────────────────────────────

/**
 * Builds a 2-row inline keyboard with numeric buttons 0..max.
 * Callback data: `{prefix}{n}_{compactDate}`
 *
 * @param {string} prefix - CB.CONSUME_PREFIX or CB.ORDER_PREFIX
 * @param {string} compactDate - e.g. "20240115"
 * @param {number} max - inclusive
 */
function buildNumberKeyboard(prefix, compactDate, max = DEFAULTS.MAX_PACKETS) {
  const buttons = [];
  for (let i = 0; i <= max; i++) {
    buttons.push(
      Markup.button.callback(String(i), `${prefix}${i}_${compactDate}`),
    );
  }

  // Split into rows of 3
  const rows = [];
  for (let i = 0; i < buttons.length; i += 3) {
    rows.push(buttons.slice(i, i + 3));
  }
  return Markup.inlineKeyboard(rows);
}

/**
 * Builds the "Mark as Paid" keyboard.
 * @param {string} compactDate
 */
function buildPaidKeyboard(compactDate) {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(
        "✅ Mark as Paid",
        `${CB.MARK_PAID}_${compactDate}`,
      ),
    ],
  ]);
}

// ── Touch timestamp ───────────────────────────────────────────────────────────

function touchPromptedAt(date) {
  logsRepo.update(date, {
    last_prompted_at: new Date().toISOString().replace("T", " ").slice(0, 19),
  });
}

// ── Flow steps ────────────────────────────────────────────────────────────────

/**
 * Step 1 — Ask how many packets were received today.
 */
async function askConsumption(date, sendFn) {
  logger.info(`[flow] Asking consumption for ${date}`);
  const compact = toCompact(date);

  touchPromptedAt(date);

  const keyboard = buildNumberKeyboard(CB.CONSUME_PREFIX, compact);
  await sendFn(
    `🥛 *Daily Milk Check*\n\nHow many milk packets did you receive today?\n_Default: ${DEFAULTS.DEFAULT_PACKETS} packets — no response assumes ${DEFAULTS.DEFAULT_PACKETS}_`,
    { parse_mode: "Markdown", ...keyboard },
  );
}

/**
 * Step 2 — Handle the consumption input, calculate amount, show UPI link.
 * Called from the inline button action handler.
 *
 * @param {string} date - YYYY-MM-DD
 * @param {number} packets - chosen packet count
 * @param {Function} sendFn
 */
async function handleConsumption(date, packets, sendFn) {
  logger.info(`[flow] Consumption: ${packets} packets on ${date}`);

  const price = configService.getPrice();
  const amount = packets * price;

  logsRepo.update(date, {
    packets_consumed: packets,
    amount,
    state: STATES.PAYMENT_PENDING,
    retry_count: 0,
  });

  await showPaymentPrompt(date, packets, amount, sendFn);
}

/**
 * Step 2b — Show UPI link and "Mark as Paid" button.
 * Also called on retry when stuck in PAYMENT_PENDING.
 */
async function showPaymentPrompt(date, packets, amount, sendFn) {
  logger.info(`[flow] Showing payment prompt for ${date}: ₹${amount}`);

  touchPromptedAt(date);
  const compact = toCompact(date);

  // If 0 packets, skip payment step entirely
  if (packets === 0 || amount === 0) {
    logger.info(`[flow] 0 packets — skipping payment step for ${date}`);
    logsRepo.update(date, {
      payment_status: PAYMENT_STATUS.PAID,
      state: STATES.WAIT_NEXT_DAY,
    });
    await askNextDay(date, sendFn);
    return;
  }

  const upiId = configService.getUpiId();
  const upiName = configService.getUpiName();
  const amountStr = paymentService.formatAmount(amount);

  let message;
  const keyboard = buildPaidKeyboard(compact);

  if (upiId) {
    const upiLink = paymentService.generateUPILink({ upiId, upiName, amount });
    message =
      `💰 *Payment Due*\n\n` +
      `${packets} packet${packets !== 1 ? "s" : ""} × ₹${configService.getPrice()} = *${amountStr}*\n\n` +
      `[👆 Tap to pay via UPI](${upiLink})\n\n` +
      `_After paying, tap the button below._`;
  } else {
    message =
      `💰 *Payment Due*\n\n` +
      `${packets} packet${packets !== 1 ? "s" : ""} → *${amountStr}*\n\n` +
      `⚠️ UPI not configured\\. Use /setupi to set it\\.\n\n` +
      `_Mark as paid when done:_`;
  }

  await sendFn(message, { parse_mode: "Markdown", ...keyboard });
}

/**
 * Step 3 — Ask how many packets to order for tomorrow.
 */
async function askNextDay(date, sendFn) {
  logger.info(`[flow] Asking next-day order for ${date}`);
  const compact = toCompact(date);

  touchPromptedAt(date);

  const keyboard = buildNumberKeyboard(CB.ORDER_PREFIX, compact);
  await sendFn(
    `📦 *Tomorrow's Order*\n\nHow many packets do you need tomorrow?`,
    { parse_mode: "Markdown", ...keyboard },
  );
}

/**
 * Step 3b — Handle the "Mark as Paid" button.
 */
async function handleMarkPaid(date, sendFn) {
  logger.info(`[flow] Payment marked as paid for ${date}`);

  logsRepo.update(date, {
    payment_status: PAYMENT_STATUS.PAID,
    state: STATES.WAIT_NEXT_DAY,
    retry_count: 0,
  });

  await askNextDay(date, sendFn);
}

/**
 * Step 4 — Handle tomorrow's order choice, generate WhatsApp link, complete flow.
 */
async function handleNextDay(date, packets, sendFn) {
  logger.info(`[flow] Next-day order: ${packets} packets for after ${date}`);

  const log = logsRepo.findByDate(date);
  if (!log) {
    logger.error(`[flow] handleNextDay: no log found for ${date}`);
    return;
  }

  logsRepo.update(date, {
    packets_ordered_next_day: packets,
    state: STATES.COMPLETED,
    retry_count: 0,
  });

  await sendCompletionSummary(
    date,
    log.packets_consumed,
    log.amount,
    packets,
    sendFn,
  );
}

/**
 * Step 4b — Completion message with WhatsApp link.
 */
async function sendCompletionSummary(
  date,
  packetsConsumed,
  amount,
  packetsOrdered,
  sendFn,
) {
  const whatsappNumber = configService.getWhatsAppNumber();
  const amountStr = paymentService.formatAmount(amount || 0);

  let summaryLines = [
    `✅ *Done for ${date}*`,
    ``,
    `🥛 Received: ${packetsConsumed ?? 0} packet${packetsConsumed !== 1 ? "s" : ""}`,
    `💰 Amount:   ${amountStr}`,
    `📦 Ordered:  ${packetsOrdered} tomorrow`,
  ];

  const extra = { parse_mode: "Markdown" };

  if (whatsappNumber) {
    const waLink = whatsappService.generateWhatsAppLink({
      number: whatsappNumber,
      packetsOrdered,
      amountPaid: amount || 0,
      packetsConsumed: packetsConsumed || 0,
    });

    summaryLines.push(``, `[📲 Send WhatsApp to vendor](${waLink})`);
  } else {
    summaryLines.push(
      ``,
      `_Set vendor number with /setwhatsapp to get WA link_`,
    );
  }

  await sendFn(summaryLines.join("\n"), extra);
}

// ── Main entry point (called by scheduler) ────────────────────────────────────

/**
 * Initializes the daily flow for today.
 * Idempotent — safe to call multiple times.
 *
 * @param {Function} sendFn - async (text, extra?) => void
 */
async function initDailyFlow(sendFn) {
  const today = getTodayIST();
  logger.info(`[flow] initDailyFlow for ${today}`);

  const existing = logsRepo.findByDate(today);

  if (existing) {
    if (existing.state === STATES.COMPLETED) {
      logger.info(`[flow] Flow for ${today} already completed`);
      return;
    }
    // Resume wherever we left off
    logger.info(
      `[flow] Resuming flow for ${today} from state: ${existing.state}`,
    );
    await resumeFlow(existing, sendFn);
    return;
  }

  // Brand new flow for today
  logsRepo.create({
    date: today,
    state: STATES.WAIT_CONSUMPTION,
    payment_status: PAYMENT_STATUS.PENDING,
    retry_count: 0,
  });

  await askConsumption(today, sendFn);
}

/**
 * Resume an in-progress flow from whatever state it's in.
 * Called by initDailyFlow and the retry scheduler.
 *
 * @param {object} log - daily_logs row
 * @param {Function} sendFn
 */
async function resumeFlow(log, sendFn) {
  switch (log.state) {
    case STATES.WAIT_CONSUMPTION:
      await askConsumption(log.date, sendFn);
      break;

    case STATES.PAYMENT_PENDING: {
      // We need to re-show the payment prompt
      const packets = log.packets_consumed ?? 0;
      const amount = log.amount ?? 0;
      await showPaymentPrompt(log.date, packets, amount, sendFn);
      break;
    }

    case STATES.WAIT_NEXT_DAY:
      await askNextDay(log.date, sendFn);
      break;

    case STATES.COMPLETED:
      // Nothing to do
      break;

    default:
      logger.warn(`[flow] Unknown state: ${log.state} for ${log.date}`);
  }
}

// ── Retry / Auto-complete (called by scheduler every 10 minutes) ──────────────

/**
 * Checks all incomplete flows and retries or auto-completes them.
 *
 * @param {Function} sendFn
 */
async function processRetries(sendFn) {
  const incomplete = logsRepo.findIncomplete();

  for (const log of incomplete) {
    const minutesIdle = minutesSince(log.last_prompted_at);

    // Not yet time to retry
    if (minutesIdle < DEFAULTS.RETRY_INTERVAL_MINUTES) {
      logger.debug(
        `[retry] ${log.date}: idle ${minutesIdle.toFixed(1)} min — too early`,
      );
      continue;
    }

    if (log.retry_count >= DEFAULTS.MAX_RETRIES) {
      logger.warn(`[retry] ${log.date}: max retries reached, auto-completing`);
      await autoComplete(log, sendFn);
    } else {
      logger.info(`[retry] ${log.date}: retry #${log.retry_count + 1}`);
      logsRepo.update(log.date, { retry_count: log.retry_count + 1 });
      await sendFn(
        `⏰ _Reminder ${log.retry_count + 1}/${DEFAULTS.MAX_RETRIES}:_`,
        { parse_mode: "Markdown" },
      );
      await resumeFlow({ ...log, retry_count: log.retry_count + 1 }, sendFn);
    }
  }
}

/**
 * Auto-completes a flow with safe defaults when all retries are exhausted.
 *
 * Defaults:
 *   packets_consumed         = 0 (if not already set)
 *   packets_ordered_next_day = 0 (if not already set)
 *   payment_status           = pending (unchanged — don't auto-mark as paid)
 *
 * @param {object} log
 * @param {Function} sendFn
 */
async function autoComplete(log, sendFn) {
  const date = log.date;

  logsRepo.update(date, {
    packets_consumed: log.packets_consumed ?? DEFAULTS.DEFAULT_PACKETS,
    amount: log.amount ?? DEFAULTS.DEFAULT_PACKETS * configService.getPrice(),
    packets_ordered_next_day:
      log.packets_ordered_next_day ?? DEFAULTS.DEFAULT_PACKETS,
    state: STATES.COMPLETED,
  });

  await sendFn(
    `⚠️ *Auto-completed* for ${date}\n\nNo response received. Defaulted to 0 packets.\nUse /editlog to correct if needed.`,
    { parse_mode: "Markdown" },
  );
}

module.exports = {
  initDailyFlow,
  handleConsumption,
  handleMarkPaid,
  handleNextDay,
  resumeFlow,
  processRetries,
};
