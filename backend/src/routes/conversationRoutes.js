import { Router } from 'express';
import { createConversationController } from '../controllers/conversationController.js';
import {
  validateConversationId,
  validateConversationSearch,
  validateConversationUpdate,
} from '../middleware/validateConversationRequest.js';

export function createConversationRoutes(conversationService) {
  const router = Router();
  const controller = createConversationController(conversationService);

  router.get('/', validateConversationSearch, controller.list);
  router.get('/:id', validateConversationId, controller.get);
  router.patch('/:id', validateConversationId, validateConversationUpdate, controller.update);
  router.delete('/:id', validateConversationId, controller.delete);

  return router;
}
