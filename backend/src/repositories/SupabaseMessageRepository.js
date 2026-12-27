import { AppError } from '../utils/AppError.js';
import { runSupabaseQuery } from '../utils/supabaseQuery.js';

const MESSAGE_FIELDS = 'id,conversation_id,owner_id,client_message_id,role,content,created_at';

function toMessage(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    clientMessageId: row.client_message_id,
    role: row.role,
    text: row.content,
    createdAt: row.created_at,
  };
}

export class SupabaseMessageRepository {
  constructor(supabaseClient) {
    if (!supabaseClient?.from) {
      throw new TypeError('A configured Supabase client is required.');
    }
    this.supabase = supabaseClient;
  }

  async getMessages(ownerId, conversationId) {
    const conversation = await runSupabaseQuery(this.supabase
      .from('conversations')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('id', conversationId)
      .maybeSingle());
    if (!conversation) return null;

    const rows = await runSupabaseQuery(this.supabase
      .from('messages')
      .select(MESSAGE_FIELDS)
      .eq('owner_id', ownerId)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true }));
    return rows.map(toMessage);
  }

  async saveMessage({ ownerId, conversationId, clientMessageId, role, text }) {
    const conversation = await runSupabaseQuery(this.supabase
      .from('conversations')
      .select('id')
      .eq('owner_id', ownerId)
      .eq('id', conversationId)
      .maybeSingle());
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }

    let row = await this.findMessage(ownerId, clientMessageId);
    if (row) {
      row = await this.updateExistingMessage({ row, ownerId, conversationId, role, text });
    } else {
      try {
        row = await runSupabaseQuery(this.supabase
          .from('messages')
          .insert({
            owner_id: ownerId,
            conversation_id: conversationId,
            client_message_id: clientMessageId,
            role,
            content: text,
          })
          .select(MESSAGE_FIELDS)
          .single());
      } catch (error) {
        if (error.code !== 'MESSAGE_ID_CONFLICT') throw error;
        const concurrentRow = await this.findMessage(ownerId, clientMessageId);
        if (!concurrentRow) throw error;
        row = await this.updateExistingMessage({
          row: concurrentRow,
          ownerId,
          conversationId,
          role,
          text,
        });
      }
    }

    await this.touchConversation(ownerId, conversationId);
    return toMessage(row);
  }

  async findMessage(ownerId, clientMessageId) {
    return runSupabaseQuery(this.supabase
      .from('messages')
      .select(MESSAGE_FIELDS)
      .eq('owner_id', ownerId)
      .eq('client_message_id', clientMessageId)
      .maybeSingle());
  }

  async updateExistingMessage({ row, ownerId, conversationId, role, text }) {
    if (
      row.conversation_id !== conversationId
      || row.role !== role
      || (role === 'user' && row.content !== text)
    ) {
      throw new AppError(409, 'MESSAGE_ID_CONFLICT', 'This message could not be saved. Start a new chat and try again.');
    }
    if (role !== 'assistant') return row;

    return runSupabaseQuery(this.supabase
      .from('messages')
      .update({ content: text })
      .eq('owner_id', ownerId)
      .eq('id', row.id)
      .select(MESSAGE_FIELDS)
      .single());
  }

  async touchConversation(ownerId, conversationId) {
    const row = await runSupabaseQuery(this.supabase
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('owner_id', ownerId)
      .eq('id', conversationId)
      .select('id')
      .maybeSingle());
    if (!row) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }
}
