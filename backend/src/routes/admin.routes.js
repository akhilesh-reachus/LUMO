import { Router } from 'express';
import { ROLES } from '../constants/enums.js';
import {
  bulkLimitsController,
  createUserController,
  getOverviewController,
  getUserProfileController,
  inspectConversationDetailController,
  inspectUserConversationsController,
  listAuditLogController,
  listNotificationsController,
  listUsersController,
  markAllNotificationsReadController,
  resetPlatformDataController,
  resetUserUsageController,
  rolloverBillingPeriodController,
  updateNotificationController,
  updatePlatformBudgetController,
  updateUserController,
} from '../controllers/admin.controller.js';
import { authenticateJWT } from '../middleware/auth.js';
import { requireRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import {
  bulkLimitsSchema,
  createUserSchema,
  idParamSchema,
  overviewQuerySchema,
  resetPlatformDataSchema,
  resetUserUsageSchema,
  rolloverBillingPeriodSchema,
  updateNotificationSchema,
  updatePlatformBudgetSchema,
  updateUserSchema,
  userConversationsQuerySchema,
} from '../validators/admin.validator.js';

const adminRouter = Router();

adminRouter.use(authenticateJWT, requireRole(ROLES.ADMIN));

adminRouter.get('/overview', validate({ query: overviewQuerySchema }), getOverviewController);

adminRouter.get('/users', listUsersController);
adminRouter.post('/users', validate({ body: createUserSchema }), createUserController);
adminRouter.get('/users/:id', validate({ params: idParamSchema }), getUserProfileController);
adminRouter.patch(
  '/users/:id',
  validate({ params: idParamSchema, body: updateUserSchema }),
  updateUserController
);
adminRouter.post(
  '/users/:id/reset-usage',
  validate({ params: idParamSchema, body: resetUserUsageSchema }),
  resetUserUsageController
);
adminRouter.get(
  '/users/:id/conversations',
  validate({ params: idParamSchema, query: userConversationsQuerySchema }),
  inspectUserConversationsController
);

adminRouter.get(
  '/conversations/:id',
  validate({ params: idParamSchema }),
  inspectConversationDetailController
);

adminRouter.post('/limits/bulk', validate({ body: bulkLimitsSchema }), bulkLimitsController);
adminRouter.patch(
  '/platform-budget',
  validate({ body: updatePlatformBudgetSchema }),
  updatePlatformBudgetController
);
adminRouter.post(
  '/billing-period/rollover',
  validate({ body: rolloverBillingPeriodSchema }),
  rolloverBillingPeriodController
);

adminRouter.get('/notifications', listNotificationsController);
adminRouter.post('/notifications/mark-all-read', markAllNotificationsReadController);
adminRouter.patch(
  '/notifications/:id',
  validate({ params: idParamSchema, body: updateNotificationSchema }),
  updateNotificationController
);

adminRouter.get('/audit-log', listAuditLogController);
adminRouter.post(
  '/reset-platform-data',
  validate({ body: resetPlatformDataSchema }),
  resetPlatformDataController
);

export { adminRouter };
