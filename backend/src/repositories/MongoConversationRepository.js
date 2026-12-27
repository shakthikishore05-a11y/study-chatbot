import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegExp } from '../utils/escapeRegExp.js';

function serializeConversation(document) {
  return {
    id: document._id.toString(),
    title: document.title,
    isPinned: document.isPinned,
    isFavorite: document.isFavorite,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

function serializeMessage(document) {
  return {
    id: document._id.toString(),
    conversationId: document.conversationId.toString(),
    clientMessageId: document.clientMessageId,
    role: document.role,
    text: document.content,
    createdAt: document.createdAt,
  };
}

export class MongoConversationRepository {
  mode = 'mongodb';

  constructor({ conversations = Conversation, messages = Message } = {}) {
    this.conversations = conversations;
    this.messages = messages;
  }

  async createConversation({ ownerId, title }) {
    const document = await this.conversations.create({ ownerId, title });
    return serializeConversation(document);
  }

  async listConversations(ownerId, search = '') {
    const filter = { ownerId };
    const term = search.trim();
    if (term) {
      const matchingMessages = await this.messages.distinct('conversationId', {
        ownerId,
        content: { $regex: escapeRegExp(term), $options: 'i' },
      });
      const titlePattern = new RegExp(escapeRegExp(term), 'i');
      filter.$or = [
        { title: titlePattern },
        { _id: { $in: matchingMessages } },
      ];
    }

    const documents = await this.conversations
      .find(filter)
      .sort({ isPinned: -1, updatedAt: -1 })
      .limit(100)
      .lean();
    return documents.map(serializeConversation);
  }

  async getConversation(ownerId, id) {
    const document = await this.conversations.findOne({ _id: id, ownerId }).lean();
    return document ? serializeConversation(document) : null;
  }

  async getMessages(ownerId, conversationId) {
    const conversationExists = await this.conversations.exists({ _id: conversationId, ownerId });
    if (!conversationExists) return null;
    const documents = await this.messages
      .find({ ownerId, conversationId })
      .sort({ createdAt: 1 })
      .lean();
    return documents.map(serializeMessage);
  }

  async saveMessage({ ownerId, conversationId, clientMessageId, role, text }) {
    const conversation = await this.conversations.findOne({ _id: conversationId, ownerId }).select('_id');
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }

    const existing = await this.messages.findOne({ ownerId, clientMessageId });
    if (existing) {
      if (
        existing.conversationId.toString() !== conversationId
        || existing.role !== role
        || (role === 'user' && existing.content !== text)
      ) {
        throw new AppError(409, 'MESSAGE_ID_CONFLICT', 'This message could not be saved. Start a new chat and try again.');
      }
      if (role === 'assistant') existing.content = text;
      await existing.save();
      await this.conversations.updateOne({ _id: conversationId, ownerId }, { $set: { updatedAt: new Date() } });
      return serializeMessage(existing);
    }

    try {
      const document = await this.messages.create({
        ownerId,
        conversationId,
        clientMessageId,
        role,
        content: text,
      });
      await this.conversations.updateOne({ _id: conversationId, ownerId }, { $set: { updatedAt: document.createdAt } });
      return serializeMessage(document);
    } catch (error) {
      if (error?.code === 11000) {
        throw new AppError(409, 'MESSAGE_ID_CONFLICT', 'This message could not be saved. Please retry the request.');
      }
      throw error;
    }
  }

  async updateConversation(ownerId, id, changes) {
    const document = await this.conversations.findOneAndUpdate(
      { _id: id, ownerId },
      { $set: { ...changes, updatedAt: new Date() } },
      { new: true, runValidators: true },
    ).lean();
    if (!document) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return serializeConversation(document);
  }

  async deleteConversation(ownerId, id) {
    const conversation = await this.conversations.findOne({ _id: id, ownerId }).select('_id');
    if (!conversation) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    await this.messages.deleteMany({ ownerId, conversationId: id });
    await this.conversations.deleteOne({ _id: id, ownerId });
  }
}
