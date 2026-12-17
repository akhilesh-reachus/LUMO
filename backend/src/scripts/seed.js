import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env as defaultEnv, validateSeedAdminPassword } from '../config/env.js';
import { ALLOCATION_ACTIONS, ALLOCATION_SCOPES, ROLES, USER_STATUSES } from '../constants/enums.js';
import * as defaultModels from '../models/index.js';
import { logger } from '../utils/logger.js';

/**
 * Ensures all MongoDB collections and indexes exist before running transactional seeding.
 */
export async function ensureAllIndexes(models = defaultModels) {
  const modelList = [
    models.User,
    models.GlobalBudget,
    models.TokenAllocation,
    models.Conversation,
    models.Message,
    models.TokenUsageTransaction,
    models.TokenAllocationHistory,
    models.AdminAuditLog,
    models.Notification,
    models.BillingCycleSnapshot,
  ].filter(Boolean);
  await Promise.all(modelList.map((model) => model.createIndexes()));
}

/**
 * Idempotently bootstraps the singleton GlobalBudget and initial ADMIN account in MongoDB.
 */
export async function seedDatabase({
  env = defaultEnv,
  models = defaultModels,
  mongooseInstance = mongoose,
} = {}) {
  const globalBudgetTokens = Number(env.INITIAL_GLOBAL_TOKEN_BUDGET);
  const adminAllocatedTokens = Number(env.SEED_ADMIN_ALLOCATED_TOKENS);
  const initialMonthlyBudgetUsd = Number(env.INITIAL_MONTHLY_BUDGET_USD ?? 200);
  const defaultUserAllowance = Number(env.DEFAULT_USER_ALLOCATION_TOKENS ?? 100_000);
  const maxIndividualAllowance = Number(env.MAX_INDIVIDUAL_ALLOCATION_TOKENS ?? 250_000);

  if (adminAllocatedTokens > globalBudgetTokens) {
    throw new Error(
      `SEED_ADMIN_ALLOCATED_TOKENS (${adminAllocatedTokens}) cannot exceed INITIAL_GLOBAL_TOKEN_BUDGET (${globalBudgetTokens})`
    );
  }

  const normalizedEmail = String(env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const normalizedUsername = String(env.SEED_ADMIN_USERNAME || 'admin').trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error('SEED_ADMIN_EMAIL is required to bootstrap the initial admin account');
  }

  validateSeedAdminPassword(env.SEED_ADMIN_PASSWORD);

  const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, env.BCRYPT_ROUNDS || 12);
  const now = new Date();
  const currentBillingPeriod = now.toISOString().slice(0, 7);

  await ensureAllIndexes(models);

  const session = await mongooseInstance.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      let budgetCreated = false;
      let adminCreated = false;

      let admin = await models.User.findOne({
        $or: [
          { email: normalizedEmail },
          { username: normalizedUsername },
          { role: ROLES.ADMIN },
        ],
      }).session(session);

      if (!admin) {
        const [createdAdmin] = await models.User.create(
          [
            {
              email: normalizedEmail,
              username: normalizedUsername,
              fullName: (env.SEED_ADMIN_FULL_NAME || 'System Administrator').trim(),
              passwordHash,
              role: ROLES.ADMIN,
              status: USER_STATUSES.ACTIVE,
              isActive: true,
              apiAccessEnabled: true,
            },
          ],
          { session }
        );
        admin = createdAdmin;
        adminCreated = true;

        await models.TokenAllocation.create(
          [
            {
              userId: admin._id,
              allocatedTokens: adminAllocatedTokens,
              billingPeriod: currentBillingPeriod,
              updatedById: admin._id,
            },
          ],
          { session }
        );

        await models.TokenAllocationHistory.create(
          [
            {
              targetUserId: admin._id,
              performedById: admin._id,
              scope: ALLOCATION_SCOPES.USER,
              action: ALLOCATION_ACTIONS.INITIAL_SEED,
              previousAllocatedTokens: 0,
              newAllocatedTokens: adminAllocatedTokens,
              previousUsedTokens: 0,
              newUsedTokens: 0,
              deltaTokens: adminAllocatedTokens,
              reason: 'Initial admin allocation created by CLI seed script',
            },
          ],
          { session }
        );
      } else {
        const existingAllocation = await models.TokenAllocation.findOne({
          userId: admin._id,
        }).session(session);

        if (!existingAllocation) {
          await models.TokenAllocation.create(
            [
              {
                userId: admin._id,
                allocatedTokens: adminAllocatedTokens,
                billingPeriod: currentBillingPeriod,
                updatedById: admin._id,
              },
            ],
            { session }
          );
        }
      }

      const existingBudget = await models.GlobalBudget.findById(models.GLOBAL_BUDGET_ID).session(
        session
      );

      if (!existingBudget) {
        await models.GlobalBudget.create(
          [
            {
              _id: models.GLOBAL_BUDGET_ID,
              monthlyBudgetUsd: mongooseInstance.Types?.Decimal128
                ? mongooseInstance.Types.Decimal128.fromString(initialMonthlyBudgetUsd.toFixed(6))
                : mongoose.Types.Decimal128.fromString(initialMonthlyBudgetUsd.toFixed(6)),
              totalBudgetTokens: globalBudgetTokens,
              defaultUserAllowance,
              maxIndividualAllowance,
              globalApiEnabled: true,
              billingPeriod: currentBillingPeriod,
              periodStartedAt: now,
              updatedById: admin._id,
            },
          ],
          { session }
        );
        budgetCreated = true;

        await models.TokenAllocationHistory.create(
          [
            {
              targetUserId: null,
              performedById: admin._id,
              scope: ALLOCATION_SCOPES.GLOBAL,
              action: ALLOCATION_ACTIONS.INITIAL_SEED,
              previousAllocatedTokens: 0,
              newAllocatedTokens: globalBudgetTokens,
              previousUsedTokens: 0,
              newUsedTokens: 0,
              deltaTokens: globalBudgetTokens,
              reason: 'Initial global token budget created by CLI seed script',
            },
          ],
          { session }
        );
      } else if (
        typeof models.GlobalBudget.updateOne === 'function' &&
        typeof models.GlobalBudget.collection?.findOne === 'function'
      ) {
        const rawBudget = await models.GlobalBudget.collection.findOne(
          { _id: models.GLOBAL_BUDGET_ID },
          { session }
        );
        if (
          rawBudget &&
          (rawBudget.monthlyBudgetUsd === undefined ||
            rawBudget.billingPeriod === undefined ||
            rawBudget.globalApiEnabled === undefined)
        ) {
          const patch = {};
          if (rawBudget.monthlyBudgetUsd === undefined) {
            patch.monthlyBudgetUsd = mongoose.Types.Decimal128.fromString(
              initialMonthlyBudgetUsd.toFixed(6)
            );
          }
          if (rawBudget.reservedCostUsd === undefined) {
            patch.reservedCostUsd = mongoose.Types.Decimal128.fromString('0.000000');
          }
          if (rawBudget.lifetimeCostUsd === undefined) {
            patch.lifetimeCostUsd =
              rawBudget.totalCostUsd ?? mongoose.Types.Decimal128.fromString('0.000000');
          }
          if (rawBudget.lifetimeConsumedTokens === undefined) {
            patch.lifetimeConsumedTokens = rawBudget.consumedTokens ?? 0;
          }
          if (rawBudget.defaultUserAllowance === undefined) {
            patch.defaultUserAllowance = defaultUserAllowance;
          }
          if (rawBudget.maxIndividualAllowance === undefined) {
            patch.maxIndividualAllowance = maxIndividualAllowance;
          }
          if (rawBudget.globalApiEnabled === undefined) {
            patch.globalApiEnabled = true;
          }
          if (!rawBudget.billingPeriod) {
            patch.billingPeriod = currentBillingPeriod;
          }
          if (!rawBudget.periodStartedAt) {
            patch.periodStartedAt = rawBudget.createdAt ?? now;
          }
          if (!Array.isArray(rawBudget.alertThresholds)) {
            patch.alertThresholds = [50, 75, 90, 100];
          }
          await models.GlobalBudget.updateOne(
            { _id: models.GLOBAL_BUDGET_ID },
            { $set: patch },
            { session }
          );
        }
      }

      if (adminCreated || budgetCreated) {
        await models.AdminAuditLog.create(
          [
            {
              adminId: admin._id,
              adminName: admin.fullName,
              targetUserId: admin._id,
              targetUserName: admin.fullName,
              action: 'INITIAL_BOOTSTRAP_SEED',
              resourceType: 'SYSTEM',
              resourceId: String(admin._id),
              previousValue: '(uninitialized)',
              newValue: `admin=${admin.email} pool=${globalBudgetTokens} cap=$${initialMonthlyBudgetUsd.toFixed(2)}`,
              details: 'Idempotent system bootstrap completed.',
              metadata: {
                adminCreated,
                budgetCreated,
                initialGlobalBudgetTokens: globalBudgetTokens,
                initialMonthlyBudgetUsd,
                initialAdminAllocatedTokens: adminAllocatedTokens,
              },
            },
          ],
          { session }
        );
      }

      result = {
        adminCreated,
        budgetCreated,
        adminId: String(admin._id),
        adminEmail: admin.email,
        adminUsername: admin.username,
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
}

const isCliEntry =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntry) {
  connectDatabase()
    .then(() => seedDatabase())
    .then((result) => {
      logger.info('Seed completed', result);
    })
    .catch((error) => {
      logger.error('Seed failed', { message: error.message });
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectDatabase();
    });
}
