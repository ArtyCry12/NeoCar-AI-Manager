-- NeoCar Bot v2 session fields

alter table public.sessions
  add column if not exists ui_language text not null default 'ru',
  add column if not exists onboarding_done boolean not null default false,
  add column if not exists interest_stage text not null default 'cold',
  add column if not exists telegram_username text,
  add column if not exists client_profile jsonb not null default '{}'::jsonb,
  add column if not exists detected_goals jsonb not null default '[]'::jsonb,
  add column if not exists last_admin_notify_at timestamptz,
  add column if not exists last_client_nudge_at timestamptz,
  add column if not exists last_client_message_id bigint,
  add column if not exists last_tech_alert_at timestamptz,
  add column if not exists start_count int not null default 0;

alter table public.messages
  add column if not exists telegram_message_id bigint;

create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.sessions (id) on delete cascade,
  kind text not null,
  interest_stage text,
  payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_notifications_session_idx
  on public.admin_notifications (session_id, created_at desc);

alter table public.admin_notifications enable row level security;
