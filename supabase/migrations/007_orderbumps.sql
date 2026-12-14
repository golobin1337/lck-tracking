-- ============================================================
-- Migration 007 — Order bumps por venda
-- A Wiapy manda os order bumps COMPRADOS em checkout.orderbump[] (cada um
-- com id, title, amount em centavos). Guardamos a contagem e o valor total
-- (em BRL) por compra para agregar por anúncio sem reparsear o webhook_raw.
-- NÃO-DESTRUTIVA. Rodar DEPOIS da 006.
-- ============================================================

-- Quantidade de order bumps comprados nesta venda (0 = nenhum).
alter table purchases add column if not exists orderbumps int not null default 0;

-- Valor somado dos order bumps desta venda, em BRL.
alter table purchases add column if not exists orderbump_valor numeric(12, 2) not null default 0;

-- Itens dos order bumps comprados: [{ id, title, valor }] (valor em BRL).
-- Permite ranking/breakdown por NOME do bump sem reparsear o webhook_raw.
alter table purchases add column if not exists orderbump_itens jsonb;
