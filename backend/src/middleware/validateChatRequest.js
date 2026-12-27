import { AppError } from '../utils/AppError.js';

const MAX_MESSAGE_LENGTH = 12_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateChatRequest(req, res, next) {
  const body = req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError(400, 'INVALID_REQUEST', 'Send a JSON object with a message.'));
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return next(new AppError(400, 'EMPTY_MESSAGE', 'Enter a message before sending.'));
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return next(new AppError(413, 'MESSAGE_TOO_LARGE', 'Messages must be 12,000 characters or fewer.'));
  }

  const conversationId = body.conversationId ?? null;
  if (conversationId !== null && (typeof conversationId !== 'string' || !UUID_PATTERN.test(conversationId))) {
    return next(new AppError(400, 'INVALID_CONVERSATION_ID', 'Conversation ID is invalid.'));
  }

  const clientMessageId = body.clientMessageId;
  const assistantMessageId = body.assistantMessageId;
  if (typeof clientMessageId !== 'string' || !UUID_PATTERN.test(clientMessageId)) {
    return next(new AppError(400, 'INVALID_MESSAGE_ID', 'Message ID is invalid.'));
  }
  if (typeof assistantMessageId !== 'string' || !UUID_PATTERN.test(assistantMessageId)) {
    return next(new AppError(400, 'INVALID_MESSAGE_ID', 'Assistant message ID is invalid.'));
  }

  res.locals.chatRequest = { message, conversationId, clientMessageId, assistantMessageId };
  return next();
}
