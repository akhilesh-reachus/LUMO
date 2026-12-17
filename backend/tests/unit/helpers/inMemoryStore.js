import mongoose from 'mongoose';

function toJsNum(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'object' && typeof val.toString === 'function') {
    return Number(val.toString());
  }
  return Number(val);
}

function getField(doc, field) {
  return doc ? doc[field] : undefined;
}

function evalExpr(doc, expr) {
  if (!expr || typeof expr !== 'object') return true;
  if (expr.$and) return expr.$and.every((sub) => evalExpr(doc, sub));
  if (expr.$or) return expr.$or.some((sub) => evalExpr(doc, sub));
  if (expr.$gte) {
    const left = evalValue(doc, expr.$gte[0]);
    const right = evalValue(doc, expr.$gte[1]);
    return toJsNum(left) >= toJsNum(right) - 1e-9;
  }
  if (expr.$gt) {
    const left = evalValue(doc, expr.$gt[0]);
    const right = evalValue(doc, expr.$gt[1]);
    return toJsNum(left) > toJsNum(right);
  }
  return true;
}

function evalValue(doc, node) {
  if (typeof node === 'string' && node.startsWith('$')) {
    const raw = getField(doc, node.slice(1));
    return raw === undefined || raw === null ? undefined : raw;
  }
  if (node && typeof node === 'object') {
    if (node.$subtract) {
      return (
        toJsNum(evalValue(doc, node.$subtract[0])) -
        toJsNum(evalValue(doc, node.$subtract[1]))
      );
    }
    if (node.$add) {
      return node.$add.reduce((sum, item) => sum + toJsNum(evalValue(doc, item)), 0);
    }
    if (node.$ifNull) {
      const first = evalValue(doc, node.$ifNull[0]);
      if (first !== undefined && first !== null) return first;
      return evalValue(doc, node.$ifNull[1]);
    }
    if (node._bsontype === 'Decimal128') {
      return toJsNum(node);
    }
  }
  return toJsNum(node);
}

function matchesFilter(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$expr') {
      if (!evalExpr(doc, cond)) return false;
      continue;
    }
    if (key === '$or') {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const val = doc[key];
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !mongoose.isValidObjectId(cond) && !(cond instanceof mongoose.Types.ObjectId)) {
      if ('$in' in cond) {
        const list = cond.$in.map(String);
        if (!list.includes(String(val))) return false;
      }
      if ('$ne' in cond) {
        if (String(val) === String(cond.$ne)) return false;
      }
      if ('$lte' in cond) {
        if (!(new Date(val) <= new Date(cond.$lte))) return false;
      }
      if ('$gt' in cond) {
        if (!(new Date(val) > new Date(cond.$gt))) return false;
      }
      continue;
    }
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
    } else if (String(val) !== String(cond)) {
      return false;
    }
  }
  return true;
}

function applyUpdate(doc, update = {}) {
  if (update.$set) {
    for (const [k, v] of Object.entries(update.$set)) {
      doc[k] = v;
    }
  }
  if (update.$unset) {
    for (const k of Object.keys(update.$unset)) {
      delete doc[k];
    }
  }
  if (update.$inc) {
    for (const [k, v] of Object.entries(update.$inc)) {
      const current = doc[k];
      if (current && typeof current === 'object' && current._bsontype === 'Decimal128') {
        const sum = toJsNum(current) + toJsNum(v);
        doc[k] = mongoose.Types.Decimal128.fromString(sum.toFixed(6));
      } else {
        doc[k] = (Number(current) || 0) + toJsNum(v);
      }
    }
  }
  doc.updatedAt = new Date();
  return doc;
}

