-- ============================================================
-- Migration 005 — Suporte a múltiplas plataformas (Hotmart)
-- Cada oferta pode receber vendas de várias plataformas de checkout.
-- A Wiapy usa offers.webhook_token; a Hotmart usa offers.hotmart_token
-- (validado pelo header X-HOTMART-HOTTOK).
-- Valores do dashboard (purchases.valor) ficam SEMPRE em BRL (convertidos
-- na entrada); o valor/moeda originais ficam em valor_orig/moeda_orig.
-- NÃO-DESTRUTIVA. Rodar DEPOIS da 004.
-- ============================================================

-- Token da Hotmart por oferta (hottok).
alter table offers add column if not exists hotmart_token text;

-- Valor e moeda originais da transação (quando houve conversão p/ BRL).
alter table purchases add column if not exists valor_orig numeric(12, 2);
alter table purchases add column if not exists moeda_orig text;

-- Plataforma de origem da compra (wiapy, hotmart, …).
alter table purchases add column if not exists plataforma text;
