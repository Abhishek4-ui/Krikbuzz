#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

echo "==> Krikbuzz Live — Native macOS Apple Silicon Setup"

# 1. Check Node.js & Python
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js not found. Install via: brew install node"
  exit 1
fi

PYTHON_BIN=""
for candidate in /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3.11 /opt/homebrew/bin/python3 python3; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PYTHON_BIN="$candidate"
    break
  fi
done

if [ -z "$PYTHON_BIN" ]; then
  echo "ERROR: Python 3 not found. Install via: brew install python@3.12"
  exit 1
fi

echo "Using Python: $($PYTHON_BIN --version)"
echo "Using Node:   $(node --version)"

# 2. Check MongoDB & Redis availability
if ! command -v mongod >/dev/null 2>&1 && ! command -v mongosh >/dev/null 2>&1; then
  echo "WARNING: MongoDB CLI not found locally. If using local MongoDB, install via:"
  echo "  brew tap mongodb/brew && brew install mongodb-community && brew services start mongodb-community"
  echo "Or configure MONGODB_URL in backend/.env to point to MongoDB Atlas."
fi

if ! command -v redis-cli >/dev/null 2>&1; then
  echo "WARNING: Redis not found. Install via: brew install redis && brew services start redis"
else
  if ! redis-cli ping >/dev/null 2>&1; then
    echo "Starting Redis via Homebrew services..."
    brew services start redis || true
  fi
fi

# 3. Prepare environment files without overwriting existing user config
if [ ! -f "$BACKEND_DIR/.env" ]; then
  cp "$BACKEND_DIR/.env.example" "$BACKEND_DIR/.env"
  echo "Created backend/.env from .env.example"
else
  echo "Keeping existing backend/.env"
fi

if [ ! -f "$FRONTEND_DIR/.env" ]; then
  cp "$FRONTEND_DIR/.env.example" "$FRONTEND_DIR/.env"
  echo "Created frontend/.env from .env.example"
else
  echo "Keeping existing frontend/.env"
fi

# 4. Create Python virtual environment & install dependencies
echo "==> Setting up Python virtual environment..."
cd "$BACKEND_DIR"
if [ ! -d ".venv" ]; then
  "$PYTHON_BIN" -m venv .venv
fi
source .venv/bin/activate
pip install --upgrade pip >/dev/null
pip install -r requirements.txt

# 5. Install frontend dependencies
echo "==> Installing frontend npm packages..."
cd "$FRONTEND_DIR"
npm install

# 6. Seed MongoDB collections, indexes, demo match, players & admin account
echo "==> Seeding MongoDB..."
cd "$BACKEND_DIR"
source .venv/bin/activate
python "$ROOT_DIR/scripts/seed.py"

echo ""
echo "==> Setup complete! Start Krikbuzz Live with:"
echo "    ./scripts/start.sh"