function wrapQuery(rows, single = false) {
  let result = rows;
  const q = {
    session() {
      return q;
    },
    select() {
      return q;
    },
    populate() {
      return q;
    },
    sort(spec = {}) {
      const [[field, dir]] = Object.entries(spec);
      result = [...result].sort((a, b) => {
        const av = a[field] instanceof Date ? a[field].getTime() : a[field];
        const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
        return dir === -1 ? (bv > av ? 1 : -1) : av > bv ? 1 : -1;
      });
      return q;
    },
    limit(n) {
      result = result.slice(0, n);
      return q;
    },
    lean() {
      if (single) {
        return Promise.resolve(result[0] ? { ...result[0] } : null);
      }
      return Promise.resolve(result.map((r) => ({ ...r })));
    },
    then(resolve, reject) {
      return q.lean().then(resolve, reject);
    },
  };
  return q;
}

function createCollectionModel(collection, defaultsFn = () => ({}), uniqueCheckFn = null) {
  return {
    find(filter = {}) {
      return wrapQuery(collection.filter((d) => matchesFilter(d, filter)), false);
    },
    findOne(filter = {}) {
      return wrapQuery(collection.filter((d) => matchesFilter(d, filter)), true);
    },
    findById(id) {
      return wrapQuery(collection.filter((d) => String(d._id) === String(id)), true);
    },
    countDocuments(filter = {}) {
      const q = {
        session() {
          return q;
        },
        then(resolve, reject) {
          return Promise.resolve(collection.filter((d) => matchesFilter(d, filter)).length).then(
            resolve,
            reject
          );
        },
      };
      return q;
    },
    async create(docsOrDoc) {
      const isArr = Array.isArray(docsOrDoc);
      const list = isArr ? docsOrDoc : [docsOrDoc];
      const created = [];
      for (const item of list) {
        if (uniqueCheckFn) uniqueCheckFn(item, collection);
        const now = new Date();
        const doc = {
          _id: item._id || new mongoose.Types.ObjectId(),
          createdAt: item.createdAt || now,
          updatedAt: item.updatedAt || now,
          ...defaultsFn(),
          ...item,
        };
        collection.push(doc);
        created.push({ ...doc, toObject: () => ({ ...doc }) });
      }
      return isArr ? created : created[0];
    },
    findOneAndUpdate(filter, update, options = {}) {
      let target = collection.find((d) => matchesFilter(d, filter));
      if (!target && options.upsert) {
        target = {
          _id: new mongoose.Types.ObjectId(),
          createdAt: new Date(),
          ...defaultsFn(),
          ...filter,
        };
        collection.push(target);
      }
      if (!target) return wrapQuery([], true);
      applyUpdate(target, update);
      return wrapQuery([target], true);
    },
    findByIdAndUpdate(id, update, options = {}) {
      return this.findOneAndUpdate({ _id: id }, update, options);
    },
    async updateOne(filter, update) {
      const target = collection.find((d) => matchesFilter(d, filter));
      if (!target) return { modifiedCount: 0 };
      applyUpdate(target, update);
      return { modifiedCount: 1 };
    },
    async updateMany(filter, update) {
      let count = 0;
      for (const doc of collection) {
        if (matchesFilter(doc, filter)) {
          applyUpdate(doc, update);
          count += 1;
        }
      }
      return { modifiedCount: count };
    },
    async deleteMany(filter = {}) {
      let deleted = 0;
      for (let i = collection.length - 1; i >= 0; i -= 1) {
        if (matchesFilter(collection[i], filter)) {
          collection.splice(i, 1);
          deleted += 1;
        }
      }
      return { deletedCount: deleted };
    },
    async aggregate(pipeline) {
      const matchStage = pipeline.find((s) => s.$match)?.$match || {};
      const groupStage = pipeline.find((s) => s.$group)?.$group;
      const filtered = collection.filter((d) => matchesFilter(d, matchStage));
      if (!groupStage) return filtered;
      const groupField = String(groupStage._id).slice(1);
      const counts = new Map();
      for (const doc of filtered) {
        const key = String(doc[groupField]);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      return Array.from(counts.entries()).map(([k, count]) => ({ _id: k, count }));
    },
  };
}

/**
 * Creates a serialized transactional in-memory store for deterministic unit/concurrency testing.
 */
export function createInMemoryDeps() {
  const state = {
    users: [],
    allocations: [],
    budgets: [],
    conversations: [],
    messages: [],
    transactions: [],
    histories: [],
    audits: [],
    notifications: [],
    snapshots: [],
  };

  let txLock = Promise.resolve();

  const mongooseInstance = {
    Types: mongoose.Types,
    startSession: async () => ({
      withTransaction: async (fn) => {
        // Serialize transactions like MongoDB WiredTiger write locks on singleton GlobalBudget / TokenAllocation
        const run = txLock.then(async () => {
          const snapshot = {
            users: state.users.map((d) => ({ ...d })),
            allocations: state.allocations.map((d) => ({ ...d })),
            budgets: state.budgets.map((d) => ({ ...d })),
            conversations: state.conversations.map((d) => ({ ...d })),
            messages: state.messages.map((d) => ({ ...d })),
            transactions: state.transactions.map((d) => ({ ...d })),
            histories: state.histories.map((d) => ({ ...d })),
            audits: state.audits.map((d) => ({ ...d })),
            notifications: state.notifications.map((d) => ({ ...d })),
            snapshots: state.snapshots.map((d) => ({ ...d })),
          };
          try {
            return await fn();
          } catch (err) {
            for (const key of Object.keys(snapshot)) {
              state[key].splice(0, state[key].length, ...snapshot[key]);
            }
            throw err;
          }
        });
        txLock = run.catch(() => {});
        return run;
      },
      endSession: async () => {},
    }),
  };

  const deps = {
    state,
    mongooseInstance,
    UserModel: createCollectionModel(state.users, () => ({
      isActive: true,
      status: 'ACTIVE',
      apiAccessEnabled: true,
      adminNotes: '',
      tokenVersion: 0,
    })),
    TokenAllocationModel: createCollectionModel(state.allocations, () => ({
      allocatedTokens: 0,
      usedTokens: 0,
      usedInputTokens: 0,
      usedOutputTokens: 0,
      usedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      reservedTokens: 0,
      limitEnabled: true,
      warningThresholds: [50, 75, 90, 100],
      lifetimeUsedTokens: 0,
      lifetimeInputTokens: 0,
      lifetimeOutputTokens: 0,
      lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      lastResetAt: null,
    })),
    GlobalBudgetModel: createCollectionModel(state.budgets, () => ({
      consumedTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      reservedTokens: 0,
      totalCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      reservedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      lifetimeConsumedTokens: 0,
      lifetimeCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      globalApiEnabled: true,
      alertThresholds: [50, 75, 90, 100],
    })),
    ConversationModel: createCollectionModel(state.conversations, () => ({
      starred: false,
      isArchived: false,
      deletedByUserAt: null,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalTokens: 0,
      totalCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      messageCount: 0,
    })),
    MessageModel: createCollectionModel(state.messages, () => ({
      inputTokens: 0,
      outputTokens: 0,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
      feedback: null,
      status: 'COMPLETED',
    })),
    TokenUsageTransactionModel: createCollectionModel(
      state.transactions,
      () => ({
        actualInputTokens: 0,
        actualOutputTokens: 0,
        cacheCreationTokens: 0,
        cacheReadTokens: 0,
        actualTotalTokens: 0,
        estimatedCostUsd: mongoose.Types.Decimal128.fromString('0.000000'),
        archivedAt: null,
      }),
      (item, collection) => {
        if (item.idempotencyKey) {
          const dup = collection.find(
            (x) =>
              String(x.userId) === String(item.userId) &&
              x.idempotencyKey === item.idempotencyKey
          );
          if (dup) {
            const err = new Error('Duplicate idempotencyKey');
            err.code = 11000;
            throw err;
          }
        }
      }
    ),
    TokenAllocationHistoryModel: createCollectionModel(state.histories),
    AdminAuditLogModel: createCollectionModel(state.audits),
    NotificationModel: createCollectionModel(state.notifications, () => ({
      isRead: false,
      dismissed: false,
    })),
    BillingCycleSnapshotModel: createCollectionModel(state.snapshots),
  };

  return deps;
}
