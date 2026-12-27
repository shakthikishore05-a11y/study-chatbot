import { apiUrl } from './apiUrl.js';

export class ChatApiError extends Error {
  constructor(message, code = 'CHAT_REQUEST_FAILED') {
    super(message);
    this.name = 'ChatApiError';
    this.code = code;
  }
}

function parseEvent(block) {
  let event = 'message';
  const data = [];

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const separator = line.indexOf(':');
    const field = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? '' : line.slice(separator + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    if (field === 'data') data.push(value);
  }

  if (data.length === 0) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) };
  } catch {
    throw new ChatApiError('NOVA received an invalid response from the chat service.', 'INVALID_STREAM');
  }
}

export async function streamChat({
  message,
  conversationId,
  clientMessageId,
  assistantMessageId,
  signal,
  onStart,
  onDelta,
}) {
  let response;
  try {
    response = await fetch(apiUrl('/api/chat/stream'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ message, conversationId, clientMessageId, assistantMessageId }),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ChatApiError('Could not connect to NOVA. Check that the backend is running and try again.', 'CHAT_CONNECTION_FAILED');
  }

  if (!response.ok) {
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ChatApiError('The chat service returned an unexpected error.', 'CHAT_REQUEST_FAILED');
    }
    throw new ChatApiError(
      payload?.error?.message ?? 'NOVA could not complete your request.',
      payload?.error?.code ?? 'CHAT_REQUEST_FAILED',
    );
  }

  if (!response.body) {
    throw new ChatApiError('Streaming is not supported by this connection.', 'STREAM_UNAVAILABLE');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let responseText = '';
  let completion = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        const parsed = parseEvent(block);
        if (!parsed) continue;
        if (parsed.event === 'start') {
          onStart(parsed.data);
        } else if (parsed.event === 'delta' && typeof parsed.data.text === 'string') {
          responseText += parsed.data.text;
          onDelta(parsed.data.text);
        } else if (parsed.event === 'error') {
          throw new ChatApiError(
            parsed.data.message ?? 'NOVA could not complete your request.',
            parsed.data.code ?? 'CHAT_REQUEST_FAILED',
          );
        } else if (parsed.event === 'done') {
          completion = parsed.data;
        }
      }

      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }

  const finalEvent = buffer ? parseEvent(buffer) : null;
  if (finalEvent?.event === 'error') {
    throw new ChatApiError(finalEvent.data.message ?? 'NOVA could not complete your request.', finalEvent.data.code);
  }
  if (finalEvent?.event === 'delta' && typeof finalEvent.data.text === 'string') {
    responseText += finalEvent.data.text;
    onDelta(finalEvent.data.text);
  }
  if (finalEvent?.event === 'done') completion = finalEvent.data;
  if (!completion) {
    throw new ChatApiError('The response stream ended before NOVA finished.', 'INCOMPLETE_STREAM');
  }
  if (!responseText.trim()) {
    throw new ChatApiError('Gemini finished without returning a text response. Please try again.', 'EMPTY_RESPONSE');
  }
  return completion;
}
