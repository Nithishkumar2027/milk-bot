'use strict';

/**
 * src/utils/logger.js
 *
 * Structured logger using Winston.
 * - Console: colored, human-readable in dev
 * - File: JSON in production for easy log aggregation
 * - Separate error.log for quick triage
 */

const { createLogger, format, transports } = require('winston');
const path = require('path');
const fs = require('fs');

const appConfig = require('../config/app');

// Ensure logs directory exists
const LOG_DIR = path.resolve(process.cwd(), 'logs');
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const { combine, timestamp, errors, json, colorize, printf, splat } = format;

// Human-readable format for development console
const devConsoleFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'HH:mm:ss' }),
  splat(),
  printf(({ timestamp: ts, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${ts} [${level}] ${message}${metaStr}`;
  })
);

// Machine-readable JSON for production / file output
const fileFormat = combine(
  timestamp(),
  errors({ stack: true }),
  splat(),
  json()
);

const logger = createLogger({
  level: appConfig.app.logLevel,
  defaultMeta: { service: 'milk-bot' },
  transports: [
    // Always write errors to a dedicated file for easy triage
    new transports.File({
      filename: path.join(LOG_DIR, 'error.log'),
      level: 'error',
      format: fileFormat,
      maxsize: 5_242_880, // 5 MB
      maxFiles: 3,
    }),
    // Combined log (all levels)
    new transports.File({
      filename: path.join(LOG_DIR, 'combined.log'),
      format: fileFormat,
      maxsize: 10_485_760, // 10 MB
      maxFiles: 5,
    }),
  ],
});

// Add console transport
logger.add(
  new transports.Console({
    format: appConfig.app.isDev ? devConsoleFormat : fileFormat,
  })
);

module.exports = logger;
