import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { SupabaseConversationRepository } from '../src/repositories/SupabaseConversationRepository.js';
import { createConversationService } from '../src/services/conversationService.js';
import { FakeSupabaseClient } from '../test-support/FakeSupabaseClient.js';

const appConfig = {
  apiKey: 'test-key',
  model: 'gemini-helium',
  port: 5000,
  corsOrigins: ['http://localhost:5173'],
};

async function startServer(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function getEvents(body) {
  return body.split('\n\n').flatMap((block) => {
    const match = block.match(/^event: ([^\n]+)\ndata: (.+)$/);
    return match ? [{ name: match[1], data: JSON.parse(match[2]) }] : [];
  });
}

test('chat turns persist, provide prior context, and support history operations within their owner', async (t) => {
  const repository = new SupabaseConversationRepository(new FakeSupabaseClient());
  const conversationService = createConversationService(repository);
  const geminiCalls = [];
  const geminiService = {
    async streamChat(request) {
      geminiCalls.push(request);
      return (async function* events() {
        yield { event_type: 'step.delta', delta: { type: 'text', text: `Answer ${geminiCalls.length}` } };
        yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
      }());
    },
  };
  const baseUrl = await startServer(t, {
    appConfig,
    conversationRepository: repository,
    conversationService,
    geminiService,
  });

  async function sendTurn(message, conversationId, cookie, ids = {}) {
    const payload = {
      message,
      conversationId,
      clientMessageId: ids.clientMessageId ?? randomUUID(),
      assistantMessageId: ids.assistantMessageId ?? randomUUID(),
    };
    const response = await fetch(`${baseUrl}/api/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(payload),
    });
    const body = await response.text();
    return { response, body, events: getEvents(body), ids: payload };
  }

  const firstTurn = await sendTurn('Explain photosynthesis');
  assert.equal(firstTurn.response.status, 200);
  const ownerCookie = firstTurn.response.headers.get('set-cookie').split(';', 1)[0];
  const started = firstTurn.events.find((event) => event.name === 'start');
  const completed = firstTurn.events.find((event) => event.name === 'done');
  assert.ok(started);
  assert.ok(completed);
  assert.equal(started.data.conversation.title, 'Explain photosynthesis');
  assert.equal('ownerId' in started.data.conversation, false);
  assert.equal(geminiCalls[0].history.length, 0);

  const conversationId = completed.data.conversation.id;
  const secondTurn = await sendTurn('What does chlorophyll do?', conversationId, ownerCookie);
  assert.equal(secondTurn.response.status, 200);
  assert.deepEqual(geminiCalls[1].history, [
    { role: 'user', text: 'Explain photosynthesis' },
    { role: 'assistant', text: 'Answer 1' },
  ]);

  const loadedResponse = await fetch(`${baseUrl}/api/conversations/${conversationId}`, {
    headers: { Cookie: ownerCookie },
  });
  const loaded = (await loadedResponse.json()).conversation;
  assert.equal(loadedResponse.status, 200);
  assert.deepEqual(loaded.messages.map((message) => message.role), ['user', 'assistant', 'user', 'assistant']);
  assert.deepEqual(loaded.messages.map((message) => message.text), [
    'Explain photosynthesis',
    'Answer 1',
    'What does chlorophyll do?',
    'Answer 2',
  ]);

  const regenerated = await sendTurn('Explain photosynthesis', conversationId, ownerCookie, firstTurn.ids);
  assert.equal(regenerated.response.status, 200);
  assert.deepEqual(geminiCalls[2].history, []);

  const searchResponse = await fetch(`${baseUrl}/api/conversations?q=chlorophyll`, {
    headers: { Cookie: ownerCookie },
  });
  const searchResult = await searchResponse.json();
  assert.equal(searchResponse.status, 200);
  assert.equal(searchResult.conversations.length, 1);
  assert.equal(searchResult.conversations[0].id, conversationId);

  const titleSearchResponse = await fetch(`${baseUrl}/api/conversations?q=Explain%20photosynthesis`, {
    headers: { Cookie: ownerCookie },
  });
  const titleSearch = await titleSearchResponse.json();
  assert.equal(titleSearchResponse.status, 200);
  assert.equal(titleSearch.conversations[0].id, conversationId);

  const updateResponse = await fetch(`${baseUrl}/api/conversations/${conversationId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ title: 'Plant biology', isPinned: true, isFavorite: true }),
  });
  const updated = (await updateResponse.json()).conversation;
  assert.equal(updateResponse.status, 200);
  assert.equal(updated.title, 'Plant biology');
  assert.equal(updated.isPinned, true);
  assert.equal(updated.isFavorite, true);

  const isolatedResponse = await fetch(`${baseUrl}/api/conversations/${conversationId}`);
  assert.equal(isolatedResponse.status, 404);
  const isolatedSearch = await fetch(`${baseUrl}/api/conversations?q=chlorophyll`);
  assert.deepEqual((await isolatedSearch.json()).conversations, []);

  const deleteResponse = await fetch(`${baseUrl}/api/conversations/${conversationId}`, {
    method: 'DELETE',
    headers: { Cookie: ownerCookie },
  });
  assert.equal(deleteResponse.status, 204);
  const deletedResponse = await fetch(`${baseUrl}/api/conversations/${conversationId}`, {
    headers: { Cookie: ownerCookie },
  });
  assert.equal(deletedResponse.status, 404);
});

test('incomplete Gemini responses never persist as assistant messages', async (t) => {
  const repository = new SupabaseConversationRepository(new FakeSupabaseClient());
  const baseUrl = await startServer(t, {
    appConfig,
    conversationRepository: repository,
    conversationService: createConversationService(repository),
    geminiService: {
      async streamChat() {
        return (async function* events() {
          yield { event_type: 'step.delta', delta: { type: 'text', text: 'Partial answer' } };
          yield { event_type: 'error', error: { status: 503 } };
        }());
      },
    },
  });
  const response = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'A question',
      clientMessageId: randomUUID(),
      assistantMessageId: randomUUID(),
    }),
  });
  const ownerCookie = response.headers.get('set-cookie').split(';', 1)[0];
  const events = getEvents(await response.text());
  const conversationId = events.find((event) => event.name === 'start').data.conversation.id;
  const loadedResponse = await fetch(`${baseUrl}/api/conversations/${conversationId}`, {
    headers: { Cookie: ownerCookie },
  });
  const loaded = (await loadedResponse.json()).conversation;

  assert.ok(events.some((event) => event.name === 'error'));
  assert.deepEqual(loaded.messages.map((message) => message.role), ['user']);
});

test('conversation titles and search text are safely bounded and validated', async (t) => {
  const repository = new SupabaseConversationRepository(new FakeSupabaseClient());
  const baseUrl = await startServer(t, {
    appConfig,
    conversationRepository: repository,
    conversationService: createConversationService(repository),
    geminiService: {
      async streamChat() {
        return (async function* events() {
          yield { event_type: 'step.delta', delta: { type: 'text', text: 'Safe response' } };
          yield { event_type: 'interaction.completed', interaction: { status: 'completed' } };
        }());
      },
    },
  });
  const response = await fetch(`${baseUrl}/api/conversations?q=${'x'.repeat(101)}`);
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.equal(body.error.code, 'INVALID_SEARCH');
});
