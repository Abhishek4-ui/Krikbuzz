# Krikbuzz Live — AI-Powered Real-Time Cricket Match Centre

Krikbuzz Live is a production-quality, full-stack real-time cricket match centre engineered natively for **macOS Apple Silicon (MacBook Air M2)** without Docker. Thousands of fans can follow the same live match with sub-second WebSocket updates, missed-ball recovery, AI commentary, free points-only next-over prediction quizzes, real-time leaderboards, AI-moderated fan chat, and grounded Ask-the-Match analytics.

---

## Main Features

- **Always-Live Cricket Simulator (M2):** Continuously simulates a T20 match (`demo`) every 2 seconds with authentic cricket rules (legal balls, wides, no-balls, strike rotation, bowler rotation, wickets, target chase, auto-cycling, persistent non-resetting `seq`).
- **Real-Time WebSocket Engine & Missed-Ball Recovery (M3):** Race-free reconnection (`/ws?matchId=demo&since=<seq>`) using buffer -> DB high-water -> replay -> drain -> live transition with duplicate `seq` suppression.
- **JWT Auth & Role-Based Access Control (M1):** Argon2 password hashing, JWT Bearer auth, `fan` and `admin` roles, rate-limited auth endpoints, server-side admin enforcement.
- **Next-Over Prediction Quiz & Live Leaderboard (M4):** Free points-only buckets (`0-5`, `6-10`, `11+`), locks on first ball of over (including wides/no-balls), idempotent transactional settlement (`10 pts` exact, `3 pts` adjacent, `0 pts` non-adjacent), incomplete over cancellation.
- **Moderated Fan Chat (M5):** Redis distributed rate limiter (max 5 messages / 10 seconds -> HTTP 429) and Gemini + deterministic abuse moderation (HTTP 422 on abusive messages, never broadcast).
- **Gemini AI Commentary (M6A):** Non-blocking async commentary generated strictly from verified ball data with automatic deterministic fallback.
- **Ask the Match AI (M6B):** Grounded Q&A backed by verified MongoDB match statistics, prompt-injection defense, and explicit refusal when data is insufficient.
- **Redis Pub/Sub Horizontal Scaling (G1):** Multi-instance FastAPI fan-out (`:8000` & `:8001`), distributed simulator leader election lock, distributed rate limiting.
- **AI Innings Summaries (G2):** Automatic innings summary with exactly 3 highlights persisted in MongoDB and broadcast via WebSocket.
- **Responsive Mobile-First UI (M7):** Dark/Light themes, Recharts match analytics, full scorecard, admin dashboard, skeleton loaders, error boundaries, and toast notifications.

---

## Technology Stack

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, React Router DOM, Axios, Zustand, TanStack Query, Lucide React, Recharts, Vitest
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, PyMongo Async (`AsyncMongoClient`), PyJWT, Argon2-CFFI, Native WebSockets
- **Database:** MongoDB (PyMongo Async — native local MongoDB or MongoDB Atlas)
- **Real-Time & Scaling:** Redis Pub/Sub + Distributed Locks & Rate Limiting
- **AI:** Google Gemini API (`google-genai`) with configurable model & deterministic fallbacks
- **Environment:** Native macOS Apple Silicon (Homebrew, Python venv, Node.js/npm — **no Docker**)

---

## System Architecture

```text
                       +-----------------------------+
                       |  React + Vite + TypeScript  |
                       |   (http://localhost:5173)   |
                       +--------------+--------------+
                                      |
                       REST (Axios) & WebSocket (/ws)
                                      |
             +------------------------+------------------------+
             |                                                 |
  +----------v-----------+                         +-----------v----------+
  | FastAPI Instance #1  |                         | FastAPI Instance #2  |
  |   (localhost:8000)   |                         |   (localhost:8001)   |
  |  Simulator Leader    |                         |  Standby Follower    |
  +----------+-----------+                         +-----------+----------+
             |                                                 |
             +-------------------+       +---------------------+
                                 |       |
               +-----------------v-------v-----------------+
               |             Redis Pub/Sub                 |
               |  - Match channels (krikbuzz:match:{id})   |
               |  - Distributed leader lock                |
               |  - Distributed chat/auth rate limiters    |
               +---------------------+---------------------+
                                     |
               +---------------------v---------------------+
               |          MongoDB (PyMongo Async)          |
               |  users | matches | innings | players      |
               |  balls | predictions | chat_messages      |
               |  innings_summaries                        |
               +---------------------+---------------------+
                                     |
               +---------------------v---------------------+
               |      Google Gemini API (Async/Grounded)   |
               |  Commentary | Moderation | Ask | Summary  |
               +-------------------------------------------+
```

