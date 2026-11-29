#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Installe Node.js 18+ puis relance."
  exit 1
fi

if [[ ! -d node_modules ]]; then
  npm install
fi

export HOST="${HOST:-127.0.0.1}"
export PORT="${PORT:-3015}"
export VIDEOS_DIR="${VIDEOS_DIR:-$PWD/videos}"
export SKIP_DEMO="${SKIP_DEMO:-0}"

echo "[BurnHubs] Videos: $VIDEOS_DIR"
npm run seed
echo "[BurnHubs] → http://${HOST}:${PORT}/"
exec node server.js
