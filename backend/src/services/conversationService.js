import { AppError } from '../utils/AppError.js';

const MAX_CONTEXT_MESSAGES = 24;
const MAX_CONTEXT_CHARACTERS = 48_000;

function createTitle(text) {
  const words = text.trim().replace(/\s+/g, ' ');
  const points = Array.from(words);
  return points.length > 64 ? `${points.slice(0, 61).join('')}...` : words;
}

function boundedContext(messages, currentMessageId) {
  const context = [];
  let characters = 0;
  const currentMessageIndex = messages.findIndex((entry) => entry.clientMessageId === currentMessageId);
  const previousMessages = currentMessageIndex < 0 ? [] : messages.slice(0, currentMessageIndex);
  for (const message of previousMessages.reverse()) {
    if (context.length >= MAX_CONTEXT_MESSAGES || characters + message.text.length > MAX_CONTEXT_CHARACTERS) break;
    context.unshift({ role: message.role, text: message.text });
    characters += message.text.length;
  }
  return context;
}

export function createConversationService(repository) {
  return {
    async startTurn({ ownerId, conversationId, clientMessageId, message }) {
      const conversation = conversationId
        ? await repository.getConversation(ownerId, conversationId)
        : await repository.createConversation({ ownerId, title: createTitle(message) });

      if (!conversation) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }

      const userMessage = await repository.saveMessage({
        ownerId,
        conversationId: conversation.id,
        clientMessageId,
        role: 'user',
        text: message,
      });
      const messages = await repository.getMessages(ownerId, conversation.id);
      if (!messages) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }

      return {
        conversation: await repository.getConversation(ownerId, conversation.id),
        userMessage,
        history: boundedContext(messages, clientMessageId),
      };
    },

    async completeTurn({ ownerId, conversationId, clientMessageId, text }) {
      const assistantMessage = await repository.saveMessage({
        ownerId,
        conversationId,
        clientMessageId,
        role: 'assistant',
        text,
      });
      const conversation = await repository.getConversation(ownerId, conversationId);
      if (!conversation) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      }
      return { conversation, assistantMessage };
    },

    async list(ownerId, search) {
      return repository.listConversations(ownerId, search);
    },

    async get(ownerId, id) {
      const conversation = await repository.getConversation(ownerId, id);
      if (!conversation) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      const messages = await repository.getMessages(ownerId, id);
      if (!messages) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
      return { ...conversation, messages };
    },

    async update(ownerId, id, changes) {
      return repository.updateConversation(ownerId, id, changes);
    },

    async delete(ownerId, id) {
      return repository.deleteConversation(ownerId, id);
    },
  };
}
