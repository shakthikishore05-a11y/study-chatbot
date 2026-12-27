create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  title varchar(120) not null check (char_length(btrim(title)) between 1 and 120),
  is_pinned boolean not null default false,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  owner_id uuid not null,
  client_message_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 500000),
  created_at timestamptz not null default now(),
  constraint messages_conversation_owner_fk
    foreign key (conversation_id, owner_id)
    references public.conversations (id, owner_id)
    on delete cascade,
  constraint messages_owner_client_message_unique
    unique (owner_id, client_message_id)
);

create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique,
  preferences jsonb not null default '{}'::jsonb
    check (jsonb_typeof(preferences) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists conversations_owner_pinned_updated_idx
  on public.conversations (owner_id, is_pinned desc, updated_at desc);

create index if not exists messages_owner_conversation_created_idx
  on public.messages (owner_id, conversation_id, created_at);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists conversations_set_updated_at on public.conversations;
create trigger conversations_set_updated_at
before update on public.conversations
for each row execute function public.set_updated_at();

drop trigger if exists user_preferences_set_updated_at on public.user_preferences;
create trigger user_preferences_set_updated_at
before update on public.user_preferences
for each row execute function public.set_updated_at();

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.user_preferences enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.conversations to service_role;
grant all privileges on table public.messages to service_role;
grant all privileges on table public.user_preferences to service_role;
grant usage, select on all sequences in schema public to service_role;
