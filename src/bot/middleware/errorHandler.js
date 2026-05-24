'use strict';

/**
 * src/bot/middleware/errorHandler.js
 *
 * Global Telegraf error handler.
 * Catches all unhandled errors from handlers, logs them, and sends
 * a user-friendly message so the bot never goes "silent" on failure.
 */

const logger = require('../../utils/logger');

/**
 * Telegraf error handler (passed to bot.catch()).
 *
 * @param {Error} err
 * @param {import('telegraf').Context} ctx
 */
async function handleBotError(err, ctx) {
  const updateType = ctx?.updateType || 'unknown';
  const userId = ctx?.from?.id;

  logger.error('[bot] Unhandled error', {
    error: err.message,
    stack: err.stack,
    updateType,
    userId,
  });

  // Attempt to notify the user — this can itself fail (e.g., network error)
  try {
    await ctx.reply(
      '⚠️ Something went wrong. Please try again.\n\nIf the issue persists, check logs.'
    );
  } catch (replyErr) {
    logger.error('[bot] Could not send error reply to user', {
      error: replyErr.message,
    });
  }
}

/**
 * Middleware wrapper that wraps next() in a try-catch for per-handler safety.
 * Use this in addition to bot.catch() for belt-and-suspenders protection.
 */
function safeMiddleware(ctx, next) {
  return Promise.resolve(next()).catch((err) => handleBotError(err, ctx));
}

module.exports = { handleBotError, safeMiddleware };
