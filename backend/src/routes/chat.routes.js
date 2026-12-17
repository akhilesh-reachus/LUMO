import { Router } from 'express';
import {
  deleteConversationController,
  getChatBootstrapController,
  getConversationController,
  listConversationsController,
  sendChatController,
  setMessageFeedbackController,
  updateConversationController,
} from '../controllers/chat.controller.js';
import { authenticateJWT } from '../middleware/auth.js';
import { chatRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  conversationIdParamSchema,
  feedbackSchema,
  listConversationsQuerySchema,
  messageIdParamSchema,
  sendChatSchema,
  updateConversationSchema,
} from '../validators/chat.validator.js';

const chatRouter = Router();

chatRouter.use(authenticateJWT);

chatRouter.get('/bootstrap', getChatBootstrapController);
chatRouter.post('/send', chatRateLimiter, validate({ body: sendChatSchema }), sendChatController);

chatRouter.get(
  '/conversations',
  validate({ query: listConversationsQuerySchema }),
  listConversationsController
);
chatRouter.get(
  '/conversations/:id',
  validate({ params: conversationIdParamSchema }),
  getConversationController
);
chatRouter.patch(
  '/conversations/:id',
  validate({ params: conversationIdParamSchema, body: updateConversationSchema }),
  updateConversationController
);
chatRouter.delete(
  '/conversations/:id',
  validate({ params: conversationIdParamSchema }),
  deleteConversationController
);

chatRouter.patch(
  '/messages/:id/feedback',
  validate({ params: messageIdParamSchema, body: feedbackSchema }),
  setMessageFeedbackController
);

export { chatRouter };
