'use strict';

/**
 * src/bot/index.js
 *
 * Bot factory.
 * Creates and configures the Telegraf instance with:
 *   - Middleware stack (auth → logger → error wrapper)
 *   - Command handlers
 *   - Inline action handlers
 *
 * This module does NOT start the bot (polling/webhook) — that's done in src/index.js.
 * Separation allows unit testing handlers without starting I/O.
 */

const { Telegraf } = require('telegraf');

const appConfig = require('../config/app');
const logger = require('../utils/logger');

// Middleware
const { authMiddleware } = require('./middleware/auth');
const { requestLogger } = require('./middleware/requestLogger');
const { handleBotError, safeMiddleware } = require('./middleware/errorHandler');

// Command handlers
const { startCommand, triggerCommand, statusCommand } = require('./handlers/commands/start');
const { summaryCommand, insightsCommand } = require('./handlers/commands/summary');
const {
  setPriceCommand,
  setUpiCommand,
  setWhatsAppCommand,
  setTimeCommand,
  configCommand,
} = require('./handlers/commands/settings');

// Action handlers
const {
  onConsumeAction,
  onMarkPaidAction,
  onOrderAction,
  CONSUME_REGEX,
  PAID_REGEX,
  ORDER_REGEX,
} = require('./handlers/actions/flowActions');

/**
 * Creates and configures the Telegraf bot.
 * @returns {import('telegraf').Telegraf}
 */
function createBot() {
  const bot = new Telegraf(appConfig.bot.token, {
    handlerTimeout: 90_000, // 90s — generous for slow networks
  });

  // ── Global error handler ────────────────────────────────────────────────────
  bot.catch(handleBotError);

  // ── Middleware stack (order matters!) ───────────────────────────────────────
  // 1. Auth — reject all non-owner updates immediately
  bot.use(authMiddleware);

  // 2. Request logger — after auth so we only log legitimate requests
  bot.use(requestLogger);

  // 3. Safe wrapper — belt-and-suspenders error catcher per handler
  bot.use(safeMiddleware);

  // ── Commands ────────────────────────────────────────────────────────────────
  bot.command('start',        startCommand);
  bot.command('help',         startCommand);   // /help shows same as /start
  bot.command('trigger',      triggerCommand);
  bot.command('status',       statusCommand);

  bot.command('summary',      summaryCommand);
  bot.command('insights',     insightsCommand);

  bot.command('setprice',     setPriceCommand);
  bot.command('setupi',       setUpiCommand);
  bot.command('setwhatsapp',  setWhatsAppCommand);
  bot.command('settime',      setTimeCommand);
  bot.command('config',       configCommand);

  // ── Inline keyboard actions ─────────────────────────────────────────────────
  bot.action(CONSUME_REGEX, onConsumeAction);
  bot.action(PAID_REGEX,    onMarkPaidAction);
  bot.action(ORDER_REGEX,   onOrderAction);

  // ── Fallback for unrecognized text messages ─────────────────────────────────
  bot.on('text', async (ctx) => {
    await ctx.reply(
      'Use /start to see available commands.\nUse /trigger to start today\'s milk flow.'
    );
  });

  logger.info('[bot] Bot configured with all handlers');
  return bot;
}

module.exports = { createBot };
