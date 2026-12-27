import { AppError } from '../utils/AppError.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SEARCH_LENGTH = 100;

export function validateConversationId(req, res, next) {
  if (!UUID_PATTERN.test(req.params.id ?? '')) {
    return next(new AppError(400, 'INVALID_CONVERSATION_ID', 'Conversation ID is invalid.'));
  }
  return next();
}

export function validateConversationSearch(req, res, next) {
  const search = req.query.q ?? '';
  if (typeof search !== 'string' || search.length > MAX_SEARCH_LENGTH) {
    return next(new AppError(400, 'INVALID_SEARCH', 'Search must be 100 characters or fewer.'));
  }
  res.locals.searchQuery = search.trim();
  return next();
}

export function validateConversationUpdate(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError(400, 'INVALID_REQUEST', 'Send a JSON object with conversation changes.'));
  }

  const changes = {};
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((key) => !['title', 'isPinned', 'isFavorite'].includes(key))) {
    return next(new AppError(400, 'INVALID_CONVERSATION_UPDATE', 'Only title, isPinned, and isFavorite can be updated.'));
  }

  if (Object.hasOwn(body, 'title')) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
      return next(new AppError(400, 'INVALID_TITLE', 'Conversation titles must contain 1 to 120 characters.'));
    }
    changes.title = body.title.trim();
  }

  for (const key of ['isPinned', 'isFavorite']) {
    if (!Object.hasOwn(body, key)) continue;
    if (typeof body[key] !== 'boolean') {
      return next(new AppError(400, 'INVALID_CONVERSATION_UPDATE', `${key} must be true or false.`));
    }
    changes[key] = body[key];
  }

  res.locals.conversationChanges = changes;
  return next();
}
