import { pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env as defaultEnv } from '../config/env.js';
import { ALLOCATION_ACTIONS, ALLOCATION_SCOPES, ROLES } from '../constants/enums.js';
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
  ];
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

  if (adminAllocatedTokens > globalBudgetTokens) {
    throw new Error(
      `SEED_ADMIN_ALLOCATED_TOKENS (${adminAllocatedTokens}) cannot exceed INITIAL_GLOBAL_TOKEN_BUDGET (${globalBudgetTokens})`
    );
  }

  const normalizedEmail = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const normalizedUsername = env.SEED_ADMIN_USERNAME.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, env.BCRYPT_ROUNDS);

  await ensureAllIndexes(models);

  const session = await mongooseInstance.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      let budgetCreated = false;
      let adminCreated = false;

      let admin = await models.User.findOne({
        $or: [{ email: normalizedEmail }, { username: normalizedUsername }],
      }).session(session);

      if (!admin) {
        const [createdAdmin] = await models.User.create(
          [
            {
              email: normalizedEmail,
              username: normalizedUsername,
              fullName: env.SEED_ADMIN_FULL_NAME.trim(),
              passwordHash,
              role: ROLES.ADMIN,
              isActive: true,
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
              totalBudgetTokens: globalBudgetTokens,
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
      }

      if (adminCreated || budgetCreated) {
        await models.AdminAuditLog.create(
          [
            {
              adminId: admin._id,
              targetUserId: admin._id,
              action: 'INITIAL_BOOTSTRAP_SEED',
              resourceType: 'SYSTEM',
              resourceId: String(admin._id),
              metadata: {
                adminCreated,
                budgetCreated,
                initialGlobalBudgetTokens: globalBudgetTokens,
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