---

## Folder Structure

```text
Krikbuzz/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── dependencies.py
│   │   ├── models/documents.py
│   │   ├── schemas/
│   │   ├── routers/
│   │   │   ├── auth.py
│   │   │   ├── matches.py
│   │   │   ├── predictions.py
│   │   │   ├── leaderboard.py
│   │   │   ├── chat.py
│   │   │   ├── ask.py
│   │   │   └── admin.py
│   │   ├── services/
│   │   ├── websocket/manager.py
│   │   ├── simulator/engine.py
│   │   ├── ai/gemini_service.py
│   │   └── utils/
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── layouts/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── store/
│   │   ├── types/
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── tests/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── .env.example
├── scripts/
│   ├── setup.sh
│   ├── start.sh
│   ├── stop.sh
│   └── seed.py
├── .gitignore
└── README.md
```

---

## MongoDB Collections & Indexes

| Collection | Key Indexes & Constraints |
|---|---|
| `users` | Unique index on `email` |
| `matches` | `_id` is string match ID (e.g. `"demo"`), index on `status` |
| `innings` | Unique compound index `(match_id, innings_number)` |
| `players` | Unique `(name, team)`, index on `team` |
| `balls` | Unique `(match_id, seq)`, index `(match_id, innings, over)` |
| `predictions` | Unique `(user_id, match_id, innings, over)`, index `(match_id, innings, over, status)` |
| `chat_messages` | Index `(match_id, created_at DESC)`, index `moderation_status` |
| `innings_summaries` | Unique `(match_id, innings)` |

---

