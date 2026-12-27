import assert from 'node:assert/strict';
import test from 'node:test';
import { createGeminiService, toGeminiAppError } from '../src/services/geminiService.js';

test('Gemini service sends stateless conversation context to the configured model', async () => {
  let request;
  let options;
  const sdk = {
    interactions: {
      async create(params, requestOptions) {
        request = params;
        options = requestOptions;
        return (async function* events() {
          yield { event_type: 'step.delta', delta: { type: 'text', text: 'Hello' } };
        }());
      },
    },
  };
  const controller = new AbortController();
  const service = createGeminiService({
    apiKey: 'test-key',
    model: 'gemini-helium',
    client: sdk,
  });

  const stream = await service.streamChat({
    message: 'What was my first question?',
    history: [
      { role: 'user', text: 'Remember this: 42.' },
      { role: 'assistant', text: 'I will remember 42.' },
    ],
    signal: controller.signal,
  });
  const events = [];
  for await (const event of stream) events.push(event);

  assert.equal(request.model, 'gemini-helium');
  assert.equal(request.store, false);
  assert.equal(request.stream, true);
  assert.deepEqual(request.input.map((step) => step.type), ['user_input', 'model_output', 'user_input']);
  assert.equal(request.input[0].content[0].text, 'Remember this: 42.');
  assert.equal(request.input[2].content[0].text, 'What was my first question?');
  assert.equal(options.fetchOptions.signal, controller.signal);
  assert.equal(events[0].delta.text, 'Hello');
});

test('Gemini service reports missing API configuration explicitly', async () => {
  const service = createGeminiService({ apiKey: '', model: 'gemini-helium' });
  await assert.rejects(
    service.streamChat({ message: 'Hello' }),
    { code: 'GEMINI_NOT_CONFIGURED', status: 503 },
  );
});

test('provider errors are converted to safe, actionable API errors', () => {
  const rateLimitError = toGeminiAppError({ status: 429 });
  const authError = toGeminiAppError({ status: 403 });

  assert.equal(rateLimitError.status, 429);
  assert.equal(rateLimitError.code, 'GEMINI_RATE_LIMITED');
  assert.equal(authError.status, 502);
  assert.equal(authError.code, 'GEMINI_AUTH_FAILED');
  assert.notEqual(authError.message, 'undefined');
});
