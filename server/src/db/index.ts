import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { hashPassword } from '../auth/index.js';

export type DbInstance = DatabaseSync;

export function createDatabase(dbPath: string = config.sqlitePath): DbInstance {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  migrate(db);
  seed(db);
  return db;
}

function migrate(db: DbInstance): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      format TEXT NOT NULL,
      overs_per_innings INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('live', 'innings_break', 'completed', 'scheduled')) DEFAULT 'live',
      team_a_name TEXT NOT NULL,
      team_a_short TEXT NOT NULL,
      team_a_color TEXT NOT NULL,
      team_b_name TEXT NOT NULL,
      team_b_short TEXT NOT NULL,
      team_b_color TEXT NOT NULL,
      round INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL DEFAULT 1 CHECK (innings IN (1, 2)),
      last_seq INTEGER NOT NULL DEFAULT 0,
      result_text TEXT,
      paused INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS balls (
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      round INTEGER NOT NULL,
      innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
      over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      is_legal INTEGER NOT NULL,
      runs INTEGER NOT NULL,
      bat_runs INTEGER NOT NULL,
      extras INTEGER NOT NULL,
      extra_type TEXT,
      is_wicket INTEGER NOT NULL,
      wicket_type TEXT,
      batter TEXT NOT NULL,
      dismissed_batter TEXT,
      bowler TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      label TEXT NOT NULL,
      commentary TEXT,
      score_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (match_id, seq),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_round_innings
      ON balls (match_id, round, innings, seq);

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq
      ON balls (match_id, seq);

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
      over_num INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
      status TEXT NOT NULL CHECK (status IN ('pending', 'scored')) DEFAULT 'pending',
      actual_runs INTEGER,
      actual_bucket TEXT,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (match_id, round, user_id, innings, over_num),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_lookup
      ON predictions (match_id, round, innings, over_num, status);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_time
      ON chat_messages (match_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS innings_summaries (
      match_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      runs INTEGER NOT NULL,
      wickets INTEGER NOT NULL,
      overs TEXT NOT NULL,
      summary TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (match_id, round, innings),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function seed(db: DbInstance): void {
  const now = new Date().toISOString();

  // Seed admin user if absent
  const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(config.adminEmail) as
    | { id: string }
    | undefined;
  if (!existingAdmin) {
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('user-admin', config.adminEmail, hashPassword(config.adminPassword), 'Match Admin', 'admin', now);
  }

  // Seed demo fan user if absent
  const existingFan = db.prepare('SELECT id FROM users WHERE email = ?').get(config.demoFanEmail) as
    | { id: string }
    | undefined;
  if (!existingFan) {
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('user-fan', config.demoFanEmail, hashPassword(config.demoFanPassword), 'Aarav Fan', 'fan', now);
  }

  // Seed always-live demo match
  const existingDemo = db.prepare('SELECT id FROM matches WHERE id = ?').get('demo') as
    | { id: string }
    | undefined;
  if (!existingDemo) {
    db.prepare(`
      INSERT INTO matches (
        id, title, venue, format, overs_per_innings, status,
        team_a_name, team_a_short, team_a_color,
        team_b_name, team_b_short, team_b_color,
        round, innings, last_seq, result_text, paused, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'demo',
      'IND vs AUS · T20 Classic (Live Demo)',
      'Wankhede Stadium, Mumbai',
      'T20 Blitz',
      config.demoOversPerInnings,
      'live',
      'India',
      'IND',
      '#1d4ed8',
      'Australia',
      'AUS',
      '#d97706',
      1,
      1,
      0,
      null,
      0,
      now
    );
  }
}
