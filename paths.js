const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

function resolveDir(envName, fallback) {
  const raw = process.env[envName];
  if (raw && String(raw).trim()) {
    return path.resolve(String(raw).trim());
  }
  return fallback;
}

const DATA_DIR = resolveDir('DATA_DIR', path.join(ROOT, 'data'));
const LOG_DIR = resolveDir('LOG_DIR', path.join(ROOT, 'logs'));
const THUMBS_DIR = resolveDir('THUMBS_DIR', path.join(ROOT, 'thumbs'));
const VIDEOS_DIR = resolveDir('VIDEOS_DIR', path.join(ROOT, 'videos'));
const PUBLIC_DIR = path.join(ROOT, 'public');

const defaultPhDb = path.join(path.dirname(ROOT), 'pornhub.com-db.csv');
const PH_DB_PATH = resolveDir('PH_DB_PATH', defaultPhDb);

for (const dir of [DATA_DIR, LOG_DIR, THUMBS_DIR, VIDEOS_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

module.exports = {
  ROOT,
  DATA_DIR,
  LOG_DIR,
  THUMBS_DIR,
  VIDEOS_DIR,
  PUBLIC_DIR,
  PH_DB_PATH,
};
