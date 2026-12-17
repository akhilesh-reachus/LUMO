import { env, isAnthropicConfigured } from '../config/env.js';
import {
  bulkManageLimits,
  createUserByAdmin,
  getAdminOverview,
  getUserProfileForAdmin,
  inspectConversationDetail,
  inspectUserConversations,
  listAuditLog,
  listEnrichedUsers,
  listNotifications,
  markAllNotificationsRead,
  resetPlatformData,
  resetUserUsageByAdmin,
  rolloverBillingPeriod,
  updateNotification,
  updatePlatformBudget,
  updateUserByAdmin,
} from '../services/admin.service.js';

export async function getOverviewController(req, res) {
  const data = await getAdminOverview(req.validated.query.range, {
    claudeConfigured: isAnthropicConfigured(env),
  });
  res.status(200).json({ success: true, data });
}

export async function listUsersController(_req, res) {
  const users = await listEnrichedUsers();
  res.status(200).json({ success: true, data: { users } });
}

export async function createUserController(req, res) {
  const user = await createUserByAdmin({
    adminId: req.user.id,
    adminName: req.user.fullName,
    ...req.validated.body,
  });
  res.status(201).json({ success: true, data: { user } });
}

export async function getUserProfileController(req, res) {
  const data = await getUserProfileForAdmin(req.validated.params.id);
  res.status(200).json({ success: true, data });
}

export async function updateUserController(req, res) {
  const data = await updateUserByAdmin({
    adminId: req.user.id,
    adminName: req.user.fullName,
    targetUserId: req.validated.params.id,
    ...req.validated.body,
  });
  res.status(200).json({ success: true, data });
}

export async function resetUserUsageController(req, res) {
  const data = await resetUserUsageByAdmin({
    adminId: req.user.id,
    adminName: req.user.fullName,
    targetUserId: req.validated.params.id,
    reason: req.validated.body?.reason,
  });
  res.status(200).json({ success: true, data });
}

export async function bulkLimitsController(req, res) {
  const users = await bulkManageLimits({
    adminId: req.user.id,
    adminName: req.user.fullName,
    ...req.validated.body,
  });
  res.status(200).json({ success: true, data: { users } });
}

export async function updatePlatformBudgetController(req, res) {
  const budget = await updatePlatformBudget({
    adminId: req.user.id,
    adminName: req.user.fullName,
    ...req.validated.body,
  });
  res.status(200).json({ success: true, data: { budget } });
}

export async function rolloverBillingPeriodController(req, res) {
  const data = await rolloverBillingPeriod({
    adminId: req.user.id,
    adminName: req.user.fullName,
    ...req.validated.body,
  });
  res.status(200).json({ success: true, data });
}

export async function inspectUserConversationsController(req, res) {
  const conversations = await inspectUserConversations(
    req.validated.params.id,
    req.validated.query
  );
  res.status(200).json({ success: true, data: { conversations } });
}

export async function inspectConversationDetailController(req, res) {
  const data = await inspectConversationDetail(req.validated.params.id);
  res.status(200).json({ success: true, data });
}

export async function listNotificationsController(_req, res) {
  const notifications = await listNotifications();
  res.status(200).json({ success: true, data: { notifications } });
}

export async function updateNotificationController(req, res) {
  const notification = await updateNotification(req.validated.params.id, req.validated.body);
  res.status(200).json({ success: true, data: { notification } });
}

export async function markAllNotificationsReadController(_req, res) {
  const data = await markAllNotificationsRead();
  res.status(200).json({ success: true, data });
}

export async function listAuditLogController(_req, res) {
  const auditLog = await listAuditLog();
  res.status(200).json({ success: true, data: { auditLog } });
}

export async function resetPlatformDataController(req, res) {
  const data = await resetPlatformData({
    adminId: req.user.id,
    adminName: req.user.fullName,
    confirmation: req.validated.body.confirmation,
  });
  res.status(200).json({ success: true, data });
}
