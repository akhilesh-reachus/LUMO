import http from 'node:http';
import crypto from 'node:crypto';
import { URL } from 'node:url';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from './auth.ts';
import { callClaudeMessagesAPI, isClaudeLiveConfigured } from './claudeClient.ts';
import { CLAUDE_MODELS, calculateClaudeCostUSD } from './claudePricing.ts';
import { getDb } from './db.ts';

const PORT = Number(process.env.PORT || 3001);

interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  status: 'active' | 'inactive' | 'suspended';
  api_access_enabled: number;
}

// In-memory sliding window rate limiter: max 30 requests / 60s per key
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const existing = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (existing.length >= maxRequests) {
    rateBuckets.set(key, existing);
    return false;
  }
  existing.push(now);
  rateBuckets.set(key, existing);
  return true;
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1_000_000) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {} as T;
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
}

function getAuthUser(req: http.IncomingMessage): AuthenticatedUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const session = verifySessionToken(token);
  if (!session) return null;

  const db = getDb();
  const row = db
    .prepare(
      'SELECT id, name, email, role, status, api_access_enabled FROM users WHERE id = ?'
    )
    .get(session.userId) as AuthenticatedUser | undefined;

  return row ?? null;
}

function insertNotification(params: {
  type: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  userId?: string | null;
}): void {
  const db = getDb();
  // Avoid duplicate identical notifications within 5 minutes
  const recent = db
    .prepare(
      `SELECT id FROM notifications WHERE type = ? AND COALESCE(user_id, '') = COALESCE(?, '') AND dismissed = 0 AND created_at > ?`
    )
    .get(params.type, params.userId ?? null, new Date(Date.now() - 300_000).toISOString());
  if (recent) return;

  db.prepare(
    `INSERT INTO notifications (id, type, severity, title, message, user_id, is_read, dismissed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)`
  ).run(
    `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    params.type,
    params.severity,
    params.title,
    params.message,
    params.userId ?? null,
    new Date().toISOString()
  );
}

function logAudit(params: {
  adminId: string;
  adminName: string;
  action: string;
  targetUserId?: string | null;
  targetUserName?: string | null;
  previousValue: string;
  newValue: string;
  details?: string;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO admin_audit_log (id, admin_id, admin_name, action, target_user_id, target_user_name, previous_value, new_value, details, timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    params.adminId,
    params.adminName,
    params.action,
    params.targetUserId ?? null,
    params.targetUserName ?? null,
    params.previousValue,
    params.newValue,
    params.details ?? '',
    new Date().toISOString()
  );
}

function evaluateUsageThresholds(userId: string): void {
  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT u.name, u.email, uu.total_tokens, ul.token_limit, ul.warning_thresholds
       FROM users u
       JOIN user_usage uu ON uu.user_id = u.id
       JOIN user_limits ul ON ul.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        name: string;
        email: string;
        total_tokens: number;
        token_limit: number;
        warning_thresholds: string;
      }
    | undefined;

  if (userRow && userRow.token_limit > 0) {
    const pct = (userRow.total_tokens / userRow.token_limit) * 100;
    const thresholds = JSON.parse(userRow.warning_thresholds || '[50,75,90,100]') as number[];
    const sorted = [...thresholds].sort((a, b) => b - a);
    const crossed = sorted.find((t) => pct >= t);
    if (crossed) {
      insertNotification({
        type: `user_${crossed}`,
        severity: crossed >= 90 ? 'critical' : crossed >= 75 ? 'warning' : 'info',
        title:
          crossed >= 100
            ? `User Reached 100% Token Limit`
            : `User Crossed ${crossed}% Token Threshold`,
        message: `${userRow.name} (${userRow.email}) has used ${userRow.total_tokens.toLocaleString()} / ${userRow.token_limit.toLocaleString()} tokens (${pct.toFixed(1)}%).`,
        userId,
      });
    }
  }

  const budget = db.prepare('SELECT * FROM platform_budget WHERE id = 1').get() as {
    monthly_budget_usd: number;
    actual_spend_usd: number;
    alert_thresholds: string;
  };
  if (budget && budget.monthly_budget_usd > 0) {
    const budgetPct = (budget.actual_spend_usd / budget.monthly_budget_usd) * 100;
    const bThresholds = JSON.parse(budget.alert_thresholds || '[50,75,90,100]') as number[];
    const crossedBudget = [...bThresholds].sort((a, b) => b - a).find((t) => budgetPct >= t);
    if (crossedBudget) {
      insertNotification({
        type: crossedBudget >= 100 ? 'budget_exhausted' : `budget_${crossedBudget}`,
        severity: crossedBudget >= 90 ? 'critical' : crossedBudget >= 75 ? 'warning' : 'info',
        title:
          crossedBudget >= 100
            ? 'Platform Claude API Budget Exhausted'
            : `Platform Budget Reached ${crossedBudget}%`,
        message: `Actual Claude expenditure is $${budget.actual_spend_usd.toFixed(
          2
        )} of $${budget.monthly_budget_usd.toFixed(2)} (${budgetPct.toFixed(1)}%).`,
      });
    }
  }
}

function getAllUsersEnriched() {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        u.id, u.name, u.email, u.role, u.status, u.api_access_enabled, u.admin_notes, u.created_at, u.last_active_at,
        uu.input_tokens, uu.output_tokens, uu.total_tokens, uu.total_cost_usd, uu.billing_period,
        ul.token_limit, ul.warning_thresholds, ul.is_enabled as limit_enabled,
        (SELECT COUNT(*) FROM conversations c WHERE c.user_id = u.id) as conversation_count,
        (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.user_id = u.id) as message_count
      FROM users u
      JOIN user_usage uu ON uu.user_id = u.id
      JOIN user_limits ul ON ul.user_id = u.id
      ORDER BY uu.total_tokens DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const used = Number(r.total_tokens ?? 0);
    const limit = Math.max(0, Number(r.token_limit ?? 0));
    const remaining = Math.max(0, limit - used);
    const usagePercentage = limit > 0 ? Math.min(100, Number(((used / limit) * 100).toFixed(1))) : used > 0 ? 100 : 0;
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      status: r.status,
      apiAccessEnabled: Boolean(r.api_access_enabled),
      adminNotes: r.admin_notes,
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at,
      inputTokens: Number(r.input_tokens ?? 0),
      outputTokens: Number(r.output_tokens ?? 0),
      totalTokens: used,
      totalCostUSD: Number(r.total_cost_usd ?? 0),
      billingPeriod: r.billing_period,
      tokenLimit: limit,
      remainingTokens: remaining,
      usagePercentage,
      limitEnabled: Boolean(r.limit_enabled),
      conversationCount: Number(r.conversation_count ?? 0),
      messageCount: Number(r.message_count ?? 0),
    };
  });
}

function buildUsageTimeSeries(range: string, monthlyBudgetUSD: number) {
  const db = getDb();
  const now = new Date();
  let startDate: Date;
  let bucketMode: 'hour' | 'day' = 'day';

  if (range === 'today') {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    bucketMode = 'hour';
  } else if (range === '7d') {
    startDate = new Date(now.getTime() - 6 * 86_400_000);
    startDate.setHours(0, 0, 0, 0);
  } else if (range === '30d') {
    startDate = new Date(now.getTime() - 29 * 86_400_000);
    startDate.setHours(0, 0, 0, 0);
  } else {
    // cycle: current month
    startDate = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const msgs = db
    .prepare(
      `SELECT input_tokens, output_tokens, cost_usd, created_at
       FROM messages
       WHERE created_at >= ?
       ORDER BY created_at ASC`
    )
    .all(startDate.toISOString()) as Array<{
    input_tokens: number;
    output_tokens: number;
    cost_usd: number;
    created_at: string;
  }>;

  const buckets = new Map<
    string,
    { label: string; inputTokens: number; outputTokens: number; totalTokens: number; costUSD: number }
  >();

  if (bucketMode === 'hour') {
    const hourMarks = [0, 4, 8, 12, 16, 20];
    for (const h of hourMarks) {
      const key = String(h).padStart(2, '0');
      buckets.set(key, {
        label: `${key}:00`,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUSD: 0,
      });
    }
    for (const m of msgs) {
      const h = new Date(m.created_at).getHours();
      const slot = Math.floor(h / 4) * 4;
      const key = String(slot).padStart(2, '0');
      const b = buckets.get(key);
      if (b) {
        b.inputTokens += m.input_tokens;
        b.outputTokens += m.output_tokens;
        b.totalTokens += m.input_tokens + m.output_tokens;
        b.costUSD = Number((b.costUSD + m.cost_usd).toFixed(4));
      }
    }
  } else {
    const dayCount = Math.max(
      1,
      Math.min(31, Math.ceil((now.getTime() - startDate.getTime()) / 86_400_000) + 1)
    );
    for (let i = 0; i < dayCount; i++) {
      const d = new Date(startDate.getTime() + i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      buckets.set(key, { label, inputTokens: 0, outputTokens: 0, totalTokens: 0, costUSD: 0 });
    }
    for (const m of msgs) {
      const key = m.created_at.slice(0, 10);
      const b = buckets.get(key);
      if (b) {
        b.inputTokens += m.input_tokens;
        b.outputTokens += m.output_tokens;
        b.totalTokens += m.input_tokens + m.output_tokens;
        b.costUSD = Number((b.costUSD + m.cost_usd).toFixed(4));
      }
    }
  }

  let runningCost = 0;
  return Array.from(buckets.values()).map((b) => {
    runningCost = Number((runningCost + b.costUSD).toFixed(4));
    return {
      ...b,
      remainingBudgetUSD: Math.max(0, Number((monthlyBudgetUSD - runningCost).toFixed(2))),
    };
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    const db = getDb();

    // ---------------- HEALTH & AUTH ----------------
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        claudeMode: isClaudeLiveConfigured() ? 'live' : 'mock',
        models: CLAUDE_MODELS,
      });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      const email = (body.email || '').trim().toLowerCase();
      const user = db
        .prepare('SELECT * FROM users WHERE lower(email) = ?')
        .get(email) as
        | {
            id: string;
            name: string;
            email: string;
            password_hash: string;
            role: 'admin' | 'user';
            status: 'active' | 'inactive' | 'suspended';
            api_access_enabled: number;
          }
        | undefined;

      if (!user || !body.password || !verifyPassword(body.password, user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }

      if (user.status === 'suspended') {
        insertNotification({
          type: 'suspended_access',
          severity: 'critical',
          title: 'Suspended Account Access Attempt',
          message: `Suspended user ${user.name} (${user.email}) attempted to sign in to LUMO.`,
          userId: user.id,
        });
        return sendJson(res, 403, {
          error: 'Account suspended by administrator. Access denied.',
        });
      }

      const token = signSessionToken({ userId: user.id, role: user.role });
      db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        user.id
      );

      return sendJson(res, 200, {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          apiAccessEnabled: Boolean(user.api_access_enabled),
        },
      });
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readJsonBody<{ name?: string; email?: string; password?: string }>(req);
      const name = (body.name || '').trim();
      const email = (body.email || '').trim().toLowerCase();
      const password = body.password || '';

      if (name.length < 2) {
        return sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
      }

      const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
      if (existing) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }

      const nowIso = new Date().toISOString();
      const newUserId = `usr-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
      const passwordHash = hashPassword(password);

      const budget = db
        .prepare('SELECT default_user_allowance, billing_period, alert_thresholds FROM platform_budget WHERE id = 1')
        .get() as {
        default_user_allowance: number;
        billing_period: string;
        alert_thresholds: string;
      };

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO users (id, name, email, password_hash, role, status, api_access_enabled, admin_notes, created_at, last_active_at)
           VALUES (?, ?, ?, ?, 'user', 'active', 1, 'Self-registered account.', ?, ?)`
        ).run(newUserId, name, email, passwordHash, nowIso, nowIso);

        db.prepare(
          `INSERT INTO user_usage (user_id, input_tokens, output_tokens, total_tokens, total_cost_usd, billing_period)
           VALUES (?, 0, 0, 0, 0, ?)`
        ).run(newUserId, budget.billing_period);

        db.prepare(
          `INSERT INTO user_limits (user_id, token_limit, warning_thresholds, is_enabled, updated_at)
           VALUES (?, ?, ?, 1, ?)`
        ).run(newUserId, budget.default_user_allowance, budget.alert_thresholds, nowIso);

        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        throw txErr;
      }

      insertNotification({
        type: 'user_registered',
        severity: 'info',
        title: 'New Chatbot User Registered',
        message: `${name} (${email}) created an account with ${budget.default_user_allowance.toLocaleString()} default token allowance.`,
        userId: newUserId,
      });

      const token = signSessionToken({ userId: newUserId, role: 'user' });
      return sendJson(res, 201, {
        token,
        user: {
          id: newUserId,
          name,
          email,
          role: 'user',
          status: 'active',
          apiAccessEnabled: true,
        },
      });
    }

    // Require auth for all remaining /api routes
    const currentUser = getAuthUser(req);
    if (!currentUser) {
      return sendJson(res, 401, { error: 'Authentication required.' });
    }

    // Rate limiting per authenticated user
    if (!checkRateLimit(currentUser.id, 60, 60_000)) {
      return sendJson(res, 429, { error: 'Rate limit exceeded. Slow down requests.' });
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      return sendJson(res, 200, {
        user: {
          id: currentUser.id,
          name: currentUser.name,
          email: currentUser.email,
          role: currentUser.role,
          status: currentUser.status,
          apiAccessEnabled: Boolean(currentUser.api_access_enabled),
        },
      });
    }

    // ---------------- NORMAL USER CHATBOT ROUTES ----------------
    if (pathname === '/api/chat/bootstrap' && req.method === 'GET') {
      const usage = db
        .prepare('SELECT * FROM user_usage WHERE user_id = ?')
        .get(currentUser.id) as {
        input_tokens: number;
        output_tokens: number;
        total_tokens: number;
        total_cost_usd: number;
        billing_period: string;
      };
      const limit = db
        .prepare('SELECT * FROM user_limits WHERE user_id = ?')
        .get(currentUser.id) as {
        token_limit: number;
        warning_thresholds: string;
        is_enabled: number;
      };
      const budget = db.prepare('SELECT * FROM platform_budget WHERE id = 1').get() as {
        monthly_budget_usd: number;
        actual_spend_usd: number;
        global_api_enabled: number;
      };

      const conversations = db
        .prepare(
          'SELECT id, title, starred, model, created_at, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC'
        )
        .all(currentUser.id) as Array<{
        id: string;
        title: string;
        starred: number;
        model: string;
        created_at: string;
        updated_at: string;
      }>;

      const convWithMsgs = conversations.map((c) => {
        const msgs = db
          .prepare(
            'SELECT id, role, content, input_tokens, output_tokens, model, feedback, is_mock, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC'
          )
          .all(c.id);
        return {
          id: c.id,
          title: c.title,
          starred: Boolean(c.starred),
          model: c.model,
          createdAt: c.created_at,
          updatedAt: c.updated_at,
          messages: msgs.map((m: Record<string, unknown>) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            inputTokens: Number(m.input_tokens ?? 0),
            outputTokens: Number(m.output_tokens ?? 0),
            model: m.model,
            feedback: m.feedback ?? null,
            isMock: Boolean(m.is_mock),
            createdAt: m.created_at,
          })),
        };
      });

      const remainingTokens = Math.max(0, limit.token_limit - usage.total_tokens);
      const usagePercentage =
        limit.token_limit > 0
          ? Math.min(100, Number(((usage.total_tokens / limit.token_limit) * 100).toFixed(1)))
          : 100;

      return sendJson(res, 200, {
        models: CLAUDE_MODELS,
        claudeMode: isClaudeLiveConfigured() ? 'live' : 'mock',
        quota: {
          tokenLimit: limit.token_limit,
          inputTokens: usage.input_tokens,
          outputTokens: usage.output_tokens,
          totalTokens: usage.total_tokens,
          remainingTokens,
          usagePercentage,
          isEnabled: Boolean(limit.is_enabled),
          globalApiEnabled: Boolean(budget.global_api_enabled),
          platformBudgetExhausted: budget.actual_spend_usd >= budget.monthly_budget_usd,
        },
        conversations: convWithMsgs,
      });
    }

    if (pathname === '/api/chat/send' && req.method === 'POST') {
      const body = await readJsonBody<{
        conversationId?: string | null;
        prompt?: string;
        model?: string;
      }>(req);

      const prompt = (body.prompt || '').trim();
      const modelId = body.model || CLAUDE_MODELS[0].id;
      if (!prompt) {
        return sendJson(res, 400, { error: 'Prompt cannot be empty.' });
      }

      if (currentUser.status === 'suspended') {
        insertNotification({
          type: 'suspended_access',
          severity: 'critical',
          title: 'Suspended Account Chatbot Attempt',
          message: `Suspended user ${currentUser.name} attempted to send a prompt.`,
          userId: currentUser.id,
        });
        return sendJson(res, 403, { error: 'Account is suspended.' });
      }

      if (!currentUser.api_access_enabled) {
        return sendJson(res, 403, { error: 'API access has been disabled for your account.' });
      }

      // Pre-flight validation inside atomic read/check
      const limitRow = db
        .prepare('SELECT token_limit, is_enabled FROM user_limits WHERE user_id = ?')
        .get(currentUser.id) as { token_limit: number; is_enabled: number };
      const usageRow = db
        .prepare('SELECT total_tokens FROM user_usage WHERE user_id = ?')
        .get(currentUser.id) as { total_tokens: number };
      const budgetRow = db
        .prepare('SELECT monthly_budget_usd, actual_spend_usd, global_api_enabled FROM platform_budget WHERE id = 1')
        .get() as { monthly_budget_usd: number; actual_spend_usd: number; global_api_enabled: number };

      if (!budgetRow.global_api_enabled) {
        return sendJson(res, 503, { error: 'Platform API access is temporarily paused by administrator.' });
      }
      if (!limitRow.is_enabled) {
        return sendJson(res, 403, { error: 'Token quota disabled for this account.' });
      }
      if (limitRow.token_limit <= 0 || usageRow.total_tokens >= limitRow.token_limit) {
        return sendJson(res, 429, {
          error: `User token limit reached (${usageRow.total_tokens.toLocaleString()} / ${limitRow.token_limit.toLocaleString()}). Contact administrator.`,
        });
      }
      if (budgetRow.actual_spend_usd >= budgetRow.monthly_budget_usd) {
        insertNotification({
          type: 'budget_exhausted',
          severity: 'critical',
          title: 'Platform Budget Exhausted — Request Blocked',
          message: `Blocked prompt from ${currentUser.name}: $${budgetRow.actual_spend_usd.toFixed(2)} / $${budgetRow.monthly_budget_usd.toFixed(2)} budget reached.`,
          userId: currentUser.id,
        });
        return sendJson(res, 402, {
          error: 'Platform monthly Claude API budget has been exhausted. Requests are paused until admin increases the budget.',
        });
      }

      // Load conversation history strictly owned by currentUser
      let conversationId = body.conversationId || null;
      let priorMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
      if (conversationId) {
        const owned = db
          .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
          .get(conversationId, currentUser.id);
        if (!owned) {
          return sendJson(res, 403, { error: 'Conversation not found or access denied.' });
        }
        priorMessages = db
          .prepare(
            "SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user', 'assistant') ORDER BY created_at ASC LIMIT 20"
          )
          .all(conversationId) as Array<{ role: 'user' | 'assistant'; content: string }>;
      }

      // Dispatch to Anthropic Claude API (or explicit mock fallback)
      let apiResult;
      try {
        apiResult = await callClaudeMessagesAPI({
          model: modelId,
          messages: [...priorMessages, { role: 'user', content: prompt }],
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Claude API failure';
        insertNotification({
          type: 'api_failure',
          severity: 'critical',
          title: 'Claude API Request Failed',
          message: `Request for ${currentUser.name} failed: ${message}`,
          userId: currentUser.id,
        });
        return sendJson(res, 502, { error: message });
      }

      const cost = calculateClaudeCostUSD({
        modelId: apiResult.model,
        inputTokens: apiResult.inputTokens,
        outputTokens: apiResult.outputTokens,
        cacheCreationTokens: apiResult.cacheCreationTokens,
        cacheReadTokens: apiResult.cacheReadTokens,
      });

      const nowIso = new Date().toISOString();
      const userMsgId = `msg-u-${Date.now()}`;
      const aiMsgId = `msg-a-${Date.now() + 1}`;
      let createdNewConv = false;

      // Atomic commit of conversation, messages, user_usage, and platform_budget
      db.exec('BEGIN IMMEDIATE');
      try {
        // Re-check atomic invariants inside transaction to prevent concurrent overspend
        const freshBudget = db
          .prepare('SELECT monthly_budget_usd, actual_spend_usd FROM platform_budget WHERE id = 1')
          .get() as { monthly_budget_usd: number; actual_spend_usd: number };
        const freshUsage = db
          .prepare('SELECT total_tokens FROM user_usage WHERE user_id = ?')
          .get(currentUser.id) as { total_tokens: number };
        const freshLimit = db
          .prepare('SELECT token_limit FROM user_limits WHERE user_id = ?')
          .get(currentUser.id) as { token_limit: number };

        if (freshBudget.actual_spend_usd >= freshBudget.monthly_budget_usd) {
          throw new Error('CONCURRENT_BUDGET_EXHAUSTED');
        }
        if (freshUsage.total_tokens >= freshLimit.token_limit) {
          throw new Error('CONCURRENT_USER_LIMIT_EXHAUSTED');
        }

        if (!conversationId) {
          conversationId = `conv-${Date.now()}`;
          createdNewConv = true;
          const title = prompt.replace(/\s+/g, ' ').slice(0, 52) + (prompt.length > 52 ? '…' : '');
          db.prepare(
            'INSERT INTO conversations (id, user_id, title, starred, model, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?)'
          ).run(conversationId, currentUser.id, title, apiResult.model, nowIso, nowIso);
        } else {
          db.prepare('UPDATE conversations SET updated_at = ?, model = ? WHERE id = ?').run(
            nowIso,
            apiResult.model,
            conversationId
          );
        }

        db.prepare(
          `INSERT INTO messages (id, conversation_id, role, content, input_tokens, output_tokens, cache_creation_tokens, cache_read_tokens, cost_usd, model, is_mock, created_at)
           VALUES (?, ?, 'user', ?, ?, 0, 0, 0, 0, ?, ?, ?)`
        ).run(
          userMsgId,
          conversationId,
          prompt,
          apiResult.inputTokens,
          apiResult.model,
          apiResult.isMock ? 1 : 0,
          nowIso
        );

        db.prepare(
          `INSERT INTO messages (id, conversation_id, role, content, input_tokens, output_tokens, cache_creation_tokens, cache_read_tokens, cost_usd, model, is_mock, created_at)
           VALUES (?, ?, 'assistant', ?, 0, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          aiMsgId,
          conversationId,
          apiResult.content,
          apiResult.outputTokens,
          apiResult.cacheCreationTokens,
          apiResult.cacheReadTokens,
          cost.totalCostUSD,
          apiResult.model,
          apiResult.isMock ? 1 : 0,
          new Date(Date.now() + 5).toISOString()
        );

        const totalDelta = apiResult.inputTokens + apiResult.outputTokens;
        db.prepare(
          `UPDATE user_usage
           SET input_tokens = input_tokens + ?,
               output_tokens = output_tokens + ?,
               total_tokens = total_tokens + ?,
               total_cost_usd = ROUND(total_cost_usd + ?, 6)
           WHERE user_id = ?`
        ).run(apiResult.inputTokens, apiResult.outputTokens, totalDelta, cost.totalCostUSD, currentUser.id);

        db.prepare(
          `UPDATE platform_budget
           SET actual_spend_usd = ROUND(actual_spend_usd + ?, 6),
               updated_at = ?
           WHERE id = 1`
        ).run(cost.totalCostUSD, nowIso);

        db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(nowIso, currentUser.id);
        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        const msg = txErr instanceof Error ? txErr.message : 'Transaction failed';
        if (msg === 'CONCURRENT_BUDGET_EXHAUSTED') {
          return sendJson(res, 402, { error: 'Platform budget exhausted by concurrent request.' });
        }
        if (msg === 'CONCURRENT_USER_LIMIT_EXHAUSTED') {
          return sendJson(res, 429, { error: 'User token quota reached by concurrent request.' });
        }
        throw txErr;
      }

      evaluateUsageThresholds(currentUser.id);

      return sendJson(res, 200, {
        conversationId,
        createdNewConv,
        userMessage: {
          id: userMsgId,
          role: 'user',
          content: prompt,
          inputTokens: apiResult.inputTokens,
          outputTokens: 0,
          model: apiResult.model,
          isMock: apiResult.isMock,
          createdAt: nowIso,
        },
        assistantMessage: {
          id: aiMsgId,
          role: 'assistant',
          content: apiResult.content,
          inputTokens: 0,
          outputTokens: apiResult.outputTokens,
          model: apiResult.model,
          costUSD: cost.totalCostUSD,
          isMock: apiResult.isMock,
          createdAt: new Date(Date.now() + 5).toISOString(),
        },
      });
    }

    const convMatch = pathname.match(/^\/api\/chat\/conversations\/([^/]+)$/);
    if (convMatch) {
      const convId = convMatch[1];
      const owned = db
        .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
        .get(convId, currentUser.id);
      if (!owned) {
        return sendJson(res, 404, { error: 'Conversation not found.' });
      }
      if (req.method === 'PATCH') {
        const body = await readJsonBody<{ title?: string; starred?: boolean }>(req);
        if (typeof body.title === 'string' && body.title.trim()) {
          db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(
            body.title.trim(),
            convId
          );
        }
        if (typeof body.starred === 'boolean') {
          db.prepare('UPDATE conversations SET starred = ? WHERE id = ?').run(
            body.starred ? 1 : 0,
            convId
          );
        }
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === 'DELETE') {
        db.prepare('DELETE FROM conversations WHERE id = ?').run(convId);
        return sendJson(res, 200, { ok: true });
      }
    }

    const fbMatch = pathname.match(/^\/api\/chat\/messages\/([^/]+)\/feedback$/);
    if (fbMatch && req.method === 'PATCH') {
      const msgId = fbMatch[1];
      const body = await readJsonBody<{ feedback: 'up' | 'down' | null }>(req);
      const ownedMsg = db
        .prepare(
          `SELECT m.id FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = ? AND c.user_id = ?`
        )
        .get(msgId, currentUser.id);
      if (!ownedMsg) {
        return sendJson(res, 404, { error: 'Message not found.' });
      }
      db.prepare('UPDATE messages SET feedback = ? WHERE id = ?').run(body.feedback ?? null, msgId);
      return sendJson(res, 200, { ok: true });
    }

    // ---------------- ADMIN-ONLY ROUTES (STRICT RBAC) ----------------
    if (pathname.startsWith('/api/admin')) {
      if (currentUser.role !== 'admin') {
        return sendJson(res, 403, { error: 'Administrator privileges required.' });
      }

      // 1. Admin Overview & Analytics
      if (pathname === '/api/admin/overview' && req.method === 'GET') {
        const range = parsedUrl.searchParams.get('range') || '30d';
        const users = getAllUsersEnriched();
        const budget = db.prepare('SELECT * FROM platform_budget WHERE id = 1').get() as {
          monthly_budget_usd: number;
          actual_spend_usd: number;
          token_allocation: number;
          default_user_allowance: number;
          max_individual_allowance: number;
          global_api_enabled: number;
          billing_period: string;
          alert_thresholds: string;
        };

        const totals = users.reduce(
          (acc, u) => {
            acc.totalUsers += 1;
            if (u.status === 'active') acc.activeUsers += 1;
            acc.totalConversations += u.conversationCount;
            acc.totalMessages += u.messageCount;
            acc.totalInputTokens += u.inputTokens;
            acc.totalOutputTokens += u.outputTokens;
            acc.totalTokensConsumed += u.totalTokens;
            acc.combinedUserAllocations += u.tokenLimit;
            if (u.usagePercentage >= 75 && u.usagePercentage < 100) acc.usersApproachingLimit += 1;
            if (u.usagePercentage >= 100) acc.usersExceededLimit += 1;
            return acc;
          },
          {
            totalUsers: 0,
            activeUsers: 0,
            totalConversations: 0,
            totalMessages: 0,
            totalInputTokens: 0,
            totalOutputTokens: 0,
            totalTokensConsumed: 0,
            combinedUserAllocations: 0,
            usersApproachingLimit: 0,
            usersExceededLimit: 0,
          }
        );

        const allocatedPlatformTokens = Math.max(0, budget.token_allocation);
        const remainingPlatformTokens = Math.max(0, allocatedPlatformTokens - totals.totalTokensConsumed);
        const platformTokenUsagePct =
          allocatedPlatformTokens > 0
            ? Math.min(100, Number(((totals.totalTokensConsumed / allocatedPlatformTokens) * 100).toFixed(1)))
            : 100;

        const remainingBudgetUSD = Math.max(
          0,
          Number((budget.monthly_budget_usd - budget.actual_spend_usd).toFixed(2))
        );
        const budgetUsagePct =
          budget.monthly_budget_usd > 0
            ? Math.min(100, Number(((budget.actual_spend_usd / budget.monthly_budget_usd) * 100).toFixed(1)))
            : 100;

        // Model-wise expenditure breakdown
        const modelRows = db
          .prepare(
            `SELECT model,
                    SUM(input_tokens) as input_tokens,
                    SUM(output_tokens) as output_tokens,
                    SUM(cost_usd) as cost_usd,
                    COUNT(*) as message_count
             FROM messages
             GROUP BY model
             ORDER BY cost_usd DESC`
          )
          .all() as Array<{
          model: string;
          input_tokens: number;
          output_tokens: number;
          cost_usd: number;
          message_count: number;
        }>;

        const modelBreakdown = modelRows.map((mr) => {
          const modelMeta = CLAUDE_MODELS.find((m) => m.id === mr.model);
          const costBreakdown = calculateClaudeCostUSD({
            modelId: mr.model,
            inputTokens: Number(mr.input_tokens ?? 0),
            outputTokens: Number(mr.output_tokens ?? 0),
          });
          return {
            modelId: mr.model,
            label: modelMeta?.label || mr.model,
            inputTokens: Number(mr.input_tokens ?? 0),
            outputTokens: Number(mr.output_tokens ?? 0),
            totalTokens: Number(mr.input_tokens ?? 0) + Number(mr.output_tokens ?? 0),
            inputCostUSD: costBreakdown.inputCostUSD,
            outputCostUSD: costBreakdown.outputCostUSD,
            totalCostUSD: Number(mr.cost_usd ?? 0),
            messageCount: Number(mr.message_count ?? 0),
          };
        });

        const totalInputCostUSD = Number(
          modelBreakdown.reduce((s, m) => s + m.inputCostUSD, 0).toFixed(4)
        );
        const totalOutputCostUSD = Number(
          modelBreakdown.reduce((s, m) => s + m.outputCostUSD, 0).toFixed(4)
        );

        const timeSeries = buildUsageTimeSeries(range, budget.monthly_budget_usd);

        return sendJson(res, 200, {
          claudeMode: isClaudeLiveConfigured() ? 'live' : 'mock',
          stats: totals,
          speedometer: {
            usedTokens: totals.totalTokensConsumed,
            allocatedTokens: allocatedPlatformTokens,
            remainingTokens: remainingPlatformTokens,
            usagePercentage: platformTokenUsagePct,
          },
          budget: {
            monthlyBudgetUSD: budget.monthly_budget_usd,
            actualSpendUSD: Number(budget.actual_spend_usd.toFixed(2)),
            remainingBudgetUSD,
            percentageConsumed: budgetUsagePct,
            billingPeriod: budget.billing_period,
            tokenAllocation: budget.token_allocation,
            defaultUserAllowance: budget.default_user_allowance,
            maxIndividualAllowance: budget.max_individual_allowance,
            globalApiEnabled: Boolean(budget.global_api_enabled),
            alertThresholds: JSON.parse(budget.alert_thresholds || '[50,75,90,100]'),
            inputCostUSD: totalInputCostUSD,
            outputCostUSD: totalOutputCostUSD,
            overAllocatedCapacity: totals.combinedUserAllocations > budget.token_allocation,
            combinedUserAllocations: totals.combinedUserAllocations,
          },
          timeSeries,
          modelBreakdown,
          activity: {
            mostActive: [...users]
              .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime())
              .slice(0, 5),
            highestConsumers: [...users].sort((a, b) => b.totalTokens - a.totalTokens).slice(0, 5),
            recentlyRegistered: [...users]
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
              .slice(0, 5),
            approachingLimit: users
              .filter((u) => u.usagePercentage >= 75 && u.usagePercentage < 100)
              .sort((a, b) => b.usagePercentage - a.usagePercentage),
            exceedingLimit: users
              .filter((u) => u.usagePercentage >= 100)
              .sort((a, b) => b.totalTokens - a.totalTokens),
          },
        });
      }

      // 2. Users List & Admin User Provisioning
      if (pathname === '/api/admin/users' && req.method === 'GET') {
        return sendJson(res, 200, { users: getAllUsersEnriched() });
      }

      if (pathname === '/api/admin/users' && req.method === 'POST') {
        const body = await readJsonBody<{
          name?: string;
          email?: string;
          password?: string;
          role?: 'admin' | 'user';
          tokenLimit?: number;
        }>(req);

        const name = (body.name || '').trim();
        const email = (body.email || '').trim().toLowerCase();
        const password = body.password || '';
        const role = body.role === 'admin' ? 'admin' : 'user';

        if (name.length < 2) {
          return sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return sendJson(res, 400, { error: 'Please enter a valid email address.' });
        }
        if (password.length < 6) {
          return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
        }
        if (db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email)) {
          return sendJson(res, 409, { error: 'An account with this email already exists.' });
        }

        const budget = db
          .prepare('SELECT default_user_allowance, billing_period, alert_thresholds FROM platform_budget WHERE id = 1')
          .get() as {
          default_user_allowance: number;
          billing_period: string;
          alert_thresholds: string;
        };

        const limitVal =
          typeof body.tokenLimit === 'number'
            ? Math.max(0, Math.round(body.tokenLimit))
            : budget.default_user_allowance;
        const nowIso = new Date().toISOString();
        const newId = `usr-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
        const passHash = hashPassword(password);

        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(
            `INSERT INTO users (id, name, email, password_hash, role, status, api_access_enabled, admin_notes, created_at, last_active_at)
             VALUES (?, ?, ?, ?, ?, 'active', 1, 'Provisioned by administrator.', ?, ?)`
          ).run(newId, name, email, passHash, role, nowIso, nowIso);

          db.prepare(
            `INSERT INTO user_usage (user_id, input_tokens, output_tokens, total_tokens, total_cost_usd, billing_period)
             VALUES (?, 0, 0, 0, 0, ?)`
          ).run(newId, budget.billing_period);

          db.prepare(
            `INSERT INTO user_limits (user_id, token_limit, warning_thresholds, is_enabled, updated_at)
             VALUES (?, ?, ?, 1, ?)`
          ).run(newId, limitVal, budget.alert_thresholds, nowIso);

          logAudit({
            adminId: currentUser.id,
            adminName: currentUser.name,
            action: 'CREATE_USER',
            targetUserId: newId,
            targetUserName: name,
            previousValue: '(none)',
            newValue: `${email} (${limitVal.toLocaleString()} tok)`,
          });
          db.exec('COMMIT');
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }

        const created = getAllUsersEnriched().find((u) => u.id === newId);
        return sendJson(res, 201, { user: created });
      }

      // 3. Individual User Profile / Update / Reset / Conversations
      const adminUserMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (adminUserMatch) {
        const targetId = adminUserMatch[1];
        const all = getAllUsersEnriched();
        const targetUser = all.find((u) => u.id === targetId);
        if (!targetUser) {
          return sendJson(res, 404, { error: 'User not found.' });
        }

        if (req.method === 'GET') {
          const auditRows = db
            .prepare(
              'SELECT * FROM admin_audit_log WHERE target_user_id = ? ORDER BY timestamp DESC LIMIT 50'
            )
            .all(targetId);
          return sendJson(res, 200, { user: targetUser, auditLog: auditRows });
        }

        if (req.method === 'PATCH') {
          const body = await readJsonBody<{
            tokenLimit?: number;
            status?: 'active' | 'inactive' | 'suspended';
            apiAccessEnabled?: boolean;
            adminNotes?: string;
          }>(req);

          const nowIso = new Date().toISOString();
          db.exec('BEGIN IMMEDIATE');
          try {
            if (typeof body.tokenLimit === 'number') {
              const sanitized = Math.max(0, Math.round(body.tokenLimit));
              db.prepare('UPDATE user_limits SET token_limit = ?, updated_at = ? WHERE user_id = ?').run(
                sanitized,
                nowIso,
                targetId
              );
              logAudit({
                adminId: currentUser.id,
                adminName: currentUser.name,
                action: 'UPDATE_USER_LIMIT',
                targetUserId: targetId,
                targetUserName: String(targetUser.name),
                previousValue: String(targetUser.tokenLimit),
                newValue: String(sanitized),
                details: 'Individual token allocation updated by admin.',
              });
            }

            if (body.status && ['active', 'inactive', 'suspended'].includes(body.status)) {
              db.prepare('UPDATE users SET status = ? WHERE id = ?').run(body.status, targetId);
              if (body.status === 'suspended') {
                db.prepare('UPDATE users SET api_access_enabled = 0 WHERE id = ?').run(targetId);
              } else if (body.status === 'active' && targetUser.status === 'suspended') {
                db.prepare('UPDATE users SET api_access_enabled = 1 WHERE id = ?').run(targetId);
              }
              logAudit({
                adminId: currentUser.id,
                adminName: currentUser.name,
                action: body.status === 'suspended' ? 'SUSPEND_USER' : 'UPDATE_USER_STATUS',
                targetUserId: targetId,
                targetUserName: String(targetUser.name),
                previousValue: String(targetUser.status),
                newValue: body.status,
              });
            }

            if (typeof body.apiAccessEnabled === 'boolean') {
              db.prepare('UPDATE users SET api_access_enabled = ? WHERE id = ?').run(
                body.apiAccessEnabled ? 1 : 0,
                targetId
              );
              logAudit({
                adminId: currentUser.id,
                adminName: currentUser.name,
                action: 'TOGGLE_API_ACCESS',
                targetUserId: targetId,
                targetUserName: String(targetUser.name),
                previousValue: String(targetUser.apiAccessEnabled),
                newValue: String(body.apiAccessEnabled),
              });
            }

            if (typeof body.adminNotes === 'string') {
              db.prepare('UPDATE users SET admin_notes = ? WHERE id = ?').run(
                body.adminNotes,
                targetId
              );
              logAudit({
                adminId: currentUser.id,
                adminName: currentUser.name,
                action: 'UPDATE_ADMIN_NOTES',
                targetUserId: targetId,
                targetUserName: String(targetUser.name),
                previousValue: String(targetUser.adminNotes || '(empty)'),
                newValue: body.adminNotes || '(empty)',
              });
            }
            db.exec('COMMIT');
          } catch (txErr) {
            db.exec('ROLLBACK');
            throw txErr;
          }

          const refreshed = getAllUsersEnriched().find((u) => u.id === targetId);
          const auditRows = db
            .prepare(
              'SELECT * FROM admin_audit_log WHERE target_user_id = ? ORDER BY timestamp DESC LIMIT 50'
            )
            .all(targetId);
          return sendJson(res, 200, { user: refreshed, auditLog: auditRows });
        }
      }

      const resetMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/reset-usage$/);
      if (resetMatch && req.method === 'POST') {
        const targetId = resetMatch[1];
        const targetUser = getAllUsersEnriched().find((u) => u.id === targetId);
        if (!targetUser) return sendJson(res, 404, { error: 'User not found.' });

        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(
            'UPDATE user_usage SET input_tokens = 0, output_tokens = 0, total_tokens = 0, total_cost_usd = 0 WHERE user_id = ?'
          ).run(targetId);
          logAudit({
            adminId: currentUser.id,
            adminName: currentUser.name,
            action: 'RESET_MONTHLY_USAGE',
            targetUserId: targetId,
            targetUserName: String(targetUser.name),
            previousValue: `${targetUser.totalTokens} tokens ($${targetUser.totalCostUSD.toFixed(2)})`,
            newValue: '0 tokens ($0.00)',
            details: 'Monthly usage counter reset by administrator.',
          });
          db.exec('COMMIT');
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }

        const refreshed = getAllUsersEnriched().find((u) => u.id === targetId);
        const auditRows = db
          .prepare(
            'SELECT * FROM admin_audit_log WHERE target_user_id = ? ORDER BY timestamp DESC LIMIT 50'
          )
          .all(targetId);
        return sendJson(res, 200, { user: refreshed, auditLog: auditRows });
      }

      // 4. Bulk Limit Management
      if (pathname === '/api/admin/limits/bulk' && req.method === 'POST') {
        const body = await readJsonBody<{
          userIds: string[];
          operation: 'assign' | 'increase' | 'decrease' | 'reset_usage';
          amount?: number;
        }>(req);

        if (!Array.isArray(body.userIds) || body.userIds.length === 0) {
          return sendJson(res, 400, { error: 'Select at least one user.' });
        }

        const amount = Math.max(0, Math.round(body.amount ?? 0));
        const nowIso = new Date().toISOString();
        const usersMap = new Map(getAllUsersEnriched().map((u) => [u.id, u]));

        db.exec('BEGIN IMMEDIATE');
        try {
          for (const uid of body.userIds) {
            const u = usersMap.get(uid);
            if (!u) continue;
            if (body.operation === 'reset_usage') {
              db.prepare(
                'UPDATE user_usage SET input_tokens = 0, output_tokens = 0, total_tokens = 0, total_cost_usd = 0 WHERE user_id = ?'
              ).run(uid);
              logAudit({
                adminId: currentUser.id,
                adminName: currentUser.name,
                action: 'BULK_RESET_USAGE',
                targetUserId: uid,
                targetUserName: String(u.name),
                previousValue: String(u.totalTokens),
                newValue: '0',
              });
            } else {
              let nextLimit = u.tokenLimit;
              if (body.operation === 'assign') nextLimit = amount;
              if (body.operation === 'increase') nextLimit = u.tokenLimit + amount;
              if (body.operation === 'decrease') nextLimit = Math.max(0, u.tokenLimit - amount);

              db.prepare('UPDATE user_limits SET token_limit = ?, updated_at = ? WHERE user_id = ?').run(
                nextLimit,
                nowIso,
                uid
              );
              logAudit({
                adminId: currentUser.id,
                adminName: currentUser.name,
                action: `BULK_${body.operation.toUpperCase()}`,
                targetUserId: uid,
                targetUserName: String(u.name),
                previousValue: String(u.tokenLimit),
                newValue: String(nextLimit),
              });
            }
          }
          db.exec('COMMIT');
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }

        return sendJson(res, 200, { users: getAllUsersEnriched() });
      }

      // 5. Platform Budget & Global Settings
      if (pathname === '/api/admin/platform-budget' && req.method === 'PATCH') {
        const body = await readJsonBody<{
          monthlyBudgetUSD?: number;
          tokenAllocation?: number;
          defaultUserAllowance?: number;
          maxIndividualAllowance?: number;
          globalApiEnabled?: boolean;
          alertThresholds?: number[];
          billingPeriod?: string;
        }>(req);

        const prev = db.prepare('SELECT * FROM platform_budget WHERE id = 1').get() as Record<
          string,
          unknown
        >;
        const nowIso = new Date().toISOString();

        const nextBudget =
          typeof body.monthlyBudgetUSD === 'number'
            ? Math.max(1, Number(body.monthlyBudgetUSD.toFixed(2)))
            : Number(prev.monthly_budget_usd);
        const nextTokenAlloc =
          typeof body.tokenAllocation === 'number'
            ? Math.max(0, Math.round(body.tokenAllocation))
            : Number(prev.token_allocation);
        const nextDefaultUser =
          typeof body.defaultUserAllowance === 'number'
            ? Math.max(0, Math.round(body.defaultUserAllowance))
            : Number(prev.default_user_allowance);
        const nextMaxIndiv =
          typeof body.maxIndividualAllowance === 'number'
            ? Math.max(0, Math.round(body.maxIndividualAllowance))
            : Number(prev.max_individual_allowance);
        const nextGlobalApi =
          typeof body.globalApiEnabled === 'boolean'
            ? body.globalApiEnabled
              ? 1
              : 0
            : Number(prev.global_api_enabled);
        const nextThresholds = Array.isArray(body.alertThresholds)
          ? JSON.stringify(body.alertThresholds)
          : String(prev.alert_thresholds);
        const nextPeriod =
          typeof body.billingPeriod === 'string' && body.billingPeriod.trim()
            ? body.billingPeriod.trim()
            : String(prev.billing_period);

        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(
            `UPDATE platform_budget
             SET monthly_budget_usd = ?, token_allocation = ?, default_user_allowance = ?,
                 max_individual_allowance = ?, global_api_enabled = ?, alert_thresholds = ?,
                 billing_period = ?, updated_at = ?
             WHERE id = 1`
          ).run(
            nextBudget,
            nextTokenAlloc,
            nextDefaultUser,
            nextMaxIndiv,
            nextGlobalApi,
            nextThresholds,
            nextPeriod,
            nowIso
          );

          logAudit({
            adminId: currentUser.id,
            adminName: currentUser.name,
            action: 'UPDATE_PLATFORM_CONFIG',
            previousValue: `$${prev.monthly_budget_usd} / ${prev.token_allocation} tok / API=${prev.global_api_enabled}`,
            newValue: `$${nextBudget} / ${nextTokenAlloc} tok / API=${nextGlobalApi}`,
            details: 'Global budget & capacity governance updated.',
          });
          db.exec('COMMIT');
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }

        return sendJson(res, 200, { ok: true });
      }

      // 6. Admin User Chat History Inspection (Strictly User-Isolated)
      const userConvsMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/conversations$/);
      if (userConvsMatch && req.method === 'GET') {
        const uid = userConvsMatch[1];
        const query = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
        const sort = parsedUrl.searchParams.get('sort') === 'oldest' ? 'ASC' : 'DESC';

        const convs = db
          .prepare(
            `SELECT
              c.id, c.user_id, c.title, c.model, c.created_at, c.updated_at,
              COUNT(m.id) as message_count,
              COALESCE(SUM(m.input_tokens + m.output_tokens), 0) as total_tokens,
              COALESCE(SUM(m.cost_usd), 0) as total_cost_usd,
              (SELECT content FROM messages m2 WHERE m2.conversation_id = c.id ORDER BY m2.created_at DESC LIMIT 1) as last_preview
             FROM conversations c
             LEFT JOIN messages m ON m.conversation_id = c.id
             WHERE c.user_id = ?
             GROUP BY c.id
             ORDER BY c.updated_at ${sort}`
          )
          .all(uid) as Array<Record<string, unknown>>;

        const filtered = query
          ? convs.filter((c) => {
              if (String(c.title).toLowerCase().includes(query)) return true;
              const matchMsg = db
                .prepare(
                  'SELECT id FROM messages WHERE conversation_id = ? AND lower(content) LIKE ? LIMIT 1'
                )
                .get(String(c.id), `%${query}%`);
              return Boolean(matchMsg);
            })
          : convs;

        return sendJson(res, 200, {
          conversations: filtered.map((c) => ({
            id: c.id,
            userId: c.user_id,
            title: c.title,
            model: c.model,
            createdAt: c.created_at,
            updatedAt: c.updated_at,
            messageCount: Number(c.message_count ?? 0),
            totalTokens: Number(c.total_tokens ?? 0),
            totalCostUSD: Number(c.total_cost_usd ?? 0),
            lastPreview: String(c.last_preview ?? ''),
          })),
        });
      }

      const convDetailMatch = pathname.match(/^\/api\/admin\/conversations\/([^/]+)$/);
      if (convDetailMatch && req.method === 'GET') {
        const cid = convDetailMatch[1];
        const conv = db
          .prepare(
            `SELECT c.*, u.name as user_name, u.email as user_email
             FROM conversations c JOIN users u ON u.id = c.user_id
             WHERE c.id = ?`
          )
          .get(cid) as Record<string, unknown> | undefined;
        if (!conv) return sendJson(res, 404, { error: 'Conversation not found.' });

        const messages = db
          .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
          .all(cid) as Array<Record<string, unknown>>;

        const totalTokens = messages.reduce(
          (s, m) => s + Number(m.input_tokens ?? 0) + Number(m.output_tokens ?? 0),
          0
        );

        return sendJson(res, 200, {
          conversation: {
            id: conv.id,
            userId: conv.user_id,
            userName: conv.user_name,
            userEmail: conv.user_email,
            title: conv.title,
            model: conv.model,
            createdAt: conv.created_at,
            updatedAt: conv.updated_at,
            totalTokens,
          },
          messages: messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            inputTokens: Number(m.input_tokens ?? 0),
            outputTokens: Number(m.output_tokens ?? 0),
            costUSD: Number(m.cost_usd ?? 0),
            model: m.model,
            isMock: Boolean(m.is_mock),
            createdAt: m.created_at,
          })),
        });
      }

      // 7. Notifications Center
      if (pathname === '/api/admin/notifications' && req.method === 'GET') {
        const rows = db
          .prepare('SELECT * FROM notifications WHERE dismissed = 0 ORDER BY created_at DESC LIMIT 100')
          .all() as Array<Record<string, unknown>>;
        return sendJson(res, 200, {
          notifications: rows.map((n) => ({
            id: n.id,
            type: n.type,
            severity: n.severity,
            title: n.title,
            message: n.message,
            userId: n.user_id,
            isRead: Boolean(n.is_read),
            dismissed: Boolean(n.dismissed),
            createdAt: n.created_at,
          })),
        });
      }

      if (pathname === '/api/admin/notifications/mark-all-read' && req.method === 'POST') {
        db.prepare('UPDATE notifications SET is_read = 1 WHERE dismissed = 0').run();
        return sendJson(res, 200, { ok: true });
      }

      const notifMatch = pathname.match(/^\/api\/admin\/notifications\/([^/]+)$/);
      if (notifMatch && req.method === 'PATCH') {
        const nid = notifMatch[1];
        const body = await readJsonBody<{ isRead?: boolean; dismissed?: boolean }>(req);
        if (typeof body.isRead === 'boolean') {
          db.prepare('UPDATE notifications SET is_read = ? WHERE id = ?').run(
            body.isRead ? 1 : 0,
            nid
          );
        }
        if (typeof body.dismissed === 'boolean') {
          db.prepare('UPDATE notifications SET dismissed = ? WHERE id = ?').run(
            body.dismissed ? 1 : 0,
            nid
          );
        }
        return sendJson(res, 200, { ok: true });
      }

      // 8. Audit Log
      if (pathname === '/api/admin/audit-log' && req.method === 'GET') {
        const rows = db
          .prepare('SELECT * FROM admin_audit_log ORDER BY timestamp DESC LIMIT 100')
          .all();
        return sendJson(res, 200, { auditLog: rows });
      }

      // 9. Clear All Non-Admin Data (Keep single admin login + reset counters)
      if (pathname === '/api/admin/reset-platform-data' && req.method === 'POST') {
        const nowIso = new Date().toISOString();
        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare('DELETE FROM messages').run();
          db.prepare('DELETE FROM conversations').run();
          db.prepare('DELETE FROM notifications').run();
          db.prepare('DELETE FROM admin_audit_log').run();
          db.prepare("DELETE FROM users WHERE id != ? AND role != 'admin'").run(currentUser.id);
          db.prepare(
            'UPDATE user_usage SET input_tokens = 0, output_tokens = 0, total_tokens = 0, total_cost_usd = 0'
          ).run();
          db.prepare(
            'UPDATE platform_budget SET actual_spend_usd = 0.0, updated_at = ? WHERE id = 1'
          ).run(nowIso);
          db.exec('COMMIT');
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { error: 'Endpoint not found.' });
  } catch (err) {
    console.error('[LUMO SERVER ERROR]', err);
    return sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
});

// Initialize DB at startup
getDb();

server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `[LUMO API] Listening on http://127.0.0.1:${PORT} (Claude mode: ${
      isClaudeLiveConfigured() ? 'LIVE ANTHROPIC API' : 'DEVELOPMENT MOCK MODE'
    })`
  );
});
