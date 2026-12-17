import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  CLAUDE_MODEL_CATALOG,
  calculateCostBreakdown,
  calculateEstimatedCostUsd,
  getModelPricing,
  requireAllowedClaudeModel,
} from '../config/pricing.js';
import {
  MESSAGE_ROLES,
  MESSAGE_STATUSES,
  NOTIFICATION_SEVERITIES,
  TRANSACTION_STATUSES,
  USER_STATUSES,
} from '../constants/enums.js';
import { AppError, ERROR_CODES } from '../constants/errors.js';
import { Conversation } from '../models/Conversation.js';
import { GLOBAL_BUDGET_ID, GlobalBudget } from '../models/GlobalBudget.js';
import { Message } from '../models/Message.js';
import { Notification } from '../models/Notification.js';
import { TokenAllocation } from '../models/TokenAllocation.js';
import { TokenUsageTransaction } from '../models/TokenUsageTransaction.js';
import { User } from '../models/User.js';
import {
  serializeConversation,
  serializeMessage,
  toTokenNumber,
  toUsdNumber,
} from '../utils/serialize.js';
import { defaultClaudeClient, estimateConversationTokens } from './claude.service.js';
import {
  createNotificationIfNotRecent,
  evaluateUsageThresholds,
} from './notification.service.js';

const RESERVATION_TTL_MS = 120_000;
const MIN_OUTPUT_TOKENS = 16;

function buildQuotaSnapshot(user, allocation, budget) {
  const allocatedTokens = toTokenNumber(allocation?.allocatedTokens);
  const usedTokens = toTokenNumber(allocation?.usedTokens);
  const reservedTokens = toTokenNumber(allocation?.reservedTokens);
  const remainingTokens = Math.max(0, allocatedTokens - usedTokens - reservedTokens);
  const usagePercentage =
    allocatedTokens > 0
      ? Math.min(100, Number(((usedTokens / allocatedTokens) * 100).toFixed(1)))
      : usedTokens > 0
      ? 100
      : 0;

  const monthlyBudgetUsd = toUsdNumber(budget?.monthlyBudgetUsd);
  const totalCostUsd = toUsdNumber(budget?.totalCostUsd);
  const reservedCostUsd = toUsdNumber(budget?.reservedCostUsd);
  const totalBudgetTokens = toTokenNumber(budget?.totalBudgetTokens);
  const consumedTokens = toTokenNumber(budget?.consumedTokens);
  const globalReservedTokens = toTokenNumber(budget?.reservedTokens);

  return {
    allocatedTokens,
    usedTokens,
    reservedTokens,
    remainingTokens,
    usedInputTokens: toTokenNumber(allocation?.usedInputTokens),
    usedOutputTokens: toTokenNumber(allocation?.usedOutputTokens),
    usedCostUsd: toUsdNumber(allocation?.usedCostUsd),
    usagePercentage,
    billingPeriod: budget?.billingPeriod ?? allocation?.billingPeriod ?? new Date().toISOString().slice(0, 7),
    limitEnabled: allocation?.limitEnabled ?? true,
    apiAccessEnabled: user?.apiAccessEnabled ?? true,
    globalApiEnabled: budget?.globalApiEnabled ?? true,
    platformBudgetExhausted: monthlyBudgetUsd > 0 ? totalCostUsd + reservedCostUsd >= monthlyBudgetUsd : true,
    platformTokenPoolExhausted:
      totalBudgetTokens > 0 ? consumedTokens + globalReservedTokens >= totalBudgetTokens : true,
  };
}

/**
 * Sweeps stale RESERVED transactions whose TTL expired so crashed calls do not lock quota forever.
 */
export async function sweepExpiredReservations(
  {
    TokenUsageTransactionModel = TokenUsageTransaction,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    mongooseInstance = mongoose,
  } = {}
) {
  const now = new Date();
  const expired = await TokenUsageTransactionModel.find({
    status: TRANSACTION_STATUSES.RESERVED,
    expiresAt: { $lte: now },
  })
    .select('_id userId reservedTokens reservedCostUsd')
    .limit(50)
    .lean();

  if (expired.length === 0) return 0;

  let releasedCount = 0;
  for (const tx of expired) {
    const session = await mongooseInstance.startSession();
    try {
      await session.withTransaction(async () => {
        const transitioned = await TokenUsageTransactionModel.findOneAndUpdate(
          { _id: tx._id, status: TRANSACTION_STATUSES.RESERVED },
          {
            $set: {
              status: TRANSACTION_STATUSES.EXPIRED,
              failureReason: 'Reservation expired before completion',
              settledAt: new Date(),
            },
          },
          { session, returnDocument: 'after' }
        ).lean();

        if (!transitioned) return;

        const alloc = await TokenAllocationModel.findOne({ userId: tx.userId }).session(session).lean();
        if (alloc) {
          await TokenAllocationModel.updateOne(
            { userId: tx.userId },
            { $set: { reservedTokens: Math.max(0, alloc.reservedTokens - tx.reservedTokens) } },
            { session }
          );
        }

        const budget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
        if (budget) {
          const nextGlobalReserved = Math.max(0, budget.reservedTokens - tx.reservedTokens);
          const nextGlobalReservedCost = Math.max(
            0,
            Number((toUsdNumber(budget.reservedCostUsd) - toUsdNumber(tx.reservedCostUsd)).toFixed(6))
          );
          await GlobalBudgetModel.updateOne(
            { _id: GLOBAL_BUDGET_ID },
            {
              $set: {
                reservedTokens: nextGlobalReserved,
                reservedCostUsd: mongoose.Types.Decimal128.fromString(
                  nextGlobalReservedCost.toFixed(6)
                ),
              },
            },
            { session }
          );
        }

        releasedCount += 1;
      });
    } finally {
      await session.endSession();
    }
  }

  return releasedCount;
}

