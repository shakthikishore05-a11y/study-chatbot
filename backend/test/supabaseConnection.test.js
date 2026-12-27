import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { connectSupabase, createSupabaseClient } from '../src/config/supabase.js';
import { FakeSupabaseClient } from '../test-support/FakeSupabaseClient.js';

test('Supabase client requires backend URL and secret key', () => {
  assert.throws(
    () => createSupabaseClient({ url: '', secretKey: '' }),
    (error) => error.status === 503 && error.code === 'DATABASE_NOT_CONFIGURED',
  );
});

test('Supabase client rejects an invalid project URL without leaking configuration', () => {
  assert.throws(
    () => createSupabaseClient({ url: 'not-a-url', secretKey: 'test-secret-key' }),
    (error) => error.code === 'INVALID_SUPABASE_URL' && !error.message.includes('test-secret-key'),
  );
});

test('Supabase client is created from backend-only connection settings', () => {
  const client = createSupabaseClient({
    url: 'https://project-id.supabase.co',
    secretKey: `sb_secret_${'x'.repeat(32)}`,
  });
  assert.equal(typeof client.from, 'function');
});

test('Supabase connection verifies access and returns the conversation repository', async () => {
  const client = new FakeSupabaseClient();
  const repository = await connectSupabase(client, randomUUID());

  assert.equal(repository.mode, 'supabase');
  assert.equal(await repository.healthCheck(randomUUID()), true);
});

test('Supabase connection failures return a safe service error', async () => {
  const client = {
    from() {
      const query = {
        select() { return this; },
        eq() { return this; },
        limit() { return { data: null, error: { code: 'PGRST205', message: 'private endpoint detail' } }; },
      };
      return query;
    },
  };

  await assert.rejects(
    connectSupabase(client, randomUUID()),
    (error) => {
      assert.equal(error.status, 503);
      assert.equal(error.code, 'DATABASE_UNAVAILABLE');
      assert.equal(error.message.includes('private endpoint detail'), false);
      return true;
    },
  );
});
