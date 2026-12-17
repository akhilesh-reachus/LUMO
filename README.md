# LUMO AI — ReachUs Claude AI Management System

Centralized React + Express + MongoDB control plane for multi-user Anthropic Claude access, transactional per-user token allocations, shared platform token/USD spend governance, conversation history, and role-protected administrative telemetry.

---

## Architecture

```
Browser (React 18 + Vite + Tailwind)
   │  /api/*  (Vite dev proxy or Nginx reverse proxy)
   ▼
Express 5 API (backend/src/server.js)
   ├── Auth & RBAC (JWT HS256 + tokenVersion revocation + bcrypt + Zod + rate limiters)
   ├── Transactional Usage Ledger (MongoDB ACID reserve -> Anthropic call -> settle/release)
   ├── Anthropic Messages Client (backend-only ANTHROPIC_API_KEY + model allowlist/pricing)
   └── MongoDB / Mongoose (Atlas or local replica set rs0)
```

- **Single API**: The React frontend communicates exclusively with `backend/` via `/api/*`.
- **Server-side API key isolation**: `ANTHROPIC_API_KEY` lives only in `backend/.env` and is never exposed to browser code. Simulated Claude responses are not used; when `ANTHROPIC_API_KEY` is missing, the backend returns `503 CLAUDE_NOT_CONFIGURED` and the UI displays a configuration alert.
- **Consistent roles and status**:
  - Roles: `ADMIN` and `MEMBER`
  - Statuses: `ACTIVE`, `INACTIVE`, `SUSPENDED`
  - Users with `status !== 'ACTIVE'` or `apiAccessEnabled === false` cannot call Claude.

---

## Prerequisites

- **Node.js** `v20+` (verified on `v24.22.1`)
- **MongoDB Atlas** cluster (replica set enabled by default for multi-document ACID transactions) or local Docker MongoDB single-node replica set (`rs0`)
- **Anthropic API Key** (`ANTHROPIC_API_KEY`) for live Claude inference
- *(Optional)* **Docker Desktop** / Docker Compose v2 for containerized deployment

---

## 1. Environment Configuration

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and supply real credentials:

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | Express listen port (default `3000`) |
| `CORS_ORIGIN` | Allowed comma-separated origins (must not be `*` in production) |
| `MONGODB_URI` | MongoDB Atlas `mongodb+srv://...` or replica-set `mongodb://...?replicaSet=rs0` URI |
| `JWT_SECRET` | Strong random HMAC secret (32+ chars required in production) |
| `JWT_EXPIRES_IN` | JWT TTL (default `8h`) |
| `BCRYPT_ROUNDS` | Bcrypt work factor (`10`–`15`, default `12`) |
| `ALLOW_PUBLIC_REGISTRATION` | `false` by default; `POST /api/auth/register` returns `404` unless set to `true` |
| `ANTHROPIC_API_KEY` | Backend-only Anthropic API key (required in `production`) |
| `CLAUDE_MODEL` | Default allowlisted Claude model ID |
| `CLAUDE_MAX_TOKENS` | Max output tokens per request (bounded by model max & remaining quota) |
| `CLAUDE_SYSTEM_PROMPT` | Server-enforced system prompt |
| `CLAUDE_REQUEST_TIMEOUT_MS` | Anthropic HTTP timeout in ms (default `60000`) |
| `SEED_ADMIN_EMAIL` | Email for the initial seeded `ADMIN` user |
| `SEED_ADMIN_USERNAME` | Username for the initial seeded `ADMIN` user |
| `SEED_ADMIN_FULL_NAME` | Display name for the initial seeded `ADMIN` user |
| `SEED_ADMIN_PASSWORD` | Strong password (12+ chars, upper, lower, numeric; never hardcoded) |
| `SEED_ADMIN_ALLOCATED_TOKENS` | Initial admin token limit (`<= INITIAL_GLOBAL_TOKEN_BUDGET`) |
| `INITIAL_GLOBAL_TOKEN_BUDGET` | Initial platform token pool |
| `INITIAL_MONTHLY_BUDGET_USD` | Initial monthly USD cap (default `200`) |
| `DEFAULT_USER_ALLOCATION_TOKENS` | Default seat token limit for newly created users |
| `MAX_INDIVIDUAL_ALLOCATION_TOKENS` | UI slider upper bound |
| `RATE_LIMIT_*`, `AUTH_RATE_LIMIT_*`, `CHAT_RATE_LIMIT_*` | API, login, and chat rate limits |

### Frontend (`frontend/.env`, optional)

Copy `frontend/.env.example` if overriding defaults:

- `VITE_API_PROXY_TARGET`: Target URL for Vite `/api` proxy in development (default `http://127.0.0.1:3000`)
- `VITE_API_BASE_URL`: Leave blank when using Vite proxy or Nginx `/api/` proxy; set only for cross-origin static hosting.