export async function getChatBootstrap(
  userId,
  {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    ConversationModel = Conversation,
    MessageModel = Message,
    claudeClient = defaultClaudeClient,
  } = {}
) {
  const [user, allocation, budget, conversations] = await Promise.all([
    UserModel.findById(userId).lean(),
    TokenAllocationModel.findOne({ userId }).lean(),
    GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).lean(),
    ConversationModel.find({ userId, deletedByUserAt: null })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean(),
  ]);

  if (!user) {
    throw new AppError('User not found', { statusCode: 404, code: ERROR_CODES.NOT_FOUND });
  }

  const convIds = conversations.map((c) => c._id);
  const messages =
    convIds.length > 0
      ? await MessageModel.find({
          conversationId: { $in: convIds },
          status: MESSAGE_STATUSES.COMPLETED,
        })
          .sort({ createdAt: 1 })
          .lean()
      : [];

  const messagesByConv = new Map();
  for (const msg of messages) {
    const key = String(msg.conversationId);
    if (!messagesByConv.has(key)) messagesByConv.set(key, []);
    messagesByConv.get(key).push(msg);
  }

  return {
    models: CLAUDE_MODEL_CATALOG,
    defaultModel: env.CLAUDE_MODEL,
    claudeConfigured: claudeClient.isConfigured(),
    quota: buildQuotaSnapshot(user, allocation, budget),
    conversations: conversations.map((c) =>
      serializeConversation(c, messagesByConv.get(String(c._id)) || [])
    ),
  };
}

export async function listUserConversations(
  userId,
  { q = '', includeMessages = false } = {},
  { ConversationModel = Conversation, MessageModel = Message } = {}
) {
  const conversations = await ConversationModel.find({ userId, deletedByUserAt: null })
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .lean();

  const normalizedQuery = q.trim().toLowerCase();
  const convIds = conversations.map((c) => c._id);
  const allMessages =
    convIds.length > 0 && (includeMessages || normalizedQuery)
      ? await MessageModel.find({
          conversationId: { $in: convIds },
          status: MESSAGE_STATUSES.COMPLETED,
        })
          .sort({ createdAt: 1 })
          .lean()
      : [];

  const messagesByConv = new Map();
  for (const msg of allMessages) {
    const key = String(msg.conversationId);
    if (!messagesByConv.has(key)) messagesByConv.set(key, []);
    messagesByConv.get(key).push(msg);
  }

  const filtered = normalizedQuery
    ? conversations.filter((c) => {
        if (c.title.toLowerCase().includes(normalizedQuery)) return true;
        const msgs = messagesByConv.get(String(c._id)) || [];
        return msgs.some((m) => m.content.toLowerCase().includes(normalizedQuery));
      })
    : conversations;

  return filtered.map((c) =>
    serializeConversation(c, includeMessages ? messagesByConv.get(String(c._id)) || [] : undefined)
  );
}

export async function getUserConversationDetail(
  userId,
  conversationId,
  { ConversationModel = Conversation, MessageModel = Message } = {}
) {
  const conv = await ConversationModel.findOne({
    _id: conversationId,
    userId,
    deletedByUserAt: null,
  }).lean();

  if (!conv) {
    throw new AppError('Conversation not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  const messages = await MessageModel.find({
    conversationId: conv._id,
    status: MESSAGE_STATUSES.COMPLETED,
  })
    .sort({ createdAt: 1 })
    .lean();

  return serializeConversation(conv, messages);
}

