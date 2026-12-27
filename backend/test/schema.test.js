import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Supabase schema enables RLS without public policies and enforces conversation ownership', async () => {
  const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');

  for (const table of ['conversations', 'messages', 'user_preferences']) {
    assert.match(schema, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
  }
  assert.doesNotMatch(schema, /\bcreate\s+policy\b/i);
  assert.match(schema, /foreign key \(conversation_id, owner_id\)[\s\S]*references public\.conversations \(id, owner_id\)/i);
  assert.match(schema, /unique \(owner_id, client_message_id\)/i);
  assert.match(schema, /grant usage on schema public to service_role/i);
  assert.match(schema, /grant all privileges on table public\.conversations to service_role/i);
});
