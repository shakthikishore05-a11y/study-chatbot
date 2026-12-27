import { AppError } from '../utils/AppError.js';
import { SupabaseMessageRepository } from './SupabaseMessageRepository.js';
import { runSupabaseQuery } from '../utils/supabaseQuery.js';

const CONVERSATION_FIELDS = 'id,owner_id,title,is_pinned,is_favorite,created_at,updated_at';

function toConversation(row) {
  return {
    id: row.id,
    title: row.title,
    isPinned: row.is_pinned,
    isFavorite: row.is_favorite,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function searchPattern(search) {
  return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
}

export class SupabaseConversationRepository {
  mode = 'supabase';

  constructor(supabaseClient, messageRepository = new SupabaseMessageRepository(supabaseClient)) {
    if (!supabaseClient?.from) {
      throw new TypeError('A configured Supabase client is required.');
    }
    this.supabase = supabaseClient;
    this.messages = messageRepository;
  }

  async healthCheck(ownerId) {
    await runSupabaseQuery(this.supabase
      .from('conversations')
      .select('id')
      .eq('owner_id', ownerId)
      .limit(1));
    return true;
  }

  async createConversation({ ownerId, title }) {
    const row = await runSupabaseQuery(this.supabase
      .from('conversations')
      .insert({ owner_id: ownerId, title })
      .select(CONVERSATION_FIELDS)
      .single());
    return toConversation(row);
  }

  async listConversations(ownerId, search = '') {
    const term = search.trim();
    if (!term) {
      const rows = await runSupabaseQuery(this.supabase
        .from('conversations')
        .select(CONVERSATION_FIELDS)
        .eq('owner_id', ownerId)
        .order('is_pinned', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(100));
      return rows.map(toConversation);
    }

    const pattern = searchPattern(term);
    const [titleMatches, messageMatches] = await Promise.all([
      runSupabaseQuery(this.supabase
        .from('conversations')
        .select('id')
        .eq('owner_id', ownerId)
        .ilike('title', pattern)
        .limit(100)),
      runSupabaseQuery(this.supabase
        .from('messages')
        .select('conversation_id')
        .eq('owner_id', ownerId)
        .ilike('content', pattern)
        .limit(1000)),
    ]);
    const ids = [...new Set([
      ...titleMatches.map((row) => row.id),
      ...messageMatches.map((row) => row.conversation_id),
    ])];
    if (ids.length === 0) return [];

    const rows = await runSupabaseQuery(this.supabase
      .from('conversations')
      .select(CONVERSATION_FIELDS)
      .eq('owner_id', ownerId)
      .in('id', ids)
      .order('is_pinned', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(100));
    return rows.map(toConversation);
  }

  async getConversation(ownerId, id) {
    const row = await runSupabaseQuery(this.supabase
      .from('conversations')
      .select(CONVERSATION_FIELDS)
      .eq('owner_id', ownerId)
      .eq('id', id)
      .maybeSingle());
    return row ? toConversation(row) : null;
  }

  getMessages(ownerId, conversationId) {
    return this.messages.getMessages(ownerId, conversationId);
  }

  saveMessage(message) {
    return this.messages.saveMessage(message);
  }

  async updateConversation(ownerId, id, changes) {
    const update = {};
    if (Object.hasOwn(changes, 'title')) update.title = changes.title;
    if (Object.hasOwn(changes, 'isPinned')) update.is_pinned = changes.isPinned;
    if (Object.hasOwn(changes, 'isFavorite')) update.is_favorite = changes.isFavorite;

    const row = await runSupabaseQuery(this.supabase
      .from('conversations')
      .update(update)
      .eq('owner_id', ownerId)
      .eq('id', id)
      .select(CONVERSATION_FIELDS)
      .maybeSingle());
    if (!row) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    return toConversation(row);
  }

  async deleteConversation(ownerId, id) {
    const row = await runSupabaseQuery(this.supabase
      .from('conversations')
      .delete()
      .eq('owner_id', ownerId)
      .eq('id', id)
      .select('id')
      .maybeSingle());
    if (!row) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }
}
