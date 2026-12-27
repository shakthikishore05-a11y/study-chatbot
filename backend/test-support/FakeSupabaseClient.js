import { randomUUID } from 'node:crypto';

function likeExpression(pattern) {
  let expression = '^';
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (character === '\\' && index + 1 < pattern.length) {
      index += 1;
      expression += pattern[index].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } else if (character === '%') {
      expression += '.*';
    } else if (character === '_') {
      expression += '.';
    } else {
      expression += character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`${expression}$`, 'i');
}

class FakeQuery {
  constructor(database, table) {
    this.database = database;
    this.table = table;
    this.operation = 'select';
    this.values = null;
    this.filters = [];
    this.orders = [];
    this.maximum = Infinity;
  }

  select() {
    return this;
  }

  eq(field, value) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  ilike(field, pattern) {
    const matcher = likeExpression(pattern);
    this.filters.push((row) => matcher.test(row[field] ?? ''));
    return this;
  }

  in(field, values) {
    const allowed = new Set(values);
    this.filters.push((row) => allowed.has(row[field]));
    return this;
  }

  order(field, { ascending = true } = {}) {
    this.orders.push({ field, ascending });
    return this;
  }

  limit(maximum) {
    this.maximum = maximum;
    return this;
  }

  insert(values) {
    this.operation = 'insert';
    this.values = Array.isArray(values) ? values : [values];
    return this;
  }

  update(values) {
    this.operation = 'update';
    this.values = values;
    return this;
  }

  delete() {
    this.operation = 'delete';
    return this;
  }

  single() {
    return this.execute('single');
  }

  maybeSingle() {
    return this.execute('maybeSingle');
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }

  async execute(singleMode = null) {
    const rows = this.database.tables[this.table];
    if (!rows) {
      return { data: null, error: { code: 'PGRST205', message: 'Missing relation.' } };
    }

    if (this.operation === 'insert') {
      for (const values of this.values) {
        const row = {
          id: randomUUID(),
          created_at: new Date().toISOString(),
          ...values,
        };
        if (this.table === 'conversations') {
          Object.assign(row, { is_pinned: false, is_favorite: false, updated_at: row.created_at });
        }
        if (this.table === 'messages') {
          const duplicate = rows.some((existing) => (
            existing.owner_id === row.owner_id
            && existing.client_message_id === row.client_message_id
          ));
          const conversation = this.database.tables.conversations.find((existing) => (
            existing.id === row.conversation_id && existing.owner_id === row.owner_id
          ));
          if (duplicate) return { data: null, error: { code: '23505', message: 'Duplicate message.' } };
          if (!conversation) return { data: null, error: { code: '23503', message: 'Missing conversation.' } };
        }
        rows.push(row);
      }
      return this.result(this.values.map((value) => rows.find((row) => row.id === value.id) ?? rows.at(-1)), singleMode);
    }

    let matching = rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.operation === 'update') {
      const timestamp = new Date().toISOString();
      for (const row of matching) {
        Object.assign(row, this.values);
        if (this.table === 'conversations' || this.table === 'user_preferences') row.updated_at = timestamp;
      }
    } else if (this.operation === 'delete') {
      const removedIds = new Set(matching.map((row) => row.id));
      this.database.tables[this.table] = rows.filter((row) => !removedIds.has(row.id));
      if (this.table === 'conversations') {
        this.database.tables.messages = this.database.tables.messages.filter((row) => !removedIds.has(row.conversation_id));
      }
    }

    if (this.orders.length) {
      matching.sort((left, right) => {
        for (const { field, ascending } of this.orders) {
          if (left[field] === right[field]) continue;
          return (left[field] < right[field] ? -1 : 1) * (ascending ? 1 : -1);
        }
        return 0;
      });
    }
    matching = matching.slice(0, this.maximum);
    return this.result(matching, singleMode);
  }

  result(rows, singleMode) {
    if (singleMode === 'single') {
      return rows.length === 1
        ? { data: rows[0], error: null }
        : { data: null, error: { code: 'PGRST116', message: 'Expected one row.' } };
    }
    if (singleMode === 'maybeSingle') {
      return rows.length <= 1
        ? { data: rows[0] ?? null, error: null }
        : { data: null, error: { code: 'PGRST116', message: 'Expected zero or one row.' } };
    }
    return { data: rows, error: null };
  }
}

export class FakeSupabaseClient {
  tables = {
    conversations: [],
    messages: [],
    user_preferences: [],
  };

  from(table) {
    return new FakeQuery(this, table);
  }
}
