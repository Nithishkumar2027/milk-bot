'use strict';

/**
 * src/index.js
 *
 * Application entry point.
 *
 * Boot sequence:
 *   1. Run DB migrations (idempotent — safe on every restart)
 *   2. Create bot instance
 *   3. Start cron schedulers
 *   4. Start bot (long-polling OR webhook based on USE_WEBHOOK env var)
 *   5. Register graceful shutdown handlers (SIGTERM, SIGINT)
 *
 * Why long-polling by default?
 *   Railway's free tier does not guarantee a stable HTTPS domain on the free plan.
 *   Long-polling works with any network setup and needs zero infrastructure.
 *   Switch to webhook when you have a stable domain (improves reliability).
 */

const { runMigrations } = require('./db/migrate');
const { closeDB } = require('./db/index');
const { createBot } = require('./bot/index');
const schedulerService = require('./services/schedulerService');
const appConfig = require('./config/app');
const logger = require('./utils/logger');

// ── Boot ──────────────────────────────────────────────────────────────────────

async function main() {
  logger.info('=== Milk Subscription Bot starting ===');
  logger.info(`Environment: ${appConfig.app.nodeEnv}`);
  logger.info(`Timezone: ${appConfig.app.timezone}`);

  // Step 1: Database
  try {
    runMigrations();
  } catch (err) {
    logger.error('[boot] Database migration failed:', { error: err.message, stack: err.stack });
    process.exit(1);
  }

  // Step 2: Bot
  const bot = createBot();

  // Step 3: Schedulers
  schedulerService.startScheduler(bot);

  // Step 4: Shutdown handlers (before launching so they're registered early)
  setupShutdownHandlers(bot);

  // Step 5: Start bot transport
  if (appConfig.webhook.enabled) {
    await startWebhook(bot);
  } else {
    await startPolling(bot);
  }

  logger.info('=== Bot is running ===');
}

// ── Transport: Long-polling ───────────────────────────────────────────────────

async function startPolling(bot) {
  // Drop any existing webhook so polling doesn't conflict
  await bot.telegram.deleteWebhook();

  bot.launch({
    dropPendingUpdates: true, // Ignore updates that arrived while bot was offline
  });

  logger.info('[boot] Started in long-polling mode');
}

// ── Transport: Webhook ────────────────────────────────────────────────────────

async function startWebhook(bot) {
  const { domain, port, secretToken } = appConfig.webhook;

  if (!domain) {
    logger.error('[boot] USE_WEBHOOK=true but WEBHOOK_DOMAIN is not set. Falling back to polling.');
    return startPolling(bot);
  }

  const webhookUrl = `${domain}/webhook`;

  await bot.telegram.setWebhook(webhookUrl, {
    secret_token: secretToken || undefined,
    drop_pending_updates: true,
    max_connections: 1, // Personal bot — no need for more
  });

  // Telegraf's built-in webhook server
  bot.launch({
    webhook: {
      domain,
      port,
      path: '/webhook',
      secretToken: secretToken || undefined,
    },
  });

  logger.info(`[boot] Webhook set to ${webhookUrl}, listening on port ${port}`);
}

// ── Graceful shutdown ─────────────────────────────────────────────────────────

/**
 * Gracefully shuts down the bot and DB on process signals.
 * This prevents in-progress DB writes from being corrupted.
 */
function setupShutdownHandlers(bot) {
  let shutdownInProgress = false;

  async function shutdown(signal) {
    if (shutdownInProgress) return;
    shutdownInProgress = true;

    logger.info(`[shutdown] Received ${signal} — shutting down gracefully`);

    try {
      schedulerService.stopScheduler();
      await bot.stop(signal);
      closeDB();
      logger.info('[shutdown] Clean exit');
      process.exit(0);
    } catch (err) {
      logger.error('[shutdown] Error during shutdown:', { error: err.message });
      process.exit(1);
    }
  }

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT',  () => shutdown('SIGINT'));

  // Catch unhandled promise rejections — log and continue (don't crash)
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('[process] Unhandled promise rejection', {
      reason: reason?.message || reason,
      stack: reason?.stack,
    });
  });

  // Catch uncaught exceptions — log and exit cleanly
  process.on('uncaughtException', async (err) => {
    logger.error('[process] Uncaught exception — forcing shutdown', {
      error: err.message,
      stack: err.stack,
    });
    await shutdown('uncaughtException');
  });
}

// ── Run ───────────────────────────────────────────────────────────────────────

main()
  .catch((err) => {
    logger.error('[boot] Fatal startup error:', { error: err.message, stack: err.stack });
    process.exit(1);
  });

// Export for testing
module.exports = { main };
