"use strict";

/**
 * src/config/app.js
 *
 * Central configuration module.
 * Loads, validates, and exports all environment-derived settings.
 * Fails fast on startup if required vars are missing.
 */

require("dotenv").config();

const REQUIRED = ["BOT_TOKEN", "ALLOWED_USER_ID"];

function validateEnv() {
  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    // Use process.stderr directly — logger may not be initialized yet
    process.stderr.write(
      `[FATAL] Missing required environment variables: ${missing.join(", ")}\n` +
        "Copy .env.example to .env and fill in the values.\n",
    );
    process.exit(1);
  }

  const userId = parseInt(process.env.ALLOWED_USER_ID, 10);
  if (isNaN(userId) || userId <= 0) {
    process.stderr.write(
      "[FATAL] ALLOWED_USER_ID must be a positive integer.\n",
    );
    process.exit(1);
  }
}

validateEnv();

const config = Object.freeze({
  bot: {
    token: process.env.BOT_TOKEN,
    allowedUserId: parseInt(process.env.ALLOWED_USER_ID, 10),
    allowedGroupId: parseInt(process.env.ALLOWED_GROUP_ID, 10),
  },

  db: {
    path: process.env.DB_PATH || "./data/milk.db",
  },

  app: {
    nodeEnv: process.env.NODE_ENV || "development",
    logLevel: process.env.LOG_LEVEL || "info",
    timezone: process.env.TZ || "Asia/Kolkata",
    isDev: (process.env.NODE_ENV || "development") === "development",
  },

  webhook: {
    enabled: process.env.USE_WEBHOOK === "true",
    domain: process.env.WEBHOOK_DOMAIN || "",
    port: parseInt(process.env.PORT || "3000", 10),
    secretToken: process.env.WEBHOOK_SECRET || "",
  },
});

module.exports = config;
