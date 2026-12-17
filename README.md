# ReachUs Claude AI Chatbot Management System — Backend

Centralized backend for multi-user Anthropic Claude access, hybrid token allocation (global budget + individual user allocations), actual API expenditure tracking, conversation/search history, and admin/member dashboards using **MongoDB Atlas** and **Mongoose**.

## Prerequisites

- **Node.js** `v20+` (verified on `v24.22.1`)
- **MongoDB Atlas** cluster (M0 Free Tier or higher — replica set enabled by default for multi-document ACID transactions)
- *(Optional)* **Docker Desktop** / Docker Compose v2 for running the containerized backend or an optional local replica-set MongoDB container

---

## 1. MongoDB Atlas Setup

1. Sign in to [MongoDB Atlas](https://cloud.mongodb.com/) and create a project & cluster (M0 Free Tier works for development and testing).
2. Under **Security → Database Access**, create a database user with `readWrite` privileges on the `reachus_chatbot` database (store the username and password securely).
3. Under **Security → Network Access**, add your current IP address (or trusted deployment IP range).
4. Click **Connect → Drivers (Node.js)** and copy your `mongodb+srv://` connection string.
5. Paste the connection string into `backend/.env` as `MONGODB_URI`, including the database name `/reachus_chatbot`:
   ```dotenv
   MONGODB_URI="mongodb+srv://<username>:<password>@<cluster-url>/reachus_chatbot?retryWrites=true&w=majority&appName=reachus-chatbot"
   ```
   > Never commit `backend/.env` or expose database credentials in logs, docs, or frontend code.

---

## 2. Environment Configuration

Review `backend/.env.example` and configure `backend/.env`:

- `MONGODB_URI`: MongoDB Atlas connection string (`mongodb+srv://...` or replica-set `mongodb://...`).
- `JWT_SECRET`: Strong random secret (at least 32 characters in production).
- `ANTHROPIC_API_KEY`: Backend-only Anthropic API key (never exposed to the frontend).
- `CLAUDE_MODEL` / `CLAUDE_MAX_TOKENS` / `CLAUDE_SYSTEM_PROMPT`: Server-enforced Claude defaults.
- `SEED_ADMIN_*` and `INITIAL_GLOBAL_TOKEN_BUDGET`: Used once by `npm run seed` to bootstrap the initial Admin account and global budget.

---

## 3. Database Initialization & Admin Seed

MongoDB collections and indexes are initialized automatically by Mongoose, and the seed script ensures all indexes exist and atomically creates the singleton `GlobalBudget` and initial `ADMIN` user inside a transaction.

From `backend/`:

```bash
npm run seed
```

Verify the connection and seed by starting the server and checking `GET /api/health`:

```bash
npm run dev
curl http://localhost:3000/api/health
```

---

## 4. Docker Compose Usage

### Run Backend Container Connected to MongoDB Atlas
Ensure `MONGODB_URI` in `backend/.env` points to your MongoDB Atlas cluster, then from the repository root:

```bash
docker compose up -d --build
docker compose logs -f backend
```

Stop containers:
```bash
docker compose down
```

### Optional Local Offline MongoDB Replica Set (`local-db` profile)
If you want a local Docker MongoDB single-node replica set (`rs0`) instead of Atlas during offline development:

```bash
docker compose --profile local-db up -d mongodb
```
Set `MONGODB_URI="mongodb://127.0.0.1:27017/reachus_chatbot?replicaSet=rs0"` in `backend/.env`, then run:

```bash
cd backend
npm run seed
npm run dev
```

Stop the local container while preserving persistent volume `reachus_mongodb_data`:
```bash
docker compose --profile local-db down
```

---

## 5. Running Automated Tests

From `backend/`:

```bash
# Run unit tests (no database required)
npm run test:unit

# Run MongoDB integration tests (requires a live MONGODB_URI in backend/.env)
npm run test:integration

# Run full test suite
npm test
```
