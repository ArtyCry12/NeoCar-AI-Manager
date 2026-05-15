-- OMNI-COMM v1.0 core schema (service role only from backend)

create extension if not exists "pgcrypto";

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  telegram_chat_id bigint not null unique,
  contact_name text,
  username text,
  channel text not null default 'telegram',
  ai_paused boolean not null default false,
  user_message_count int not null default 0,
  lead_score numeric(6, 2),
  qualification jsonb,
  qualification_done boolean not null default false,
  consecutive_ai_failures int not null default 0,
  crm_deal_id text,
  crm_contact_id text,
  crm_pushed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists messages_session_created_idx
  on public.messages (session_id, created_at desc);

create table if not exists public.escalations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  score_at_escalation numeric(6, 2),
  reason text not null,
  escalated_at timestamptz not null default now(),
  manager_reminder_24h_sent_at timestamptz,
  user_followup_48h_sent_at timestamptz,
  manager_last_reply_at timestamptz
);

create index if not exists escalations_session_idx
  on public.escalations (session_id, escalated_at desc);

create index if not exists escalations_open_idx
  on public.escalations (escalated_at)
  where manager_last_reply_at is null;

create table if not exists public.queued_leads (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  notify_at timestamptz not null,
  kind text not null default 'after_hours',
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists queued_leads_notify_idx
  on public.queued_leads (notify_at)
  where processed_at is null;

alter table public.sessions enable row level security;
alter table public.messages enable row level security;
alter table public.escalations enable row level security;
alter table public.queued_leads enable row level security;
