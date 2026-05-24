'use strict';

/**
 * src/services/schedulerService.js
 *
 * Manages two cron jobs:
 *
 *   1. DAILY TRIGGER — fires at the configured time (default: 7 PM IST)
 *      Calls flowService.initDailyFlow() to start the day's workflow.
 *
 *   2. RETRY CHECKER — fires every 10 minutes
 *      Calls flowService.processRetries() to handle non-responsive flows.
 *
 * Both jobs are restartable (e.g., when the user changes /settime).
 * State is persisted in SQLite so Railway restarts don't reset the flow.
 */

const cron = require('node-cron');

const configService = require('./configService');
const flowService = require('./flowService');
const appConfig = require('../config/app');
const logger = require('../utils/logger');

// ── Internal state ────────────────────────────────────────────────────────────

let _dailyCronJob = null;
let _retryCronJob = null;
let _sendFn = null;  // Set by startScheduler, passed to flow functions

// ── sendFn factory ────────────────────────────────────────────────────────────

/**
 * Creates a sendFn that sends to the configured user's chat.
 * For a personal bot, the chat ID equals the user ID in private chats.
 *
 * @param {import('telegraf').Telegraf} bot
 * @returns {Function}
 */
function makeSendFn(bot) {
  const chatId = appConfig.bot.allowedGroupId;
  return async (text, extra = {}) => {
    try {
      return await bot.telegram.sendMessage(chatId, text, extra);
    } catch (err) {
      logger.error('[scheduler] Failed to send message via Telegram:', {
        error: err.message,
        text: text.slice(0, 100),
      });
      throw err;
    }
  };
}

// ── Daily cron ────────────────────────────────────────────────────────────────

/**
 * Starts (or restarts) the daily flow cron.
 * Reads schedule from DB config so changes via /settime take effect immediately.
 */
function startDailyCron() {
  if (_dailyCronJob) {
    _dailyCronJob.stop();
    _dailyCronJob = null;
    logger.info('[scheduler] Daily cron stopped for restart');
  }

  const cronExpr = configService.getScheduleTime();

  if (!cron.validate(cronExpr)) {
    logger.error(`[scheduler] Invalid cron expression: "${cronExpr}". Using default.`);
    return;
  }

  _dailyCronJob = cron.schedule(
    cronExpr,
    async () => {
      logger.info('[scheduler] Daily trigger fired');
      try {
        await flowService.initDailyFlow(_sendFn);
      } catch (err) {
        logger.error('[scheduler] Error in daily flow:', { error: err.message, stack: err.stack });
      }
    },
    {
      timezone: appConfig.app.timezone,
    }
  );

  logger.info(`[scheduler] Daily cron started: "${cronExpr}" (${appConfig.app.timezone})`);
}

// ── Retry checker cron ────────────────────────────────────────────────────────

function startRetryCron() {
  if (_retryCronJob) {
    _retryCronJob.stop();
    _retryCronJob = null;
  }

  _retryCronJob = cron.schedule(
    `*/${require('../utils/constants').DEFAULTS.RETRY_INTERVAL_MINUTES} * * * *`,
    async () => {
      logger.debug('[scheduler] Retry checker running');
      try {
        await flowService.processRetries(_sendFn);
      } catch (err) {
        logger.error('[scheduler] Error in retry checker:', { error: err.message });
      }
    },
    {
      timezone: appConfig.app.timezone,
    }
  );

  logger.info('[scheduler] Retry checker cron started (every 10 minutes)');
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Initializes both cron jobs.
 * Must be called after the bot is created (needs bot.telegram for sendFn).
 *
 * @param {import('telegraf').Telegraf} bot
 */
function startScheduler(bot) {
  _sendFn = makeSendFn(bot);
  startDailyCron();
  startRetryCron();
  logger.info('[scheduler] All schedulers started');
}

/**
 * Restarts the daily cron with the current DB schedule.
 * Call this after /settime updates the config.
 */
function restartDailyCron() {
  if (!_sendFn) {
    logger.warn('[scheduler] restartDailyCron called before startScheduler');
    return;
  }
  startDailyCron();
}

/**
 * Gracefully stops all cron jobs.
 */
function stopScheduler() {
  if (_dailyCronJob) { _dailyCronJob.stop(); _dailyCronJob = null; }
  if (_retryCronJob) { _retryCronJob.stop(); _retryCronJob = null; }
  logger.info('[scheduler] All schedulers stopped');
}

/**
 * Manually trigger the daily flow (used by /start or for testing).
 */
async function triggerManually() {
  if (!_sendFn) throw new Error('Scheduler not started');
  await flowService.initDailyFlow(_sendFn);
}

module.exports = { startScheduler, restartDailyCron, stopScheduler, triggerManually };
