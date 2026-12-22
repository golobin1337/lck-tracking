-- ============================================================
-- 008 — Ordem manual das ofertas
-- Adiciona `sort_order` em offers para o usuário reordenar o seletor/listas.
-- Backfill: numera pela data de criação (0,1,2…) por usuário.
-- ============================================================

alter table offers add column if not exists sort_order int;

update offers o
set sort_order = s.rn
from (
  select
    id,
    (row_number() over (partition by user_id order by created_at)) - 1 as rn
  from offers
) s
where o.id = s.id and o.sort_order is null;

create index if not exists idx_offers_sort on offers (user_id, sort_order);
