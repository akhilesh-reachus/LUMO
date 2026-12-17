import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  isPlaceholderMongoUri,
  parseEnv,
  validateSeedAdminPassword,
} from '../../src/config/env.js';
import {
  calculateEstimatedCostUsd,
  requireAllowedClaudeModel,
} from '../../src/config/pricing.js';
import {
  ALLOCATION_ACTIONS,
  ALLOCATION_SCOPES,
  MESSAGE_ROLES,
  MESSAGE_STATUSES,
  ROLES,
  TRANSACTION_STATUSES,
} from '../../src/constants/enums.js';
import { ERROR_CODES } from '../../src/constants/errors.js';
import { requireRole } from '../../src/middleware/authorize.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { validate } from '../../src/middleware/validate.js';
import {
  AdminAuditLog,
  Conversation,
  GLOBAL_BUDGET_ID,
  GlobalBudget,
  Message,
  TokenAllocation,
  TokenAllocationHistory,
  TokenUsageTransaction,
  User,
} from '../../src/models/index.js';
import { serializeAllocation, serializeUser } from '../../src/utils/serialize.js';

describe('Unit Tests — Environment, Pricing, Serialization & Security Middleware', () => {
  it('parseEnv validates MONGODB_URI and enforces production security settings', () => {
    const baseEnv = {
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://appuser:secret@cluster0.example.mongodb.net/reachus_chatbot?retryWrites=true&w=majority',
      JWT_SECRET: 'a-very-strong-production-secret-string-over-32-chars',
      ANTHROPIC_API_KEY: 'sk-ant-test',
    };

    assert.throws(
      () => parseEnv({ ...baseEnv, MONGODB_URI: 'postgresql://localhost:5432/db' }),
      /MONGODB_URI/
    );

    assert.throws(
      () =>
        parseEnv({
          ...baseEnv,
          MONGODB_URI: 'mongodb+srv://<username>:<password>@<cluster-url>/reachus_chatbot',
        }),
      /MONGODB_URI/
    );

    assert.throws(
      () => parseEnv({ ...baseEnv, JWT_SECRET: 'change-this-to-a-strong-random-secret-at-least-32-chars' }),
      /JWT_SECRET/
    );

    assert.throws(() => parseEnv({ ...baseEnv, ANTHROPIC_API_KEY: '' }), /ANTHROPIC_API_KEY/);

    const validProd = parseEnv({
      ...baseEnv,
      CORS_ORIGIN: 'https://app.example.com, https://admin.example.com',
    });

    assert.deepEqual(validProd.corsOrigins, [
      'https://app.example.com',
      'https://admin.example.com',
    ]);
    assert.equal(isPlaceholderMongoUri(baseEnv.MONGODB_URI), false);
    assert.equal(isPlaceholderMongoUri('mongodb+srv://<username>:<password>@<cluster-url>/db'), true);

    assert.throws(
      () => parseEnv({ ...baseEnv, CORS_ORIGIN: '*' }),
      /CORS_ORIGIN/
    );
    assert.equal(parseEnv({ ...baseEnv, ALLOW_PUBLIC_REGISTRATION: 'false' }).ALLOW_PUBLIC_REGISTRATION, false);
    assert.equal(parseEnv({ ...baseEnv, ALLOW_PUBLIC_REGISTRATION: 'true' }).ALLOW_PUBLIC_REGISTRATION, true);

    assert.throws(() => validateSeedAdminPassword('ChangeMeAdmin123!'), /weak or placeholder/);
    assert.throws(() => validateSeedAdminPassword('short1A'), /at least 12/);
    assert.doesNotThrow(() => validateSeedAdminPassword('Str0ngSeed!Admin99'));

    assert.throws(() => requireAllowedClaudeModel('not-in-allowlist'), /allowlist/);
    assert.equal(requireAllowedClaudeModel('claude-sonnet-4-20250514').id, 'claude-sonnet-4-20250514');
  });

  it('calculateEstimatedCostUsd computes model-specific expenditure independently of token budgets', () => {
    const sonnetCost = calculateEstimatedCostUsd('claude-sonnet-4-20250514', 1_000_000, 1_000_000);
    assert.equal(sonnetCost, 18);

    const haikuCost = calculateEstimatedCostUsd('claude-3-5-haiku-20241022', 500_000, 250_000);
    assert.equal(haikuCost, 1.4);
  });

  it('serializeUser omits passwordHash and tokenVersion and converts ObjectId and Decimal128 safely', () => {
    const objectId = new mongoose.Types.ObjectId();
    const user = serializeUser({
      _id: objectId,
      email: 'member@example.com',
      username: 'member1',
      fullName: 'Member One',
      passwordHash: '$2b$12$secret',
      tokenVersion: 3,
      role: ROLES.MEMBER,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      tokenAllocation: {
        allocatedTokens: 100_000,
        usedTokens: 25_000,
        reservedTokens: 5_000,
        lifetimeUsedTokens: 40_000,
        lifetimeInputTokens: 15_000,
        lifetimeOutputTokens: 25_000,
        lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.420000'),
        lastResetAt: null,
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      },
    });

    assert.equal(user.id, String(objectId));
    assert.equal('passwordHash' in user, false);
    assert.equal('tokenVersion' in user, false);
    assert.equal(user.allocation.allocatedTokens, 100_000);
    assert.equal(user.allocation.remainingTokens, 70_000);
    assert.equal(user.allocation.usagePercentage, 25);
    assert.equal(user.allocation.lifetimeCostUsd, 0.42);
    assert.doesNotThrow(() => JSON.stringify(user));
  });

  it('serializeAllocation clamps remainingTokens at zero', () => {
    const alloc = serializeAllocation({
      allocatedTokens: 100,
      usedTokens: 120,
      reservedTokens: 0,
      lifetimeUsedTokens: 120,
      lifetimeInputTokens: 60,
      lifetimeOutputTokens: 60,
      lifetimeCostUsd: 0,
      lastResetAt: null,
      updatedAt: new Date(),
    });
    assert.equal(alloc.remainingTokens, 0);
  });

  it('Mongoose schemas enforce singleton GlobalBudget, enums, and non-negative constraints', async () => {
    const validUser = new User({
      email: 'USER@Example.com',
      username: 'TestUser',
      fullName: 'Test User',
      passwordHash: '$2b$12$hashed',
      role: ROLES.MEMBER,
    });
    await validUser.validate();
    assert.equal(validUser.email, 'user@example.com');
    assert.equal(validUser.username, 'testuser');

    const validBudget = new GlobalBudget({
      _id: GLOBAL_BUDGET_ID,
      totalBudgetTokens: 10_000_000,
    });
    await validBudget.validate();

    const invalidBudgetId = new GlobalBudget({
      _id: 'SECOND_BUDGET',
      totalBudgetTokens: 10_000_000,
    });
    await assert.rejects(() => invalidBudgetId.validate(), (err) => Boolean(err?.errors?._id));

    const negativeAllocation = new TokenAllocation({
      userId: new mongoose.Types.ObjectId(),
      allocatedTokens: -1,
    });
    await assert.rejects(
      () => negativeAllocation.validate(),
      (err) => Boolean(err?.errors?.allocatedTokens)
    );

    const conv = new Conversation({
      userId: new mongoose.Types.ObjectId(),
      title: 'Test Thread',
      model: 'claude-sonnet-4-20250514',
    });
    await conv.validate();

    const msg = new Message({
      conversationId: conv._id,
      userId: conv.userId,
      role: MESSAGE_ROLES.USER,
      content: 'Hello Claude',
      status: MESSAGE_STATUSES.COMPLETED,
    });
    await msg.validate();

    const tx = new TokenUsageTransaction({
      userId: conv.userId,
      conversationId: conv._id,
      userMessageId: msg._id,
      model: 'claude-sonnet-4-20250514',
      status: TRANSACTION_STATUSES.RESERVED,
      reservedTokens: 5000,
      estimatedInputTokens: 904,
      maxOutputTokens: 4096,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await tx.validate();

    const hist = new TokenAllocationHistory({
      targetUserId: conv.userId,
      performedById: conv.userId,
      scope: ALLOCATION_SCOPES.USER,
      action: ALLOCATION_ACTIONS.ASSIGN,
      previousAllocatedTokens: 0,
      newAllocatedTokens: 100_000,
      previousUsedTokens: 0,
      newUsedTokens: 0,
      deltaTokens: 100_000,
    });
    await hist.validate();

    const audit = new AdminAuditLog({
      adminId: conv.userId,
      action: 'USER_CREATED',
      resourceType: 'USER',
    });
    await audit.validate();
  });

  it('requireRole rejects unauthenticated or non-matching roles', () => {
    const adminOnly = requireRole(ROLES.ADMIN);

    let errNoUser;
    adminOnly({}, {}, (e) => {
      errNoUser = e;
    });
    assert.equal(errNoUser.statusCode, 401);
    assert.equal(errNoUser.code, ERROR_CODES.UNAUTHORIZED);

    let errMember;
    adminOnly({ user: { id: 'u1', role: ROLES.MEMBER } }, {}, (e) => {
      errMember = e;
    });
    assert.equal(errMember.statusCode, 403);
    assert.equal(errMember.code, ERROR_CODES.FORBIDDEN);

    let errAdmin;
    adminOnly({ user: { id: 'u2', role: ROLES.ADMIN } }, {}, (e) => {
      errAdmin = e;
    });
    assert.equal(errAdmin, undefined);
  });

  it('validate middleware stores parsed data on req.validated without mutating req.query', () => {
    const middleware = validate({
      query: z.object({ page: z.coerce.number().int().positive() }),
    });

    const req = { query: { page: '2' } };
    let nextErr;
    middleware(req, {}, (e) => {
      nextErr = e;
    });

    assert.equal(nextErr, undefined);
    assert.equal(req.validated.query.page, 2);
    assert.equal(req.query.page, '2');
  });

  it('errorHandler maps MongoDB duplicate keys, CastError, and masks unexpected errors', () => {
    const makeRes = () => {
      const state = { statusCode: 0, payload: null };
      const res = {
        headersSent: false,
        status(code) {
          state.statusCode = code;
          return this;
        },
        json(body) {
          state.payload = body;
        },
      };
      return { state, res };
    };

    const dup = makeRes();
    errorHandler({ code: 11000 }, { method: 'POST', originalUrl: '/test' }, dup.res, () => {});
    assert.equal(dup.state.statusCode, 409);
    assert.equal(dup.state.payload.error.code, ERROR_CODES.CONFLICT);

    const cast = makeRes();
    errorHandler({ name: 'CastError' }, { method: 'GET', originalUrl: '/test' }, cast.res, () => {});
    assert.equal(cast.state.statusCode, 400);
    assert.equal(cast.state.payload.error.code, ERROR_CODES.VALIDATION_ERROR);

    const internal = makeRes();
    errorHandler(
      new Error('sensitive mongodb connection secret'),
      { method: 'GET', originalUrl: '/test' },
      internal.res,
      () => {}
    );
    assert.equal(internal.state.statusCode, 500);
    assert.equal(internal.state.payload.error.code, ERROR_CODES.INTERNAL_ERROR);
    assert.equal(internal.state.payload.error.message.includes('sensitive'), false);
  });
});
