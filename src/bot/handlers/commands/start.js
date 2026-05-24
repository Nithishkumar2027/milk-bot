'use strict';

/**
 * src/bot/handlers/commands/start.js
 *
 * /start — Welcome message + quick status
 * /help  — Command reference
 */

const schedulerService = require('../../../services/schedulerService');
const logsRepo = require('../../../db/repositories/logsRepo');
const configService = require('../../../services/configService');
const { getTodayIST } = require('../../../utils/dateUtils');
const { formatAmount } = require('../../../services/paymentService');
const logger = require('../../../utils/logger');

/**
 * /start
 * Shows welcome message and today's status, then triggers flow if not started.
 */
async function startCommand(ctx) {
  const today = getTodayIST();
  const log = logsRepo.findByDate(today);
  const price = configService.getPrice();

  const configuredItems = [];
  if (configService.getUpiId()) configuredItems.push('✅ UPI');
  else configuredItems.push('❌ UPI (/setupi)');

  if (configService.getWhatsAppNumber()) configuredItems.push('✅ WhatsApp');
  else configuredItems.push('❌ WhatsApp (/setwhatsapp)');

  const statusLine = log
    ? `📅 Today: *${log.state.replace(/_/g, ' ')}*`
    : `📅 Today: _No flow started yet_`;

  const message = [
    `🥛 *Milk Subscription Bot*`,
    ``,
    statusLine,
    `💰 Price: *₹${price}/packet*`,
    ``,
    configuredItems.join('  '),
    ``,
    `Commands:`,
    `/summary — Monthly report`,
    `/setprice — Change price`,
    `/setupi — Set UPI ID`,
    `/setwhatsapp — Set WA number`,
    `/settime — Change daily time`,
    `/status — Today's status`,
    `/trigger — Start today's flow now`,
  ].join('\n');

  await ctx.reply(message, { parse_mode: 'Markdown' });
}

/**
 * /trigger — Manually starts today's flow.
 * Useful if the scheduler fired but the message was missed.
 */
async function triggerCommand(ctx) {
  logger.info('[cmd] /trigger invoked');
  await ctx.reply('▶️ Starting today\'s flow...');
  try {
    await schedulerService.triggerManually();
  } catch (err) {
    logger.error('[cmd] /trigger error:', { error: err.message });
    await ctx.reply('❌ Could not start flow: ' + err.message);
  }
}

/**
 * /status — Shows today's log state.
 */
async function statusCommand(ctx) {
  const today = getTodayIST();
  const log = logsRepo.findByDate(today);

  if (!log) {
    await ctx.reply(`📅 No data for today (${today}) yet.\nUse /trigger to start the flow.`);
    return;
  }

  const lines = [
    `📅 *Status: ${today}*`,
    ``,
    `State:    \`${log.state}\``,
    `Packets:  ${log.packets_consumed ?? '—'}`,
    `Amount:   ${log.amount != null ? formatAmount(log.amount) : '—'}`,
    `Payment:  ${log.payment_status === 'paid' ? '✅ Paid' : '⏳ Pending'}`,
    `Ordered:  ${log.packets_ordered_next_day ?? '—'} tomorrow`,
    `Retries:  ${log.retry_count}`,
  ];

  await ctx.reply(lines.join('\n'), { parse_mode: 'Markdown' });
}

module.exports = { startCommand, triggerCommand, statusCommand };
