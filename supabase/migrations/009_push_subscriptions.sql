-- ============================================================
-- 009 — Inscrições de Web Push (notificação de venda no celular)
-- Tabela isolada: guarda os dispositivos que querem receber push.
-- Não altera nenhuma tabela existente.
-- ============================================================

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subs_user on push_subscriptions (user_id);

-- RLS ligada; sem policies → só o service_role (servidor) acessa, igual às
-- demais tabelas de integração.
alter table push_subscriptions enable row level security;
