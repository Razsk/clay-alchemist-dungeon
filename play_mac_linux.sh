#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

PORT=4173
URL="http://127.0.0.1:${PORT}/"

open_browser() {
  sleep 1
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
}

if command -v python3 >/dev/null 2>&1; then
  echo "Starting Clay Alchemist Dungeon with python3 on ${URL} ..."
  open_browser &
  exec python3 -m http.server "$PORT" --directory dist
elif command -v python >/dev/null 2>&1; then
  echo "Starting Clay Alchemist Dungeon with python on ${URL} ..."
  open_browser &
  exec python -m http.server "$PORT" --directory dist
elif command -v npx >/dev/null 2>&1; then
  echo "Starting Clay Alchemist Dungeon with npx serve on ${URL} ..."
  open_browser &
  exec npx --yes serve dist -l "$PORT"
else
  echo "Error: Neither Python 3 nor Node.js (npx) was found."
  echo "Install Python 3 or Node.js and run this script again."
  exit 1
fi
