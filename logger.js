const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const AUTH_LOG = path.join(LOG_DIR, 'auth.log');
const ACCESS_LOG = path.join(LOG_DIR, 'access.log');

function stamp() {
  return new Date().toISOString();
}

function append(file, line) {
  try {
    fs.appendFileSync(file, line + '\n', 'utf8');
  } catch (err) {
    console.error('[logger]', err.message);
  }
}

function authLog(event, details = {}) {
  const payload = {
    ts: stamp(),
    event,
    ...details,
  };
  append(AUTH_LOG, JSON.stringify(payload));
  console.log(`[auth] ${event}`, details.username || details.ip || '');
}

function accessLog(line) {
  append(ACCESS_LOG, `${stamp()} ${line}`);
}

module.exports = { authLog, accessLog, AUTH_LOG, ACCESS_LOG, LOG_DIR };
