import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { SupabaseConversationRepository } from '../src/repositories/SupabaseConversationRepository.js';
import { AppError } from '../src/utils/AppError.js';
import { FakeSupabaseClient } from '../test-support/FakeSupabaseClient.js';

const configured = {
  apiKey: 'test-key',
  model: 'gemini-helium',
  port: 5000,
  corsOrigins: ['http://localhost:5173'],
};

function chatPayload(message, values = {}) {
  return {
    message,
    clientMessageId: randomUUID(),
    assistantMessageId: randomUUID(),
    ...values,
  };
}

async function startServer(t, options) {
  const conversationRepository = options.conversationRepository
    ?? new SupabaseConversationRepository(new FakeSupabaseClient());
  const server = createApp({ ...options, conversationRepository }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('application refuses to start without persistent storage configured', () => {
  assert.throws(
    () => createApp({ appConfig: configured }),
    /configured conversation repository is required/i,
  );
});

test('health reports server and configured Gemini model without disclosing credentials', async (t) => {
  const baseUrl = await startServer(t, { appConfig: configured });
  const response = await fetch(`${baseUrl}/api/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, {
    status: 'ok',
    model: 'gemini-helium',
    geminiConfigured: true,
    databaseMode: 'supabase',
    databaseStatus: 'connected',
  });
  assert.equal(JSON.stringify(body).includes('test-key'), false);
});

test('empty chat messages are rejected before calling Gemini', async (t) => {
  let called = false;
  const baseUrl = await startServer(t, {
    appConfig: configured,
    geminiService: { streamChat: async () => { called = true; } },
  });
  const response = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' }),
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error.code, 'EMPTY_MESSAGE');
  assert.equal(called, false);
});

test('stream endpoint forwards context and streams text and completion events', async (t) => {
  let receivedRequest;
  const geminiService = {
    async streamChat(request) {
      receivedRequest = request;
      return (async function* events() {
        yield { event_type: 'interaction.created', interaction: { id: 'not-forwarded' } };
        yield { event_type: 'step.delta', delta: { type: 'text', text: 'The answer is ' } };
        yield { event_type: 'step.delta', delta: { type: 'text', text: '42.' } };
        yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
      }());
    },
  };
  const baseUrl = await startServer(t, { appConfig: configured, geminiService });
  const response = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'What was the answer?',
      clientMessageId: randomUUID(),
      assistantMessageId: randomUUID(),
    }),
  });
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type').startsWith('text/event-stream'), true);
  assert.match(body, /event: delta\ndata: \{"text":"The answer is "\}/);
  assert.match(body, /event: done\ndata: \{"conversation":\{"id":/);
  assert.match(body, /"assistantMessage":\{"id":/);
  assert.equal(receivedRequest.message, 'What was the answer?');
  assert.deepEqual(receivedRequest.history, []);
});

test('Gemini initialization failures preserve the conversation ID in a safe stream error', async (t) => {
  const geminiService = {
    async streamChat() {
      throw new AppError(502, 'GEMINI_UNAVAILABLE', 'NOVA could not reach Gemini. Please try again shortly.');
    },
  };
  const baseUrl = await startServer(t, { appConfig: configured, geminiService });
  const response = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload('Hello')),
  });
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(body, /event: start/);
  assert.match(body, /event: error\ndata: \{"code":"GEMINI_UNAVAILABLE"/);
  assert.equal(body.includes('test-key'), false);
});

test('Gemini failures during a stream are sent as sanitized SSE errors', async (t) => {
  const geminiService = {
    async streamChat() {
      return (async function* events() {
        yield { event_type: 'step.delta', delta: { type: 'text', text: 'Partial response' } };
        yield { event_type: 'error', error: { status: 429, message: 'provider detail' } };
      }());
    },
  };
  const baseUrl = await startServer(t, { appConfig: configured, geminiService });
  const response = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload('Hello')),
  });
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(body, /event: delta/);
  assert.match(body, /event: error\ndata: \{"code":"GEMINI_RATE_LIMITED"/);
  assert.equal(body.includes('provider detail'), false);
});

test('chat API reports missing credentials and validates message IDs', async (t) => {
  const baseUrl = await startServer(t, {
    appConfig: { ...configured, apiKey: '' },
    geminiService: { streamChat: async () => { throw new Error('must not be called'); } },
  });
  const unconfiguredResponse = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload('Hello')),
  });
  const unconfiguredBody = await unconfiguredResponse.text();

  assert.equal(unconfiguredResponse.status, 200);
  assert.match(unconfiguredBody, /event: start/);
  assert.match(unconfiguredBody, /event: error\ndata: \{"code":"GEMINI_NOT_CONFIGURED"/);

  const invalidIdResponse = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload('Hello', { clientMessageId: 'not-a-uuid' })),
  });
  const invalidIdBody = await invalidIdResponse.json();

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(invalidIdBody.error.code, 'INVALID_MESSAGE_ID');
});

test('chat route rate-limits repeated requests by client IP', async (t) => {
  const geminiService = {
    async streamChat() {
      return (async function* events() {
        yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
      }());
    },
  };
  const baseUrl = await startServer(t, { appConfig: configured, geminiService });
  const responses = await Promise.all(Array.from({ length: 21 }, () => fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload('Rate limit test')),
  })));
  const limited = responses.filter((response) => response.status === 429);
  const [limitBody] = await Promise.all(limited.map((response) => response.json()));

  assert.equal(limited.length, 1);
  assert.equal(limitBody.error.code, 'RATE_LIMITED');
});
