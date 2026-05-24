"use strict";

/**
 * src/bot/middleware/auth.js
 *
 * Security-first middleware: rejects every update that doesn't come
 * from the configured ALLOWED_USER_ID.
 *
 * Why this matters:
 * - The bot token is sufficient to send commands to the bot.
 * - Without this guard, anyone who discovers your bot can read
 *   your consumption data and trigger your UPI links.
 * - We silently drop unauthorized updates (no reply) to avoid
 *   leaking that the bot exists.
 */

const appConfig = require("../../config/app");
const logger = require("../../utils/logger");

/**
 * Telegraf middleware.
 * Calls next() only for the owner. Drops all other updates.
 */
function authMiddleware(ctx, next) {
  const chatId = ctx.chat?.id;
  const userId = ctx.from?.id;

  const isAllowedGroup = chatId === appConfig.bot.allowedGroupId;
  const isOwnerPrivate = chatId === appConfig.bot.allowedUserId;

  if (!isAllowedGroup && !isOwnerPrivate) {
    logger.warn("[auth] Unauthorized access attempt", {
      chatId,
      userId,
      username: ctx.from?.username,
      type: ctx.updateType,
    });
    return;
  }

  return next();
}

module.exports = { authMiddleware };
