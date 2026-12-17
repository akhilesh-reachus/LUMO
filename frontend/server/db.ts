import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const DB_PATH = path.join(DATA_DIR, 'lumo.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  seedAdminAndBudgetIfEmpty(db);

  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
      status TEXT NOT NULL CHECK (status IN ('active', 'inactive', 'suspended')),
      api_access_enabled INTEGER NOT NULL DEFAULT 1,
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_usage (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      total_cost_usd REAL NOT NULL DEFAULT 0,
      billing_period TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_limits (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      token_limit INTEGER NOT NULL DEFAULT 100000,
      warning_thresholds TEXT NOT NULL DEFAULT '[50,75,90,100]',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      starred INTEGER NOT NULL DEFAULT 0,
      model TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      model TEXT NOT NULL,
      feedback TEXT,
      is_mock INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at ASC);

    CREATE TABLE IF NOT EXISTS platform_budget (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      monthly_budget_usd REAL NOT NULL DEFAULT 200.0,
      actual_spend_usd REAL NOT NULL DEFAULT 0.0,
      token_allocation INTEGER NOT NULL DEFAULT 1000000,
      default_user_allowance INTEGER NOT NULL DEFAULT 100000,
      max_individual_allowance INTEGER NOT NULL DEFAULT 250000,
      global_api_enabled INTEGER NOT NULL DEFAULT 1,
      billing_period TEXT NOT NULL,
      alert_thresholds TEXT NOT NULL DEFAULT '[50,75,90,100]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      admin_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_user_id TEXT,
      target_user_name TEXT,
      previous_value TEXT NOT NULL,
      new_value TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      timestamp TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_ts ON admin_audit_log(timestamp DESC);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      user_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      dismissed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notif_created ON notifications(created_at DESC);
  `);
}

function seedAdminAndBudgetIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const nowIso = new Date().toISOString();
  const billingPeriod = nowIso.slice(0, 7);
  const adminPassword = process.env.LUMO_ADMIN_PASSWORD || 'admin123';
  const adminPassHash = hashPassword(adminPassword);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, status, api_access_enabled, admin_notes, created_at, last_active_at)
      VALUES ('usr-admin-01', 'Platform Administrator', 'admin@lumo.ai', ?, 'admin', 'active', 1, '', ?, ?)
    `).run(adminPassHash, nowIso, nowIso);

    db.prepare(`
      INSERT INTO user_usage (user_id, input_tokens, output_tokens, total_tokens, total_cost_usd, billing_period)
      VALUES ('usr-admin-01', 0, 0, 0, 0, ?)
    `).run(billingPeriod);

    db.prepare(`
      INSERT INTO user_limits (user_id, token_limit, warning_thresholds, is_enabled, updated_at)
      VALUES ('usr-admin-01', 250000, '[50,75,90,100]', 1, ?)
    `).run(nowIso);

    db.prepare(`
      INSERT INTO platform_budget (
        id, monthly_budget_usd, actual_spend_usd, token_allocation,
        default_user_allowance, max_individual_allowance, global_api_enabled,
        billing_period, alert_thresholds, updated_at
      ) VALUES (1, 200.0, 0.0, 1000000, 100000, 250000, 1, ?, '[50,75,90,100]', ?)
    `).run(billingPeriod, nowIso);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
