const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { DATA_DIR } = require('./paths');

const DB_PATH = path.join(DATA_DIR, 'burnhubs.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA temp_store = MEMORY;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    banned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    filename TEXT NOT NULL DEFAULT '',
    thumb TEXT DEFAULT '',
    duration_sec INTEGER DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    category_id INTEGER,
    tags TEXT DEFAULT '',
    source TEXT DEFAULT 'local',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );
`);

// Soft migrations
const colsVideos = new Set(db.prepare('PRAGMA table_info(videos)').all().map((c) => c.name));
if (!colsVideos.has('viewkey')) db.exec('ALTER TABLE videos ADD COLUMN viewkey TEXT');
if (!colsVideos.has('embed_src')) db.exec("ALTER TABLE videos ADD COLUMN embed_src TEXT DEFAULT ''");
if (!colsVideos.has('stars')) db.exec("ALTER TABLE videos ADD COLUMN stars TEXT DEFAULT ''");
if (!colsVideos.has('filename')) db.exec("ALTER TABLE videos ADD COLUMN filename TEXT NOT NULL DEFAULT ''");

const colsUsers = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
if (!colsUsers.has('role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
if (!colsUsers.has('banned')) db.exec('ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0');

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_videos_category ON videos(category_id);
  CREATE INDEX IF NOT EXISTS idx_videos_created ON videos(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_videos_views ON videos(views DESC);
  CREATE INDEX IF NOT EXISTS idx_videos_viewkey ON videos(viewkey);

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    video_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
    UNIQUE(user_id, video_id)
  );

  CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id, created_at DESC);
`);

module.exports = { db, DB_PATH };