export async function updateUserConversation(
  userId,
  conversationId,
  { title, starred, isArchived },
  { ConversationModel = Conversation } = {}
) {
  const updates = {};
  if (typeof title === 'string' && title.trim()) {
    updates.title = title.trim();
  }
  if (typeof starred === 'boolean') {
    updates.starred = starred;
  }
  if (typeof isArchived === 'boolean') {
    updates.isArchived = isArchived;
  }

  const updated = await ConversationModel.findOneAndUpdate(
    { _id: conversationId, userId, deletedByUserAt: null },
    { $set: updates },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError('Conversation not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  return serializeConversation(updated);
}

export async function softDeleteUserConversation(
  userId,
  conversationId,
  { ConversationModel = Conversation } = {}
) {
  const updated = await ConversationModel.findOneAndUpdate(
    { _id: conversationId, userId, deletedByUserAt: null },
    { $set: { deletedByUserAt: new Date() } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError('Conversation not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  return { deleted: true, id: String(updated._id) };
}

export async function setMessageFeedback(
  userId,
  messageId,
  feedback,
  { MessageModel = Message } = {}
) {
  const updated = await MessageModel.findOneAndUpdate(
    { _id: messageId, userId, role: MESSAGE_ROLES.ASSISTANT },
    { $set: { feedback: feedback ?? null } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError('Assistant message not found', {
      statusCode: 404,
      code: ERROR_CODES.NOT_FOUND,
    });
  }

  return {
    messageId: String(updated._id),
    feedback: updated.feedback ?? null,
  };
}

/**
 * Releases a previously RESERVED token/budget transaction inside a MongoDB transaction.
 */
async function releaseReservation(
  transactionId,
  failureReason,
  {
    TokenUsageTransactionModel = TokenUsageTransaction,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    mongooseInstance = mongoose,
  } = {}
) {
  const session = await mongooseInstance.startSession();
  try {
    await session.withTransaction(async () => {
      const tx = await TokenUsageTransactionModel.findOneAndUpdate(
        { _id: transactionId, status: TRANSACTION_STATUSES.RESERVED },
        {
          $set: {
            status: TRANSACTION_STATUSES.RELEASED,
            failureReason: String(failureReason || 'Claude API call failed').slice(0, 500),
            settledAt: new Date(),
          },
        },
        { session, returnDocument: 'after' }
      ).lean();

      if (!tx) return;

      const alloc = await TokenAllocationModel.findOne({ userId: tx.userId })
        .session(session)
        .lean();
      if (alloc) {
        await TokenAllocationModel.updateOne(
          { userId: tx.userId },
          {
            $set: {
              reservedTokens: Math.max(0, alloc.reservedTokens - tx.reservedTokens),
            },
          },
          { session }
        );
      }

      const budget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).session(session).lean();
      if (budget) {
        const nextReservedTokens = Math.max(0, budget.reservedTokens - tx.reservedTokens);
        const nextReservedCost = Math.max(
          0,
          Number((toUsdNumber(budget.reservedCostUsd) - toUsdNumber(tx.reservedCostUsd)).toFixed(6))
        );
        await GlobalBudgetModel.updateOne(
          { _id: GLOBAL_BUDGET_ID },
          {
            $set: {
              reservedTokens: nextReservedTokens,
              reservedCostUsd: mongoose.Types.Decimal128.fromString(
                nextReservedCost.toFixed(6)
              ),
            },
          },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }
}

/**
 * Sends a prompt through the backend Claude client with transactional pre-flight
 * capacity reservation, idempotency protection, and post-response settlement.
 */
export async function sendChatMessage(
  { userId, conversationId = null, prompt, model, idempotencyKey = null },
  deps = {}
) {
  const {
    UserModel = User,
    TokenAllocationModel = TokenAllocation,
    GlobalBudgetModel = GlobalBudget,
    ConversationModel = Conversation,
    MessageModel = Message,
    TokenUsageTransactionModel = TokenUsageTransaction,
    NotificationModel = Notification,
    mongooseInstance = mongoose,
    claudeClient = defaultClaudeClient,
  } = deps;

  const modelMeta = requireAllowedClaudeModel(model);
  const trimmedPrompt = String(prompt || '').trim();
  if (!trimmedPrompt) {
    throw new AppError('Prompt cannot be empty', {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }

  if (!claudeClient.isConfigured()) {
    throw new AppError(
      'Anthropic API key is not configured on the backend. Set ANTHROPIC_API_KEY in backend/.env to enable Claude chat.',
      {
        statusCode: 503,
        code: ERROR_CODES.CLAUDE_NOT_CONFIGURED,
      }
    );
  }

  const initialUserCheck = await UserModel.findById(userId)
    .select('status isActive apiAccessEnabled')
    .lean();
  if (!initialUserCheck) {
    throw new AppError('User not found', { statusCode: 404, code: ERROR_CODES.NOT_FOUND });
  }
  if (initialUserCheck.status === USER_STATUSES.SUSPENDED) {
    throw new AppError('Your account has been suspended by an administrator.', {
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
    });
  }
  if (!initialUserCheck.isActive || (initialUserCheck.status && initialUserCheck.status !== USER_STATUSES.ACTIVE)) {
    throw new AppError('Your account has been deactivated.', {
      statusCode: 403,
      code: ERROR_CODES.ACCOUNT_DEACTIVATED,
    });
  }
  if (initialUserCheck.apiAccessEnabled === false) {
    throw new AppError('API access has been disabled for your account.', {
      statusCode: 403,
      code: ERROR_CODES.API_ACCESS_DISABLED,
    });
  }

  const normalizedIdempotencyKey =
    typeof idempotencyKey === 'string' && idempotencyKey.trim()
      ? idempotencyKey.trim().slice(0, 128)
      : null;

  if (normalizedIdempotencyKey) {
    const existingTx = await TokenUsageTransactionModel.findOne({
      userId,
      idempotencyKey: normalizedIdempotencyKey,
    }).lean();

    if (existingTx) {
      if (existingTx.status === TRANSACTION_STATUSES.SETTLED) {
        const [userDoc, allocDoc, budgetDoc, userMsg, assistantMsg] = await Promise.all([
          UserModel.findById(userId).lean(),
          TokenAllocationModel.findOne({ userId }).lean(),
          GlobalBudgetModel.findById(GLOBAL_BUDGET_ID).lean(),
          MessageModel.findById(existingTx.userMessageId).lean(),
          MessageModel.findById(existingTx.assistantMessageId).lean(),
        ]);
        return {
          conversationId: String(existingTx.conversationId),
          createdNewConv: false,
          idempotentReplay: true,
          requestId: existingTx.anthropicRequestId,
          userMessage: serializeMessage(userMsg),
          assistantMessage: serializeMessage(assistantMsg),
          quota: buildQuotaSnapshot(userDoc, allocDoc, budgetDoc),
        };
      }
      if (
        existingTx.status === TRANSACTION_STATUSES.RESERVED &&
        existingTx.expiresAt > new Date()
      ) {
        throw new AppError('A request with this idempotency key is already in progress', {
          statusCode: 409,
          code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
        });
      }
      await TokenUsageTransactionModel.updateOne(
        { _id: existingTx._id },
        { $unset: { idempotencyKey: 1 } }
      );
    }
  }

  await sweepExpiredReservations({
    TokenUsageTransactionModel,
    TokenAllocationModel,
    GlobalBudgetModel,
    mongooseInstance,
  });

  // Load prior conversation context strictly owned by user
  let priorMessages = [];
  if (conversationId) {
    const ownedConv = await ConversationModel.findOne({
      _id: conversationId,
      userId,
      deletedByUserAt: null,
    }).lean();
    if (!ownedConv) {
      throw new AppError('Conversation not found', {
        statusCode: 404,
        code: ERROR_CODES.NOT_FOUND,
      });
    }
    priorMessages = await MessageModel.find({
      conversationId: ownedConv._id,
      role: { $in: [MESSAGE_ROLES.USER, MESSAGE_ROLES.ASSISTANT] },
      status: MESSAGE_STATUSES.COMPLETED,
    })
      .sort({ createdAt: 1 })
      .limit(20)
      .lean();
  }

  const systemPrompt = env.CLAUDE_SYSTEM_PROMPT;
  const estimatedInputTokens = estimateConversationTokens({
    systemPrompt,
    messages: priorMessages,
    newPrompt: trimmedPrompt,
  });
  const configuredMaxOutput = Math.min(env.CLAUDE_MAX_TOKENS, modelMeta.maxOutputTokens);

  // Step 1: Atomically reserve user & global capacity inside a MongoDB ACID transaction
  let reservationTx;
  let effectiveMaxOutputTokens = configuredMaxOutput;

  const reserveSession = await mongooseInstance.startSession();
  try {
    await reserveSession.withTransaction(async () => {
      const userDoc = await UserModel.findById(userId).session(reserveSession).lean();
      const allocDoc = await TokenAllocationModel.findOne({ userId })
        .session(reserveSession)
        .lean();
      const budgetDoc = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID)
        .session(reserveSession)
        .lean();

      if (!userDoc) {
        throw new AppError('User not found', { statusCode: 404, code: ERROR_CODES.NOT_FOUND });
      }
      if (userDoc.status === USER_STATUSES.SUSPENDED) {
        throw new AppError('Your account has been suspended by an administrator.', {
          statusCode: 403,
          code: ERROR_CODES.ACCOUNT_SUSPENDED,
        });
      }
      if (!userDoc.isActive || (userDoc.status && userDoc.status !== USER_STATUSES.ACTIVE)) {
        throw new AppError('Your account has been deactivated.', {
          statusCode: 403,
          code: ERROR_CODES.ACCOUNT_DEACTIVATED,
        });
      }
      if (userDoc.apiAccessEnabled === false) {
        throw new AppError('API access has been disabled for your account.', {
          statusCode: 403,
          code: ERROR_CODES.API_ACCESS_DISABLED,
        });
      }

      if (!budgetDoc) {
        throw new AppError('Global platform budget has not been initialized. Run seed script.', {
          statusCode: 503,
          code: ERROR_CODES.INTERNAL_ERROR,
        });
      }
      if (budgetDoc.globalApiEnabled === false) {
        throw new AppError('Platform API access is temporarily paused by an administrator.', {
          statusCode: 503,
          code: ERROR_CODES.GLOBAL_API_DISABLED,
        });
      }
      if (!allocDoc) {
        throw new AppError('User token allocation record not found.', {
          statusCode: 403,
          code: ERROR_CODES.INSUFFICIENT_USER_TOKENS,
        });
      }
      if (allocDoc.limitEnabled === false) {
        throw new AppError('Token quota has been disabled for this account.', {
          statusCode: 403,
          code: ERROR_CODES.API_ACCESS_DISABLED,
        });
      }

      const userRemaining = allocDoc.allocatedTokens - allocDoc.usedTokens - allocDoc.reservedTokens;
      const globalTokensRemaining =
        budgetDoc.totalBudgetTokens - budgetDoc.consumedTokens - budgetDoc.reservedTokens;
      const monthlyBudgetUsd =
        budgetDoc.monthlyBudgetUsd !== undefined
          ? toUsdNumber(budgetDoc.monthlyBudgetUsd)
          : env.INITIAL_MONTHLY_BUDGET_USD;
      const usedBudgetUsd = toUsdNumber(budgetDoc.totalCostUsd);
      const reservedBudgetUsd = toUsdNumber(budgetDoc.reservedCostUsd);
      const remainingBudgetUsd = Number(
        (monthlyBudgetUsd - usedBudgetUsd - reservedBudgetUsd).toFixed(6)
      );

      if (userRemaining < estimatedInputTokens + MIN_OUTPUT_TOKENS) {
        throw new AppError(
          `User token limit reached (${allocDoc.usedTokens.toLocaleString()} / ${allocDoc.allocatedTokens.toLocaleString()}). Contact an administrator.`,
          {
            statusCode: 429,
            code: ERROR_CODES.INSUFFICIENT_USER_TOKENS,
          }
        );
      }

      if (globalTokensRemaining < estimatedInputTokens + MIN_OUTPUT_TOKENS) {
        throw new AppError(
          'Platform global token pool has been exhausted. Contact an administrator.',
          {
            statusCode: 429,
            code: ERROR_CODES.INSUFFICIENT_GLOBAL_BUDGET,
          }
        );
      }

      const minCostUsd = calculateEstimatedCostUsd(
        modelMeta.id,
        estimatedInputTokens,
        MIN_OUTPUT_TOKENS
      );
      if (remainingBudgetUsd <= 0 || remainingBudgetUsd < minCostUsd) {
        throw new AppError(
          'Platform monthly Claude API budget has been exhausted. Requests are paused until an administrator increases the budget.',
          {
            statusCode: 402,
            code: ERROR_CODES.PLATFORM_BUDGET_EXHAUSTED,
          }
        );
      }

      const pricing = getModelPricing(modelMeta.id);
      const inputCostUsd = (estimatedInputTokens / 1_000_000) * pricing.input;
      const remainingForOutputUsd = Math.max(0, remainingBudgetUsd - inputCostUsd);
      const maxOutputForUsd = Math.floor((remainingForOutputUsd / pricing.output) * 1_000_000);

      effectiveMaxOutputTokens = Math.min(
        configuredMaxOutput,
        userRemaining - estimatedInputTokens,
        globalTokensRemaining - estimatedInputTokens,
        maxOutputForUsd
      );

      if (effectiveMaxOutputTokens < MIN_OUTPUT_TOKENS) {
        throw new AppError('Insufficient remaining capacity for Claude response.', {
          statusCode: 429,
          code: ERROR_CODES.INSUFFICIENT_GLOBAL_BUDGET,
        });
      }

      const reserveTokens = estimatedInputTokens + effectiveMaxOutputTokens;
      const reserveCostUsd = calculateEstimatedCostUsd(
        modelMeta.id,
        estimatedInputTokens,
        effectiveMaxOutputTokens
      );

      const updatedUserAlloc = await TokenAllocationModel.findOneAndUpdate(
        {
          userId,
          limitEnabled: { $ne: false },
          $expr: {
            $gte: [
              {
                $subtract: [
                  '$allocatedTokens',
                  { $add: ['$usedTokens', '$reservedTokens'] },
                ],
              },
              reserveTokens,
            ],
          },
        },
        { $inc: { reservedTokens: reserveTokens } },
        { session: reserveSession, returnDocument: 'after' }
      ).lean();

      if (!updatedUserAlloc) {
        throw new AppError('User token allocation exceeded by concurrent request.', {
          statusCode: 429,
          code: ERROR_CODES.INSUFFICIENT_USER_TOKENS,
        });
      }

      const reserveCostDec = mongoose.Types.Decimal128.fromString(reserveCostUsd.toFixed(6));
      const updatedBudget = await GlobalBudgetModel.findOneAndUpdate(
        {
          _id: GLOBAL_BUDGET_ID,
          globalApiEnabled: { $ne: false },
          $expr: {
            $and: [
              {
                $gte: [
                  {
                    $subtract: [
                      '$totalBudgetTokens',
                      { $add: ['$consumedTokens', { $ifNull: ['$reservedTokens', 0] }] },
                    ],
                  },
                  reserveTokens,
                ],
              },
              {
                $gte: [
                  {
                    $subtract: [
                      {
                        $ifNull: [
                          '$monthlyBudgetUsd',
                          mongoose.Types.Decimal128.fromString(
                            String(env.INITIAL_MONTHLY_BUDGET_USD)
                          ),
                        ],
                      },
                      {
                        $add: [
                          {
                            $ifNull: [
                              '$totalCostUsd',
                              mongoose.Types.Decimal128.fromString('0.000000'),
                            ],
                          },
                          {
                            $ifNull: [
                              '$reservedCostUsd',
                              mongoose.Types.Decimal128.fromString('0.000000'),
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  reserveCostDec,
                ],
              },
            ],
          },
        },
        {
          $inc: {
            reservedTokens: reserveTokens,
            reservedCostUsd: reserveCostDec,
          },
        },
        { session: reserveSession, returnDocument: 'after' }
      ).lean();

      if (!updatedBudget) {
        throw new AppError('Platform capacity or spending cap exceeded by concurrent request.', {
          statusCode: 429,
          code: ERROR_CODES.INSUFFICIENT_GLOBAL_BUDGET,
        });
      }

      const [createdTx] = await TokenUsageTransactionModel.create(
        [
          {
            userId,
            userEmail: userDoc.email,
            userFullName: userDoc.fullName,
            conversationId: conversationId || null,
            model: modelMeta.id,
            billingPeriod: budgetDoc.billingPeriod,
            ...(normalizedIdempotencyKey ? { idempotencyKey: normalizedIdempotencyKey } : {}),
            status: TRANSACTION_STATUSES.RESERVED,
            reservedTokens: reserveTokens,
            reservedCostUsd: reserveCostDec,
            estimatedInputTokens,
            maxOutputTokens: effectiveMaxOutputTokens,
            expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
          },
        ],
        { session: reserveSession }
      );
      reservationTx = createdTx.toObject();
    });
  } catch (err) {
    if (err?.code === 11000 && normalizedIdempotencyKey) {
      throw new AppError('A request with this idempotency key is already in progress or completed', {
        statusCode: 409,
        code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
      });
    }
    if (err instanceof AppError && err.code === ERROR_CODES.PLATFORM_BUDGET_EXHAUSTED) {
      await createNotificationIfNotRecent(
        {
          type: 'budget_exhausted',
          severity: NOTIFICATION_SEVERITIES.CRITICAL,
          title: 'Platform Budget Exhausted — Request Blocked',
          message: `Blocked prompt for user ${userId}: monthly budget cap reached.`,
          userId,
        },
        { NotificationModel }
      ).catch(() => {});
    }
    throw err;
  } finally {
    await reserveSession.endSession();
  }

  // Step 2: Call Anthropic Claude API outside the DB transaction
  let apiResult;
  try {
    const formattedHistory = priorMessages.map((m) => ({
      role: m.role === MESSAGE_ROLES.ASSISTANT ? 'assistant' : 'user',
      content: m.content,
    }));

    apiResult = await claudeClient.sendMessage({
      model: modelMeta.id,
      maxTokens: effectiveMaxOutputTokens,
      systemPrompt,
      messages: [...formattedHistory, { role: 'user', content: trimmedPrompt }],
    });
  } catch (apiErr) {
    await releaseReservation(
      reservationTx._id,
      apiErr?.message || 'Anthropic API failure',
      deps
    ).catch(() => {});

    await createNotificationIfNotRecent(
      {
        type: 'api_failure',
        severity: NOTIFICATION_SEVERITIES.CRITICAL,
        title: 'Claude API Request Failed',
        message: `Claude request failed for ${reservationTx.userFullName || userId}: ${apiErr?.message || 'Unknown error'}`,
        userId,
        billingPeriod: reservationTx.billingPeriod,
      },
      { NotificationModel }
    ).catch(() => {});

    throw apiErr;
  }

  // Step 3: Settle reservation using actual Anthropic token usage (never discard billed usage)
  const cost = calculateCostBreakdown(modelMeta.id, {
    inputTokens: apiResult.inputTokens,
    outputTokens: apiResult.outputTokens,
    cacheCreationTokens: apiResult.cacheCreationTokens,
    cacheReadTokens: apiResult.cacheReadTokens,
  });
  const actualTotalTokens = apiResult.inputTokens + apiResult.outputTokens;
  const now = new Date();
  const assistantCreatedAt = new Date(now.getTime() + 1);

  let settledConversationId = conversationId;
  let createdNewConv = false;
  let userMessageDoc;
  let assistantMessageDoc;
  let finalQuota;

  const settleSession = await mongooseInstance.startSession();
  try {
    await settleSession.withTransaction(async () => {
      const txCheck = await TokenUsageTransactionModel.findOne({
        _id: reservationTx._id,
        status: TRANSACTION_STATUSES.RESERVED,
      })
        .session(settleSession)
        .lean();

      if (!txCheck) {
        throw new AppError('Reservation state conflict during settlement', {
          statusCode: 409,
          code: ERROR_CODES.CONFLICT,
        });
      }

      const costDec = mongoose.Types.Decimal128.fromString(cost.totalCostUsd.toFixed(6));
      const inCostDec = mongoose.Types.Decimal128.fromString(cost.inputCostUsd.toFixed(6));
      const outCostDec = mongoose.Types.Decimal128.fromString(cost.outputCostUsd.toFixed(6));

      if (!settledConversationId) {
        const title =
          trimmedPrompt.replace(/\s+/g, ' ').slice(0, 52) +
          (trimmedPrompt.length > 52 ? '…' : '');
        const [createdConv] = await ConversationModel.create(
          [
            {
              userId,
              title,
              model: modelMeta.id,
              totalInputTokens: apiResult.inputTokens,
              totalOutputTokens: apiResult.outputTokens,
              totalTokens: actualTotalTokens,
              totalCostUsd: costDec,
              messageCount: 2,
              lastMessageAt: assistantCreatedAt,
            },
          ],
          { session: settleSession }
        );
        settledConversationId = createdConv._id;
        createdNewConv = true;
      } else {
        const convDoc = await ConversationModel.findOne({
          _id: settledConversationId,
          userId,
        })
          .session(settleSession)
          .lean();
        const nextConvCost = (
          toUsdNumber(convDoc?.totalCostUsd) + cost.totalCostUsd
        ).toFixed(6);

        await ConversationModel.updateOne(
          { _id: settledConversationId, userId },
          {
            $set: {
              model: modelMeta.id,
              lastMessageAt: assistantCreatedAt,
              totalCostUsd: mongoose.Types.Decimal128.fromString(nextConvCost),
            },
            $inc: {
              totalInputTokens: apiResult.inputTokens,
              totalOutputTokens: apiResult.outputTokens,
              totalTokens: actualTotalTokens,
              messageCount: 2,
            },
          },
          { session: settleSession }
        );
      }

      const [uMsg] = await MessageModel.create(
        [
          {
            conversationId: settledConversationId,
            userId,
            role: MESSAGE_ROLES.USER,
            content: trimmedPrompt,
            model: modelMeta.id,
            inputTokens: apiResult.inputTokens,
            outputTokens: 0,
            totalTokens: apiResult.inputTokens,
            status: MESSAGE_STATUSES.COMPLETED,
            requestId: apiResult.providerRequestId,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session: settleSession }
      );

      const [aMsg] = await MessageModel.create(
        [
          {
            conversationId: settledConversationId,
            userId,
            role: MESSAGE_ROLES.ASSISTANT,
            content: apiResult.content,
            model: modelMeta.id,
            inputTokens: 0,
            outputTokens: apiResult.outputTokens,
            cacheCreationTokens: apiResult.cacheCreationTokens,
            cacheReadTokens: apiResult.cacheReadTokens,
            totalTokens: apiResult.outputTokens,
            estimatedCostUsd: costDec,
            status: MESSAGE_STATUSES.COMPLETED,
            stopReason: apiResult.stopReason,
            requestId: apiResult.providerRequestId,
            createdAt: assistantCreatedAt,
            updatedAt: assistantCreatedAt,
          },
        ],
        { session: settleSession }
      );

      userMessageDoc = uMsg.toObject();
      assistantMessageDoc = aMsg.toObject();

      const freshAlloc = await TokenAllocationModel.findOne({ userId })
        .session(settleSession)
        .lean();
      const nextAllocReserved = Math.max(
        0,
        (freshAlloc?.reservedTokens ?? 0) - reservationTx.reservedTokens
      );
      const nextAllocUsedCost = (
        toUsdNumber(freshAlloc?.usedCostUsd) + cost.totalCostUsd
      ).toFixed(6);
      const nextAllocLifetimeCost = (
        toUsdNumber(freshAlloc?.lifetimeCostUsd) + cost.totalCostUsd
      ).toFixed(6);

      const updatedAlloc = await TokenAllocationModel.findOneAndUpdate(
        { userId },
        {
          $set: {
            reservedTokens: nextAllocReserved,
            usedCostUsd: mongoose.Types.Decimal128.fromString(nextAllocUsedCost),
            lifetimeCostUsd: mongoose.Types.Decimal128.fromString(nextAllocLifetimeCost),
          },
          $inc: {
            usedTokens: actualTotalTokens,
            usedInputTokens: apiResult.inputTokens,
            usedOutputTokens: apiResult.outputTokens,
            lifetimeUsedTokens: actualTotalTokens,
            lifetimeInputTokens: apiResult.inputTokens,
            lifetimeOutputTokens: apiResult.outputTokens,
          },
        },
        { session: settleSession, returnDocument: 'after' }
      ).lean();

      const freshBudget = await GlobalBudgetModel.findById(GLOBAL_BUDGET_ID)
        .session(settleSession)
        .lean();
      const nextGlobalReserved = Math.max(
        0,
        (freshBudget?.reservedTokens ?? 0) - reservationTx.reservedTokens
      );
      const nextGlobalReservedCost = Math.max(
        0,
        Number(
          (
            toUsdNumber(freshBudget?.reservedCostUsd) -
            toUsdNumber(reservationTx.reservedCostUsd)
          ).toFixed(6)
        )
      );
      const nextGlobalTotalCost = (
        toUsdNumber(freshBudget?.totalCostUsd) + cost.totalCostUsd
      ).toFixed(6);
      const nextGlobalLifetimeCost = (
        toUsdNumber(freshBudget?.lifetimeCostUsd) + cost.totalCostUsd
      ).toFixed(6);

      const updatedBudget = await GlobalBudgetModel.findOneAndUpdate(
        { _id: GLOBAL_BUDGET_ID },
        {
          $set: {
            reservedTokens: nextGlobalReserved,
            reservedCostUsd: mongoose.Types.Decimal128.fromString(
              nextGlobalReservedCost.toFixed(6)
            ),
            totalCostUsd: mongoose.Types.Decimal128.fromString(nextGlobalTotalCost),
            lifetimeCostUsd: mongoose.Types.Decimal128.fromString(nextGlobalLifetimeCost),
          },
          $inc: {
            consumedTokens: actualTotalTokens,
            inputTokens: apiResult.inputTokens,
            outputTokens: apiResult.outputTokens,
            lifetimeConsumedTokens: actualTotalTokens,
          },
        },
        { session: settleSession, returnDocument: 'after' }
      ).lean();

      await UserModel.updateOne(
        { _id: userId },
        { $set: { lastActiveAt: now } },
        { session: settleSession }
      );

      await TokenUsageTransactionModel.updateOne(
        { _id: reservationTx._id },
        {
          $set: {
            status: TRANSACTION_STATUSES.SETTLED,
            conversationId: settledConversationId,
            userMessageId: uMsg._id,
            assistantMessageId: aMsg._id,
            actualInputTokens: apiResult.inputTokens,
            actualOutputTokens: apiResult.outputTokens,
            cacheCreationTokens: apiResult.cacheCreationTokens,
            cacheReadTokens: apiResult.cacheReadTokens,
            actualTotalTokens,
            inputCostUsd: inCostDec,
            outputCostUsd: outCostDec,
            estimatedCostUsd: costDec,
            anthropicRequestId: apiResult.providerRequestId,
            settledAt: now,
          },
        },
        { session: settleSession }
      );

      const userDoc = await UserModel.findById(userId).session(settleSession).lean();
      finalQuota = buildQuotaSnapshot(userDoc, updatedAlloc, updatedBudget);
    });
  } finally {
    await settleSession.endSession();
  }

  // Step 4: Evaluate alert thresholds best-effort
  await evaluateUsageThresholds(userId, {
    UserModel,
    TokenAllocationModel,
    GlobalBudgetModel,
    NotificationModel,
  }).catch(() => {});

  return {
    conversationId: String(settledConversationId),
    createdNewConv,
    idempotentReplay: false,
    requestId: apiResult.providerRequestId,
    userMessage: serializeMessage(userMessageDoc),
    assistantMessage: serializeMessage(assistantMessageDoc),
    quota: finalQuota,
  };
}
