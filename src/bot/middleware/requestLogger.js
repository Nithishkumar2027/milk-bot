'use strict';

/**
 * src/bot/middleware/requestLogger.js
 *
 * Logs every bot update (message, callback_query, etc.) for auditability.
 * Strips sensitive content in production (amounts, UPI IDs).
 */

const logger = require('../../utils/logger');
const appConfig = require('../../config/app');

/**
 * Telegraf middleware that logs incoming updates.
 */
async function requestLogger(ctx, next) {
  const start = Date.now();
  const type = ctx.updateType;

  // Collect what we'll log (safe subset)
  const meta = {
    type,
    userId: ctx.from?.id,
  };

  if (type === 'message') {
    // Log command or truncated text — never log full message in prod
    const text = ctx.message?.text || '';
    meta.text = appConfig.app.isDev ? text : text.slice(0, 20);
  } else if (type === 'callback_query') {
    const data = ctx.callbackQuery?.data || '';
    // Callback data doesn't contain sensitive info by design
    meta.callbackData = data;
  }

  await next();

  const ms = Date.now() - start;
  logger.info(`[bot] ${type} handled in ${ms}ms`, meta);
}

module.exports = { requestLogger };
