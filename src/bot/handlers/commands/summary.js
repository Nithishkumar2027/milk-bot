'use strict';

/**
 * src/bot/handlers/commands/summary.js
 *
 * /summary — Monthly aggregation report
 * /insights — Weekly averages and recent entries
 */

const summaryService = require('../../../services/summaryService');
const { getCurrentMonthPrefix } = require('../../../utils/dateUtils');
const logger = require('../../../utils/logger');

/**
 * /summary [YYYY-MM]
 *
 * Examples:
 *   /summary          → current month
 *   /summary 2024-01  → January 2024
 */
async function summaryCommand(ctx) {
  // Parse optional month argument: /summary 2024-01
  const args = ctx.message?.text?.trim().split(/\s+/);
  let monthPrefix = args?.[1] || null;

  if (monthPrefix) {
    // Validate YYYY-MM format
    if (!/^\d{4}-\d{2}$/.test(monthPrefix)) {
      await ctx.reply('❌ Invalid format. Use: `/summary 2024-01`', { parse_mode: 'Markdown' });
      return;
    }
    const [y, m] = monthPrefix.split('-').map(Number);
    if (m < 1 || m > 12 || y < 2020 || y > 2100) {
      await ctx.reply('❌ Invalid month/year.');
      return;
    }
  }

  logger.info('[cmd] /summary', { monthPrefix });

  const text = summaryService.buildMonthlySummary(monthPrefix);
  await ctx.reply(text, { parse_mode: 'Markdown' });
}

/**
 * /insights — Last 7 days at a glance
 */
async function insightsCommand(ctx) {
  logger.info('[cmd] /insights');
  const text = summaryService.buildWeeklyInsights();
  await ctx.reply(text, { parse_mode: 'Markdown' });
}

module.exports = { summaryCommand, insightsCommand };
