import {
  getChatBootstrap,
  getUserConversationDetail,
  listUserConversations,
  sendChatMessage,
  setMessageFeedback,
  softDeleteUserConversation,
  updateUserConversation,
} from '../services/chat.service.js';

export async function getChatBootstrapController(req, res) {
  const data = await getChatBootstrap(req.user.id);
  res.status(200).json({
    success: true,
    data,
  });
}

export async function sendChatController(req, res) {
  const headerKey = req.get('Idempotency-Key');
  const data = await sendChatMessage({
    userId: req.user.id,
    conversationId: req.validated.body.conversationId ?? null,
    prompt: req.validated.body.prompt,
    model: req.validated.body.model,
    idempotencyKey: req.validated.body.idempotencyKey || headerKey || null,
  });
  res.status(200).json({
    success: true,
    data,
  });
}

export async function listConversationsController(req, res) {
  const conversations = await listUserConversations(req.user.id, req.validated.query);
  res.status(200).json({
    success: true,
    data: { conversations },
  });
}

export async function getConversationController(req, res) {
  const conversation = await getUserConversationDetail(req.user.id, req.validated.params.id);
  res.status(200).json({
    success: true,
    data: { conversation },
  });
}

export async function updateConversationController(req, res) {
  const conversation = await updateUserConversation(
    req.user.id,
    req.validated.params.id,
    req.validated.body
  );
  res.status(200).json({
    success: true,
    data: { conversation },
  });
}

export async function deleteConversationController(req, res) {
  const result = await softDeleteUserConversation(req.user.id, req.validated.params.id);
  res.status(200).json({
    success: true,
    data: result,
  });
}

export async function setMessageFeedbackController(req, res) {
  const result = await setMessageFeedback(
    req.user.id,
    req.validated.params.id,
    req.validated.body.feedback
  );
  res.status(200).json({
    success: true,
    data: result,
  });
}