## Exact API Contract

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{"status": "ok"}` |
| `POST` | `/api/auth/signup` | Public | Creates `fan` user, returns `{token, user}` |
| `POST` | `/api/auth/login` | Public | Authenticates user, returns `{token, user}` |
| `GET` | `/api/auth/me` | Bearer | Current authenticated user |
| `GET` | `/api/matches` | Public | Lists all matches (demo match ID = `demo`) |
| `GET` | `/api/matches/:id` | Public | Full match snapshot, scorecard, charts, summaries |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | All balls after `seq` sorted ascending |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Missed-ball replay + live event streaming |
| `POST` | `/api/matches/:id/predictions` | Bearer | Submit next-over bucket (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | User's prediction history & points |
| `GET` | `/api/matches/:id/leaderboard` | Public/Bearer | Live prediction leaderboard |
| `GET` | `/api/matches/:id/chat` | Public | Approved chat history |
| `POST` | `/api/matches/:id/chat` | Bearer | Moderated fan chat (422 abuse, 429 rate limit) |
| `POST` | `/api/matches/:id/ask` | Public | Ask the Match AI grounded in DB stats |
| `POST` | `/api/matches/:id/simulate` | Admin | Trigger 1 simulated delivery (401/403 enforced) |
| `GET` | `/api/admin/stats` | Admin | System health, simulator & moderation metrics |

---

## Native macOS Apple Silicon (M2) Setup

### 1. Prerequisites via Homebrew

```bash
brew tap mongodb/brew
brew install node python@3.12 mongodb-community redis
```

Start MongoDB and Redis natively:

```bash
brew services start mongodb-community
brew services start redis
```

*(Optional — Enable Local Replica Set for Multi-Document MongoDB Transactions):*
Add `replication: { replSetName: "rs0" }` to `/opt/homebrew/etc/mongod.conf`, restart `brew services restart mongodb-community`, and run `mongosh --eval "rs.initiate()"`. Krikbuzz Live automatically detects replica set / Atlas support and uses multi-document transactions when enabled, or atomic single-document operations on standalone local `mongod`.

### 2. Automatic Setup & Startup

```bash
chmod +x scripts/*.sh
./scripts/setup.sh
./scripts/start.sh
```

Stop all project processes cleanly:

```bash
./scripts/stop.sh
```

### 3. Manual Startup

**Backend:**
```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python ../scripts/seed.py
uvicorn app.main:app --reload --port 8000
```

**Second Backend Instance (Multi-Instance Redis Pub/Sub Scaling — G1):**
```bash
cd backend
source .venv/bin/activate
uvicorn app.main:app --port 8001
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

### 4. URLs

- Frontend: http://localhost:5173
- Backend API: http://localhost:8000
- Swagger API Docs: http://localhost:8000/docs
- Health Check: http://localhost:8000/api/health

---

## Environment Variables

### `backend/.env`

| Variable | Description |
|---|---|
| `MONGODB_URL` | MongoDB connection string (local or Atlas) |
| `MONGODB_DB_NAME` | Database name (default `krikbuzz_live`) |
| `REDIS_URL` | Redis URL (default `redis://localhost:6379/0`) |
| `JWT_SECRET` | Random secret (>= 16 chars) for signing JWTs |
| `JWT_ALGORITHM` | JWT algorithm (`HS256`) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token expiry in minutes (`60`) |
| `GEMINI_API_KEY` | Optional Google Gemini API key (falls back gracefully if empty) |
| `GEMINI_MODEL` | Gemini model name (e.g. `gemini-2.0-flash`) |
| `ADMIN_EMAIL` | Seeded admin email |
| `ADMIN_PASSWORD` | Seeded admin password |
| `SIMULATOR_INTERVAL_SECONDS` | Seconds between simulated balls (default `2`) |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins |

### `frontend/.env`

| Variable | Description |
|---|---|
| `VITE_API_URL` | Backend REST API URL (`http://localhost:8000`) |
| `VITE_WS_URL` | Backend WebSocket URL (`ws://localhost:8000/ws`) |

---

## Running Automated Tests & 50-Client Benchmark

**Backend (Pytest — 12 tests covering contracts, auth, simulator, predictions, chat, AI guardrails, WS replay, Redis scaling):**
```bash
cd backend
source .venv/bin/activate
pytest -v
```

**Frontend (Vitest + React Testing Library):**
```bash
cd frontend
npm test
```

**60-Second 50-Client WebSocket Performance Benchmark:**
```bash
cd backend && source .venv/bin/activate
python ../scripts/test_websocket_50.py --clients 50 --duration 60 --reconnect-count 10
```

### Verified Local Performance Results (`ws://127.0.0.1:8000/ws`)
- **Duration:** `60.35 s` | **Clients:** `50 / 50` | **Deliveries:** `1,250 / 1,250` (`100%`)
- **Latency:** Avg `6.99 ms` | P50 `7.19 ms` | P95 `11.21 ms` | P99 `12.74 ms` | Max `14.50 ms`
- **Integrity:** `0` missing, `0` duplicate, `0` out-of-order | **Reconnect Recovery:** `10 / 10` (`100%`)

---

## Native Production Deployment Instructions (No Docker)

1. **Database & Cache:** Provision **MongoDB Atlas** (replica set enabled) and managed **Redis** (e.g., Upstash / Redis Cloud).
2. **Backend (Always-On Process):** Deploy FastAPI on an always-on Python host (e.g., Render Web Service, Railway, Fly.io, or Ubuntu/macOS VM with `systemd` + NGINX TLS termination) running `uvicorn app.main:app --host 0.0.0.0 --port 8000` with `SIMULATOR_ENABLED=true`, `CORS_ORIGINS=https://your-frontend-domain`, and HTTPS/WSS enabled.
3. **Frontend:** Build static assets (`cd frontend && npm run build`) with `VITE_API_URL=https://your-backend-domain` and `VITE_WS_URL=wss://your-backend-domain/ws`, and serve `frontend/dist/` via Vercel, Netlify, or NGINX.

---

## Troubleshooting

- **MongoDB not running:** Run `brew services start mongodb-community` and verify with `mongosh --eval "db.runCommand({ ping: 1 })"`.
- **Redis not running:** Run `brew services start redis` and verify with `redis-cli ping` (`PONG`).
- **Gemini API key not set:** The app automatically runs in grounded deterministic fallback mode for commentary, moderation, Ask the Match, and innings summaries without errors.
