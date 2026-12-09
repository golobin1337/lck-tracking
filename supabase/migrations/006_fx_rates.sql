-- ============================================================
-- Migration 006 — Cotações de câmbio por dia (fx_rates)
-- Guarda a cotação <moeda>→BRL de cada dia para converter o gasto do Meta Ads
-- (contas em USD/EUR) com a cotação do dia, igual à UTMify — em vez de um valor
-- fixo. Dado NÃO é por usuário (é cotação de mercado), só global.
-- ============================================================

create table if not exists fx_rates (
  currency   text not null,            -- ex.: 'USD', 'EUR'
  rate_date  date not null,            -- dia (fuso São Paulo) da cotação
  rate       numeric(12,4) not null,   -- 1 <currency> = rate BRL
  source     text,                     -- fonte usada (awesomeapi, ptax, ...)
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  primary key (currency, rate_date)
);

alter table fx_rates enable row level security;

-- Leitura liberada p/ autenticados (cotação de mercado, não sensível).
-- Escrita: nenhuma policy → só service_role (o helper usa o client admin).
do $$
begin
  if not exists (
    select 1 from pg_policies where tablename = 'fx_rates' and policyname = 'fx read'
  ) then
    create policy "fx read" on fx_rates for select using (auth.role() = 'authenticated');
  end if;
end $$;

-- updated_at automático (reusa a função da 001, se existir).
do $$
begin
  if exists (select 1 from pg_proc where proname = 'set_updated_at')
     and not exists (select 1 from pg_trigger where tgname = 'fx_rates_set_updated_at') then
    create trigger fx_rates_set_updated_at
      before update on fx_rates
      for each row execute function set_updated_at();
  end if;
end $$;
