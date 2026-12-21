#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
PID_DIR="$ROOT_DIR/.pids"
LOG_DIR="$ROOT_DIR/logs"

mkdir -p "$PID_DIR" "$LOG_DIR"

echo "==> Starting Krikbuzz Live (Native macOS)"

# Check MongoDB
if command -v mongosh >/dev/null 2>&1; then
  if ! mongosh --quiet --eval "db.runCommand({ ping: 1 }).ok" >/dev/null 2>&1; then
    echo "Starting MongoDB via Homebrew..."
    brew services start mongodb-community || true
    sleep 2
  fi
fi

# Check Redis
if command -v redis-cli >/dev/null 2>&1; then
  if ! redis-cli ping >/dev/null 2>&1; then
    echo "Starting Redis via Homebrew..."
    brew services start redis || true
    sleep 1
  fi
fi

# Ensure backend venv exists
if [ ! -d "$BACKEND_DIR/.venv" ]; then
  echo "Backend .venv not found. Running scripts/setup.sh first..."
  "$ROOT_DIR/scripts/setup.sh"
fi

# Start FastAPI backend
echo "==> Starting FastAPI backend on http://localhost:8000 ..."
(
  cd "$BACKEND_DIR"
  source .venv/bin/activate
  exec uvicorn app.main:app --host 0.0.0.0 --port 8000
) >"$LOG_DIR/backend.log" 2>&1 &
BACKEND_PID=$!
echo "$BACKEND_PID" >"$PID_DIR/backend.pid"

# Start Vite React frontend
echo "==> Starting React frontend on http://localhost:5173 ..."
(
  cd "$FRONTEND_DIR"
  exec npm run dev -- --port 5173
) >"$LOG_DIR/frontend.log" 2>&1 &
FRONTEND_PID=$!
echo "$FRONTEND_PID" >"$PID_DIR/frontend.pid"

cleanup() {
  echo ""
  echo "==> Shutting down Krikbuzz Live..."
  "$ROOT_DIR/scripts/stop.sh"
  exit 0
}
trap cleanup INT TERM

sleep 2
echo ""
echo "===================================================="
echo "  Krikbuzz Live is running!"
echo "===================================================="
echo "  Frontend:      http://localhost:5173"
echo "  Backend API:   http://localhost:8000"
echo "  Swagger Docs:  http://localhost:8000/docs"
echo "  Health Check:  http://localhost:8000/api/health"
echo "  Logs:          $LOG_DIR/backend.log & frontend.log"
echo "===================================================="
echo "Press Ctrl+C to stop, or run ./scripts/stop.sh from another terminal."

wait "$BACKEND_PID" "$FRONTEND_PID"
