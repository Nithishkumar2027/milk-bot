'use strict';

/**
 * src/services/summaryService.js
 *
 * Aggregates daily_logs data into human-readable summaries.
 */

const logsRepo = require('../db/repositories/logsRepo');
const { formatAmount } = require('./paymentService');
const { getCurrentMonthPrefix, toHuman } = require('../utils/dateUtils');

/**
 * Generates the monthly summary text for /summary command.
 * @param {string} [monthPrefix] - e.g. "2024-01". Defaults to current month.
 * @returns {string} Formatted Telegram message (Markdown)
 */
function buildMonthlySummary(monthPrefix) {
  const prefix = monthPrefix || getCurrentMonthPrefix();
  const [year, month] = prefix.split('-');
  const monthName = new Date(Number(year), Number(month) - 1).toLocaleString('en-IN', {
    month: 'long',
  });

  const stats = logsRepo.getMonthlySummary(prefix);

  if (!stats || stats.total_days === 0) {
    return `📊 *${monthName} ${year}*\n\nNo completed entries yet.`;
  }

  const lines = [
    `📊 *${monthName} ${year} Summary*`,
    ``,
    `🗓 Days tracked:      *${stats.total_days}*`,
    `🥛 Packets received: *${stats.total_packets || 0}*`,
    `💰 Total due:        *${formatAmount(stats.total_amount || 0)}*`,
    ``,
    `✅ Paid:    ${stats.paid_count || 0} days (${formatAmount(stats.paid_amount || 0)})`,
    `⏳ Pending: ${stats.pending_count || 0} days (${formatAmount(stats.pending_amount || 0)})`,
  ];

  // Daily average
  if (stats.total_days > 0 && stats.total_packets != null) {
    const avg = (stats.total_packets / stats.total_days).toFixed(1);
    lines.push(``, `📈 Avg packets/day: *${avg}*`);
  }

  return lines.join('\n');
}

/**
 * Generates a weekly insights block.
 * @returns {string} Formatted Telegram message (Markdown)
 */
function buildWeeklyInsights() {
  const recent = logsRepo.getRecentCompleted(7);

  if (recent.length === 0) {
    return '📈 *Weekly Insights*\n\nNot enough data yet.';
  }

  const totalPackets = recent.reduce((s, r) => s + (r.packets_consumed || 0), 0);
  const totalAmount = recent.reduce((s, r) => s + (r.amount || 0), 0);
  const avgPackets = (totalPackets / recent.length).toFixed(1);

  const lines = [
    `📈 *Last ${recent.length} Days*`,
    ``,
    `🥛 Total packets: *${totalPackets}*`,
    `💰 Total spent:   *${formatAmount(totalAmount)}*`,
    `📊 Daily average: *${avgPackets} packets*`,
    ``,
    `*Recent entries:*`,
  ];

  for (const entry of recent) {
    const status = entry.payment_status === 'paid' ? '✅' : '⏳';
    lines.push(
      `${status} ${toHuman(entry.date)} — ${entry.packets_consumed ?? 0} pkt | ${formatAmount(entry.amount || 0)}`
    );
  }

  return lines.join('\n');
}

/**
 * Returns a detailed breakdown for a month.
 * @param {string} [monthPrefix]
 * @returns {string}
 */
function buildMonthlyDetail(monthPrefix) {
  const prefix = monthPrefix || getCurrentMonthPrefix();
  const entries = logsRepo.getMonthlyDetail(prefix);

  if (entries.length === 0) return 'No entries for this month.';

  const rows = entries.map((e) => {
    const s = e.payment_status === 'paid' ? '✅' : '⏳';
    return `${s} ${toHuman(e.date)}: ${e.packets_consumed ?? 0} pkt — ${formatAmount(e.amount || 0)}`;
  });

  return rows.join('\n');
}

module.exports = { buildMonthlySummary, buildWeeklyInsights, buildMonthlyDetail };
