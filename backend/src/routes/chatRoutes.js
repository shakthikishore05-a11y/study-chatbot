import { Router } from 'express';
import { createChatController } from '../controllers/chatController.js';
import { validateChatRequest } from '../middleware/validateChatRequest.js';

export function createChatRoutes(dependencies) {
  const router = Router();
  router.post('/stream', validateChatRequest, createChatController(dependencies));
  return router;
}
