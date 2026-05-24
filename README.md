# 🥛 Milk Subscription Bot

A personal automation Telegram bot that manages your daily milk subscription — tracks consumption, generates UPI payment links, pre-orders for tomorrow, and sends WhatsApp messages to your vendor.

Built for families. One group chat, everyone sees everything, anyone can act.
---
## How it works
 
Every day at your configured time (default 7 PM IST), the bot posts to your family Telegram group and walks through 4 steps:
 
```
Step 1 — Consumption
  "How many packets did you receive today?" [0][1][2][3][4][5]
  Default is 2 — no response assumes 2 packets.
 
Step 2 — Payment
  Shows amount due + UPI deep link to pay.
  Anyone in the group taps "Mark as Paid" after paying.
 
Step 3 — Tomorrow's Order
  "How many packets for tomorrow?" [0][1][2][3][4][5]
 
Step 4 — Done
  Summary shown. WhatsApp button appears.
  Anyone taps it — opens pre-written message to vendor.
 
  If ordered = 0 → "No milk required tomorrow. Payment done ₹X."
  If ordered = 2 → "Hi. Payment done ₹X."  (default, no need to mention quantity)
  If ordered = other → "Please deliver X packets tomorrow. Payment done ₹X."
```
 
---

## Features
 
- **Family group support** — entire family sees and participates in one Telegram group
- **Smart WhatsApp messages** — only mentions order quantity if it differs from the default (2 packets)
- **UPI deep link** — one tap opens your UPI app with amount pre-filled
- **Retry logic** — if no response, reminds you 3 times (every 10 min), then auto-completes with defaults
- **Monthly summary** — total spend, packets, paid vs pending breakdown
- **Weekly insights** — last 7 days at a glance
- **Fully configurable** — price, UPI, WhatsApp number, schedule — all via bot commands
- **Owner-only admin** — you can DM the bot privately for config commands without cluttering the group

---

## 🔄 Architecture — How It All Fits Together

```
                    ┌─────────────────────────────────────────────┐
                    │               src/index.js                  │
                    │  1. runMigrations()                         │
                    │  2. createBot()                             │
                    │  3. startScheduler(bot)                     │
                    │  4. bot.launch() [polling or webhook]       │
                    └─────────────────────────────────────────────┘
                              │
              ┌───────────────┼──────────────────┐
              ▼               ▼                  ▼
       schedulerService   Telegraf Bot       SQLite DB
       (node-cron)        (Telegraf)         (better-sqlite3)
              │               │
    ┌─────────┤         ┌─────┴──────┐
    │ daily   │ retry   │ middleware │
    │ cron    │ cron    │ auth→log   │
    │ (7 PM)  │(10 min) │ →safe wrap │
    └────┬────┴────┐    └─────┬──────┘
         │         │          │
         ▼         ▼    ┌─────┴──────────────────┐
    flowService ◀───────│    handlers            │
    (FSM Engine)        │  /start /summary       │
         │              │  /setprice /setupi etc.│
    ┌────┴──────┐       │  [inline buttons]      │
    │ Repos     │       └────────────────────────┘
    │ logsRepo  │
    │ configRepo│◀── configService (TTL cache)
    └───────────┘
```

### State Machine

```
[scheduler: 7 PM]
        │
        ▼
 WAIT_CONSUMPTION ──[user picks 0-5]──▶ PAYMENT_PENDING
                                               │
                              [packets=0] ─────┤
                                   │           │ [Mark as Paid]
                                   ▼           ▼
                            WAIT_NEXT_DAY ◀────┘
                                   │
                            [user picks 0-5]
                                   │
                                   ▼
                               COMPLETED
                          (WhatsApp link shown)

Retry logic (every 10 min):
  retry_count < 3: re-prompt from current state
  retry_count ≥ 3: auto-complete with defaults (default: 2 packets consumed, 2 ordered)
```

---
## Commands
 
| Command | Where | Who |
|---|---|---|
| `/start` | Group or DM | Anyone |
| `/trigger` | Group or DM | Anyone in family |
| `/status` | Group or DM | Anyone |
| `/summary` | Group or DM | Anyone |
| `/summary 2024-01` | Group or DM | Anyone |
| `/insights` | Group or DM | Anyone |
| `/setprice 24` | DM preferred | Owner |
| `/setupi id@bank Name` | DM preferred | Owner |
| `/setwhatsapp 9876543210` | DM preferred | Owner |
| `/settime 19:00` | DM preferred | Owner |
| `/config` | DM preferred | Owner |
 
> Config commands work in the group too but use DM to keep the group clean.
 
---

## 📁 Project Structure

