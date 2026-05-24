'use strict';

/**
 * src/bot/handlers/actions/flowActions.js
 *
 * Handles all inline keyboard button presses (callback_query updates).
 *
 * Callback data format:
 *   c{n}_{yyyymmdd}   — User selected N packets consumed
 *   o{n}_{yyyymmdd}   — User selected N packets to order
 *   mp_{yyyymmdd}     — User marked payment as paid
 *
 * Security: We validate the embedded date in every callback against today's date
 * to prevent stale buttons from affecting a different day's record.
 *
 * UX: We always call ctx.answerCbQuery() to dismiss the Telegram "loading" spinner.
 */

const { CB, STATES } = require('../../../utils/constants');
const flowService = require('../../../services/flowService');
const logsRepo = require('../../../db/repositories/logsRepo');
const { getTodayIST, fromCompact } = require('../../../utils/dateUtils');
const { validatePacketCount } = require('../../../utils/validators');
const logger = require('../../../utils/logger');

// ── Callback parsing ──────────────────────────────────────────────────────────

/**
 * Parses the embedded date from callback data.
 * Returns null if the date is invalid or stale (not today).
 *
 * @param {string} compactDate - e.g. "20240115"
 * @returns {string|null} YYYY-MM-DD or null
 */
function parseAndValidateDate(compactDate) {
  const date = fromCompact(compactDate);
  if (!date) return null;

  const today = getTodayIST();
  if (date !== today) {
    logger.warn(`[action] Stale button: button date=${date}, today=${date}`);
    return null;
  }
  return date;
}

/**
 * Creates a sendFn bound to the current ctx (for inline flows).
 * Uses ctx.reply so the message appears in the chat thread.
 *
 * @param {import('telegraf').Context} ctx
 * @returns {Function}
 */
function makeSendFn(ctx) {
  return (text, extra = {}) => ctx.reply(text, extra);
}

// ── Guard: ensure flow is in expected state before handling ───────────────────

/**
 * Loads the log and checks if it's in the expected state.
 * Returns the log row, or null if invalid.
 *
 * @param {string} date
 * @param {string} expectedState
 * @param {import('telegraf').Context} ctx
 */
async function guardState(date, expectedState, ctx) {
  const log = logsRepo.findByDate(date);

  if (!log) {
    await ctx.answerCbQuery('⚠️ No active flow for today. Use /trigger.');
    return null;
  }

  if (log.state !== expectedState) {
    logger.warn(`[action] State mismatch: expected=${expectedState}, actual=${log.state}`);
    await ctx.answerCbQuery(`Already processed. Current state: ${log.state}`);
    return null;
  }

  return log;
}

// ── Action: consumption selected ─────────────────────────────────────────────

/**
 * Regex: matches c{0-5}_{yyyymmdd}
 * Example: c3_20240115
 */
const CONSUME_REGEX = new RegExp(`^${CB.CONSUME_PREFIX}(\\d+)_(\\d{8})$`);

async function onConsumeAction(ctx) {
  const data = ctx.callbackQuery.data;
  const match = data.match(CONSUME_REGEX);

  if (!match) {
    await ctx.answerCbQuery('Invalid button data.');
    return;
  }

  const [, countStr, compactDate] = match;
  const date = parseAndValidateDate(compactDate);

  if (!date) {
    await ctx.answerCbQuery("⚠️ This button is from a previous day. Use /trigger for today.");
    return;
  }

  const countResult = validatePacketCount(countStr);
  if (!countResult.valid) {
    await ctx.answerCbQuery(`Invalid count: ${countResult.error}`);
    return;
  }

  const log = await guardState(date, STATES.WAIT_CONSUMPTION, ctx);
  if (!log) return;

  // Dismiss the spinner
  await ctx.answerCbQuery(`Got it — ${countResult.value} packet(s)`);

  // Optionally edit the original message to show selection (cleaner UX)
  try {
    await ctx.editMessageText(
      `🥛 You received *${countResult.value}* packet(s) today.`,
      { parse_mode: 'Markdown' }
    );
  } catch (_) {
    // editMessageText can fail if message is too old — ignore
  }

  logger.info('[action] Consumption selected', { date, packets: countResult.value });
  await flowService.handleConsumption(date, countResult.value, makeSendFn(ctx));
}

// ── Action: mark as paid ──────────────────────────────────────────────────────

/**
 * Regex: matches mp_{yyyymmdd}
 */
const PAID_REGEX = new RegExp(`^${CB.MARK_PAID}_(\\d{8})$`);

async function onMarkPaidAction(ctx) {
  const data = ctx.callbackQuery.data;
  const match = data.match(PAID_REGEX);

  if (!match) {
    await ctx.answerCbQuery('Invalid button data.');
    return;
  }

  const [, compactDate] = match;
  const date = parseAndValidateDate(compactDate);

  if (!date) {
    await ctx.answerCbQuery("⚠️ Stale button. Check /status for current state.");
    return;
  }

  const log = await guardState(date, STATES.PAYMENT_PENDING, ctx);
  if (!log) return;

  await ctx.answerCbQuery('✅ Payment recorded!');

  try {
    await ctx.editMessageText('✅ *Payment marked as paid.*', { parse_mode: 'Markdown' });
  } catch (_) { /* ignore */ }

  logger.info('[action] Marked as paid', { date });
  await flowService.handleMarkPaid(date, makeSendFn(ctx));
}

// ── Action: next-day order selected ──────────────────────────────────────────

/**
 * Regex: matches o{0-5}_{yyyymmdd}
 */
const ORDER_REGEX = new RegExp(`^${CB.ORDER_PREFIX}(\\d+)_(\\d{8})$`);

async function onOrderAction(ctx) {
  const data = ctx.callbackQuery.data;
  const match = data.match(ORDER_REGEX);

  if (!match) {
    await ctx.answerCbQuery('Invalid button data.');
    return;
  }

  const [, countStr, compactDate] = match;
  const date = parseAndValidateDate(compactDate);

  if (!date) {
    await ctx.answerCbQuery("⚠️ Stale button.");
    return;
  }

  const countResult = validatePacketCount(countStr);
  if (!countResult.valid) {
    await ctx.answerCbQuery(`Invalid count: ${countResult.error}`);
    return;
  }

  const log = await guardState(date, STATES.WAIT_NEXT_DAY, ctx);
  if (!log) return;

  await ctx.answerCbQuery(`Ordering ${countResult.value} for tomorrow`);

  try {
    await ctx.editMessageText(
      `📦 *${countResult.value}* packet(s) ordered for tomorrow.`,
      { parse_mode: 'Markdown' }
    );
  } catch (_) { /* ignore */ }

  logger.info('[action] Next-day order selected', { date, packets: countResult.value });
  await flowService.handleNextDay(date, countResult.value, makeSendFn(ctx));
}

module.exports = { onConsumeAction, onMarkPaidAction, onOrderAction, CONSUME_REGEX, PAID_REGEX, ORDER_REGEX };