---

## 2. Database Setup & Admin Seeding

1. Ensure `MONGODB_URI`, `SEED_ADMIN_EMAIL`, and a strong `SEED_ADMIN_PASSWORD` are set in `backend/.env`.
2. Run the idempotent seed script from `backend/`:

```bash
cd backend
npm install
npm run seed
```

`npm run seed` creates indexes and, inside a MongoDB ACID transaction, creates the first `ADMIN` user, their `TokenAllocation`, and the singleton `GlobalBudget` only when they do not already exist. Re-running it is safe and leaves existing data unchanged (`adminCreated: false, budgetCreated: false`).

Additional `ADMIN` or `MEMBER` users can be created by an authenticated administrator via **Users -> Add User** or `POST /api/admin/users`. Public registration (`POST /api/auth/register`) stays disabled (`404`) unless `ALLOW_PUBLIC_REGISTRATION=true`.

---

## 3. Local Development

Start the backend and frontend in two terminals:

```bash
# Terminal 1 — Express Backend (port 3000)
cd backend
npm install
npm run seed
npm run dev
```

```bash
# Terminal 2 — React + Vite Frontend (port 5173, proxies /api -> 127.0.0.1:3000)
cd frontend
npm install
npm run dev
```

Verify health at `http://localhost:3000/api/health` and open the app at `http://localhost:5173`.

---

## 4. Production & Docker Compose

### Production Configuration Checklist
- Set `NODE_ENV=production` in `backend/.env`.
- Supply a live replica-set `MONGODB_URI` (MongoDB Atlas).
- Supply a unique 32+ character `JWT_SECRET`.
- Supply a valid `ANTHROPIC_API_KEY`.
- Set `CORS_ORIGIN` to explicit production origin(s) (wildcards `*` are rejected in production).
- Keep `ALLOW_PUBLIC_REGISTRATION=false` unless public self-signup is intentionally desired.
- Build the frontend (`cd frontend && npm run build`) or run via Docker Compose.

### Docker Compose (`frontend` + `backend` + optional `mongodb`)

Ensure `backend/.env` is configured, then from the repository root:

```bash
docker compose up -d --build
docker compose logs -f
```

- Frontend (Nginx serving Vite build and proxying `/api/` to `backend:3000`): `http://localhost:5173` (configurable via `FRONTEND_PORT`)
- Backend API: `http://localhost:3000` (configurable via `PORT`)

If running the initial seed against the containerized setup:

```bash
docker compose exec backend npm run seed
```

#### Optional Local Offline MongoDB Replica Set (`local-db` profile)

```bash
docker compose --profile local-db up -d mongodb
```

- When running the backend **on your host** (`npm run dev`), set:
  `MONGODB_URI=mongodb://127.0.0.1:27017/reachus_chatbot?replicaSet=rs0`
- When running the backend **inside Docker** alongside the `mongodb` service, set:
  `MONGODB_URI=mongodb://mongodb:27017/reachus_chatbot?replicaSet=rs0`

Stop containers while preserving volume `reachus_mongodb_data`:

```bash
docker compose --profile local-db down
```

---

## 5. Transactional Usage Accounting, Billing Rollover & Reset Behavior

### Pre-Flight Reservation & Settlement
1. **Model allowlist**: Requested `model` must match `CLAUDE_MODEL_CATALOG` (`claude-sonnet-4-20250514`, `claude-3-7-sonnet-20250219`, `claude-opus-4-20250514`, `claude-3-5-sonnet-20241022`, `claude-3-5-haiku-20241022`).
2. **ACID reservation**: Before calling Anthropic, `POST /api/chat/send` starts a MongoDB transaction, verifies user status/API access and global API toggle, clamps `max_tokens` to fit remaining user quota, global token pool, and USD budget cap, and atomically increments `reservedTokens` (on `TokenAllocation` and `GlobalBudget`) and `reservedCostUsd` (on `GlobalBudget`), creating a `RESERVED` `TokenUsageTransaction` with an idempotency key and TTL.
3. **Settlement**: After Anthropic responds, a second ACID transaction releases the reservation and records exact `input_tokens`, `output_tokens`, cache tokens, model-weighted USD cost, Anthropic request ID, `Conversation`, and `Message` documents.
4. **Failure release**: If Anthropic errors or times out before returning a response, the reservation is released (`status: 'RELEASED'`). Stale `RESERVED` rows past `expiresAt` are automatically expired and released. Usage for responses Anthropic already billed is never discarded.