```
milk-bot/
├── src/
│   ├── index.js                          # App entry point / boot sequence
│   ├── config/
│   │   └── app.js                        # Env-based config (validated on start)
│   ├── utils/
│   │   ├── constants.js                  # FSM states, CB prefixes, defaults
│   │   ├── dateUtils.js                  # IST-aware date helpers
│   │   ├── logger.js                     # Winston structured logger
│   │   └── validators.js                 # Pure input validation functions
│   ├── db/
│   │   ├── index.js                      # SQLite connection singleton
│   │   ├── migrate.js                    # Versioned schema migrations
│   │   └── repositories/
│   │       ├── logsRepo.js               # daily_logs table DAO
│   │       └── configRepo.js             # config table DAO
│   ├── services/
│   │   ├── configService.js              # Config with in-memory TTL cache
│   │   ├── flowService.js                # FSM: daily milk workflow engine
│   │   ├── paymentService.js             # UPI deep link generator
│   │   ├── schedulerService.js           # cron: daily trigger + retry checker
│   │   ├── summaryService.js             # Monthly/weekly aggregation
│   │   └── whatsappService.js            # WhatsApp click-to-chat link builder
│   └── bot/
│       ├── index.js                      # Telegraf bot factory
│       ├── middleware/
│       │   ├── auth.js                   # Owner-only guard
│       │   ├── errorHandler.js           # Global error catcher
│       │   └── requestLogger.js          # Per-request structured logging
│       └── handlers/
│           ├── commands/
│           │   ├── start.js              # /start /trigger /status
│           │   ├── summary.js            # /summary /insights
│           │   └── settings.js           # /setprice /setupi /setwhatsapp /settime /config
│           └── actions/
│               └── flowActions.js        # Inline button handlers
├── .env.example                          # Template — copy to .env
├── .gitignore
├── package.json
└── railway.toml                          # Railway deployment config
```

---

 
## Local Setup
 
### Prerequisites
 
- Node.js >= 18.0.0
- npm >= 9.0.0
- A Telegram account
### Step 1 — Create your bot
 
1. Open Telegram → search **@BotFather** → send `/newbot`
2. Choose a name and username (username must end in `bot`)
3. Copy the bot token
### Step 2 — Get your Telegram User ID
 
1. Search **@userinfobot** → send `/start`
2. Copy your User ID (plain number)
### Step 3 — Create your family group
 
1. Create a new Telegram group
2. Add your family members
3. Add your bot to the group
4. Go to **@BotFather** → `/mybots` → your bot → **Bot Settings** → **Group Privacy** → **Turn off**
   *(This lets the bot read all messages in the group, not just commands)*
5. Get your group ID:
```bash
curl https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates
```
 
Look for `"chat":{"id":` — it's a negative number like `-5196388847`.
 
### Step 4 — Configure environment
 
```bash
cp .env.example .env
```
 
Fill in `.env`:
 
```env
BOT_TOKEN=your_bot_token_here
ALLOWED_USER_ID=your_personal_telegram_id
ALLOWED_GROUP_ID=-your_group_id_here
DB_PATH=./data/milk.db
NODE_ENV=development
LOG_LEVEL=info
TZ=Asia/Kolkata
USE_WEBHOOK=false
```
 
### Step 5 — Install and run
 
```bash
npm install
mkdir -p data logs
npm start
```
 
You should see:
 
```
Database connected: ./data/milk.db
All migrations up to date
Daily cron started: "0 19 * * *" (Asia/Kolkata)
Retry checker cron started (every 10 minutes)
Started in long-polling mode
=== Bot is running ===
```
 
### Step 6 — Configure via bot commands
 
In the group or via DM:
 
```
/setupi 9876543210@paytm Vendor Name
/setwhatsapp 9876543210
/setprice 24
/settime 19:00
/config
```
 
### Step 7 — Test the full flow
 
```
/trigger
```
 
Walk through all 4 steps. Check the WhatsApp message varies correctly:
- Select 0 → "No milk required tomorrow..."
- Select 2 → "Hi. Payment done ₹X." (no quantity mentioned)
- Select 3 → "Please deliver 3 packets tomorrow..."

---

## 🗄 Database Schema

```sql
-- Tracks one row per day
CREATE TABLE daily_logs (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  date                     TEXT    NOT NULL UNIQUE,      -- YYYY-MM-DD IST
  packets_consumed         INTEGER DEFAULT NULL,
  amount                   REAL    DEFAULT NULL,
  packets_ordered_next_day INTEGER DEFAULT NULL,
  payment_status           TEXT    NOT NULL DEFAULT 'pending'
                           CHECK (payment_status IN ('pending', 'paid')),
  state                    TEXT    NOT NULL DEFAULT 'WAIT_CONSUMPTION'
                           CHECK (state IN (
                             'WAIT_CONSUMPTION',
                             'PAYMENT_PENDING',
                             'WAIT_NEXT_DAY',
                             'COMPLETED'
                           )),
  retry_count              INTEGER NOT NULL DEFAULT 0,
  last_prompted_at         TEXT    DEFAULT NULL,         -- UTC for retry math
  created_at               TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at               TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Key-value config store
CREATE TABLE config (
  key        TEXT NOT NULL PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

**Default config keys seeded on first run:**

| Key | Default | Set via |
|---|---|---|
| `price_per_packet` | `24` | `/setprice` |
| `schedule_time` | `0 19 * * *` | `/settime` |
| `upi_id` | *(empty)* | `/setupi` |
| `upi_name` | *(empty)* | `/setupi` |
| `whatsapp_number` | *(empty)* | `/setwhatsapp` |

---

## Daily Usage
 
```
Evening (auto):
  Bot triggers at 7 PM in family group
  → Anyone taps packets received today
  → Anyone pays via UPI tap → taps Mark as Paid
  → Anyone taps tomorrow's order
  → Anyone taps WhatsApp button → vendor gets the message
 
Anytime:
  /status   → see today's state
  /summary  → this month's spend
  /insights → last 7 days
 
End of month:
  /summary 2024-01  → any past month
```