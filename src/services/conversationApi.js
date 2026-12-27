import { apiUrl } from './apiUrl.js';

export class ConversationApiError extends Error {
  constructor(message, code = 'CONVERSATION_REQUEST_FAILED') {
    super(message);
    this.name = 'ConversationApiError';
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      credentials: 'include',
      signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ConversationApiError('Could not connect to conversation history. Check that the backend is running.');
  }

  if (response.status === 204) return null;

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ConversationApiError('The conversation service returned an unexpected response.');
  }
  if (!response.ok) {
    throw new ConversationApiError(
      payload?.error?.message ?? 'The conversation request could not be completed.',
      payload?.error?.code ?? 'CONVERSATION_REQUEST_FAILED',
    );
  }
  return payload;
}

export async function listConversations(search, { signal } = {}) {
  const query = search ? `?q=${encodeURIComponent(search)}` : '';
  return (await request(`/api/conversations${query}`, { signal })).conversations;
}

export async function getConversation(id, { signal } = {}) {
  return (await request(`/api/conversations/${encodeURIComponent(id)}`, { signal })).conversation;
}

export async function updateConversation(id, changes) {
  return (await request(`/api/conversations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: changes,
  })).conversation;
}

export async function deleteConversation(id) {
  await request(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