### Billing-Period Rollover & Platform Reset
- **Billing Period Rollover** (`POST /api/admin/billing-period/rollover`): Changing `billingPeriod` without explicit rollover confirmation is rejected so spend totals from one cycle are never silently mixed into another. A rollover archives the closing cycle into `billing_cycle_snapshots`, resets current-period counters on `GlobalBudget` and `TokenAllocation` to `0` for the new period, and preserves `lifetime*` totals and `token_usage_transactions` history.
- **Individual Usage Reset** (`POST /api/admin/users/:id/reset-usage`): Resets that user's current-period quota usage to `0` while preserving their `lifetime*` totals, `GlobalBudget` spend, and `token_usage_transactions`.
- **Platform Data Reset** (`POST /api/admin/reset-platform-data` with `{ "confirmation": "RESET_PLATFORM_DATA" }`): Archives current period spend if non-zero into `billing_cycle_snapshots`, marks active `token_usage_transactions` with `archivedAt` (preserving billed financial records), removes non-admin users, conversations, messages, and notifications, resets current-period counters to `0`, and logs `PLATFORM_DATA_RESET` in `admin_audit_logs`.
- **Backups**: Use `mongodump` / MongoDB Atlas automated snapshots against your cluster before administrative resets.

---

## 6. API Contract Summary

All endpoints return `{ "success": true, "data": ... }` on success or `{ "success": false, "error": { "code", "message", "details?" } }` on failure.

### Health & Auth
- `GET /api/health` — Database & Anthropic configuration status
- `GET /api/auth/config` — Public `{ allowPublicRegistration }`
- `POST /api/auth/login` — `{ identifier, password }` -> `{ accessToken, tokenType, expiresIn, user }`
- `POST /api/auth/register` — Enabled only when `ALLOW_PUBLIC_REGISTRATION=true` (otherwise `404`)
- `GET /api/auth/me` — Authenticated user profile + allocation
- `POST /api/auth/change-password` — `{ currentPassword, newPassword }` -> rotates `tokenVersion` & returns fresh JWT

### Chat (`Authorization: Bearer <token>`, active account)
- `GET /api/chat/bootstrap` — Allowlisted models, `claudeConfigured`, `quota`, and user conversations with messages
- `POST /api/chat/send` — `{ conversationId?, prompt, model, idempotencyKey? }` (also accepts `Idempotency-Key` header)
- `GET /api/chat/conversations` — List user's active conversations (`?q=&includeMessages=`)
- `GET /api/chat/conversations/:id` — Get single conversation + messages
- `PATCH /api/chat/conversations/:id` — Update `{ title?, starred?, isArchived? }`
- `DELETE /api/chat/conversations/:id` — Soft-delete conversation (`deletedByUserAt`)
- `PATCH /api/chat/messages/:id/feedback` — `{ feedback: 'up' | 'down' | null }`

### Admin (`Authorization: Bearer <token>`, `role === 'ADMIN'`)
- `GET /api/admin/overview?range=today|7d|30d|cycle` — Platform KPIs, speedometer, budget, time-series, model breakdown, snapshots, user activity
- `GET /api/admin/users` / `POST /api/admin/users` — List or create `ADMIN` / `MEMBER` accounts
- `GET /api/admin/users/:id` / `PATCH /api/admin/users/:id` — Inspect or update status (`ACTIVE`/`INACTIVE`/`SUSPENDED`), `apiAccessEnabled`, `allocatedTokens`, `adminNotes`, `role`
- `POST /api/admin/users/:id/reset-usage` — Reset current-period usage for one user
- `POST /api/admin/limits/bulk` — `{ userIds, operation: 'assign'|'increase'|'decrease'|'reset_usage', amount?, reason? }`
- `PATCH /api/admin/platform-budget` — Update `monthlyBudgetUsd`, `totalBudgetTokens`, `defaultUserAllowance`, `maxIndividualAllowance`, `globalApiEnabled`, `alertThresholds`
- `POST /api/admin/billing-period/rollover` — `{ nextBillingPeriod, reason?, resetUserUsage?, confirmResetCurrentPeriod? }`
- `GET /api/admin/users/:id/conversations` & `GET /api/admin/conversations/:id` — Conversation inspection
- `GET /api/admin/notifications`, `PATCH /api/admin/notifications/:id`, `POST /api/admin/notifications/mark-all-read`
- `GET /api/admin/audit-log` — Administrative audit trail
- `POST /api/admin/reset-platform-data` — `{ confirmation: "RESET_PLATFORM_DATA" }`

---

## 7. Automated Tests & Build Verification

```bash
# Backend unit tests (no live database required)
cd backend
npm run test:unit

# Backend MongoDB integration tests (requires live replica-set MONGODB_URI in backend/.env)
npm run test:integration

# Full backend test suite
npm test

# Frontend TypeScript check & production build
cd ../frontend
npm run build
```
