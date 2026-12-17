-- ============================================================================
-- Caixinhas (ThoughtsBoxes) — Schema Relacional + Híbrido JSONB para PostgreSQL
-- Compatível com Supabase (Auth + PostgREST Data API + Row Level Security)
-- ============================================================================

-- 1. Função utilitária para atualizar updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Tabela de Caixinhas (Árvore Infinita via auto-relacionamento parent_id)
create table if not exists public.boxes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid references public.boxes(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  icon text not null default '📦',
  color text not null default 'blue',
  description text not null default '',
  expanded boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_boxes_user_id on public.boxes (user_id);
create index if not exists idx_boxes_parent_id on public.boxes (parent_id);
create index if not exists idx_boxes_user_parent on public.boxes (user_id, parent_id, sort_order);

create trigger trg_boxes_updated_at
  before update on public.boxes
  for each row execute function public.set_updated_at();

-- 3. Tabela de Blocos dentro das Caixinhas (Modelo Híbrido: Relacional + JSONB)
create table if not exists public.box_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  box_id uuid not null references public.boxes(id) on delete cascade,
  block_type text not null check (block_type in ('text', 'calc', 'table', 'checklist')),
  title text not null default '',
  position integer not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_box_blocks_user_id on public.box_blocks (user_id);
create index if not exists idx_box_blocks_box_id on public.box_blocks (box_id, position);
create index if not exists idx_box_blocks_payload_gin on public.box_blocks using gin (payload);

create trigger trg_box_blocks_updated_at
  before update on public.box_blocks
  for each row execute function public.set_updated_at();

-- 4. Dívidas Futuras Certas (ex: aluguel, seguro, contas fixas)
create table if not exists public.fixed_debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  box_id uuid references public.boxes(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  amount numeric(12,2) not null check (amount >= 0),
  due_date date not null,
  recurrence text not null default 'monthly' check (recurrence in ('once', 'monthly', 'installment')),
  paid boolean not null default false,
  paid_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fixed_debts_user_paid on public.fixed_debts (user_id, paid, due_date);
create index if not exists idx_fixed_debts_box_id on public.fixed_debts (box_id);

create trigger trg_fixed_debts_updated_at
  before update on public.fixed_debts
  for each row execute function public.set_updated_at();

-- 5. Histórico de Entradas e Saídas
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  box_id uuid references public.boxes(id) on delete set null,
  tx_type text not null check (tx_type in ('income', 'expense')),
  title text not null check (char_length(trim(title)) > 0),
  amount numeric(12,2) not null check (amount >= 0),
  tx_date date not null default current_date,
  note text not null default '',
  source_debt_id uuid references public.fixed_debts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date on public.transactions (user_id, tx_date desc);
create index if not exists idx_transactions_box_id on public.transactions (box_id);
create index if not exists idx_transactions_source_debt_id on public.transactions (source_debt_id);

create trigger trg_transactions_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- 6. Planos Opcionais / Simulador ("Posso ou não fazer?")
create table if not exists public.optional_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  box_id uuid references public.boxes(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  amount numeric(12,2) not null check (amount >= 0),
  installments integer not null default 1 check (installments >= 1),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  simulated boolean not null default true,
  status text not null default 'considering' check (status in ('considering', 'approved', 'discarded')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_optional_plans_user_id on public.optional_plans (user_id);
create index if not exists idx_optional_plans_box_id on public.optional_plans (box_id);

create trigger trg_optional_plans_updated_at
  before update on public.optional_plans
  for each row execute function public.set_updated_at();

-- 7. Preferências do Usuário
create table if not exists public.user_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  theme text not null default 'light' check (theme in ('light', 'dark')),
  sim_mode text not null default 'monthly' check (sim_mode in ('monthly', 'total')),
  updated_at timestamptz not null default now()
);

create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Permissões explícitas para a Data API (sem exposição ao papel anon)
-- ============================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on table
  public.boxes,
  public.box_blocks,
  public.transactions,
  public.fixed_debts,
  public.optional_plans,
  public.user_preferences
to authenticated;

-- ============================================================================
-- Row Level Security (RLS) — Isolamento estrito por usuário no Postgres
-- ============================================================================
alter table public.boxes enable row level security;
alter table public.box_blocks enable row level security;
alter table public.transactions enable row level security;
alter table public.fixed_debts enable row level security;
alter table public.optional_plans enable row level security;
alter table public.user_preferences enable row level security;

-- Helper macro pattern: SELECT, INSERT, UPDATE (com USING + WITH CHECK), DELETE

-- boxes
create policy "boxes_select_own" on public.boxes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "boxes_insert_own" on public.boxes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "boxes_update_own" on public.boxes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "boxes_delete_own" on public.boxes
  for delete to authenticated using ((select auth.uid()) = user_id);

-- box_blocks
create policy "box_blocks_select_own" on public.box_blocks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "box_blocks_insert_own" on public.box_blocks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "box_blocks_update_own" on public.box_blocks
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "box_blocks_delete_own" on public.box_blocks
  for delete to authenticated using ((select auth.uid()) = user_id);

-- transactions
create policy "transactions_select_own" on public.transactions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "transactions_insert_own" on public.transactions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "transactions_update_own" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "transactions_delete_own" on public.transactions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- fixed_debts
create policy "fixed_debts_select_own" on public.fixed_debts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "fixed_debts_insert_own" on public.fixed_debts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "fixed_debts_update_own" on public.fixed_debts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "fixed_debts_delete_own" on public.fixed_debts
  for delete to authenticated using ((select auth.uid()) = user_id);

-- optional_plans
create policy "optional_plans_select_own" on public.optional_plans
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "optional_plans_insert_own" on public.optional_plans
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "optional_plans_update_own" on public.optional_plans
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "optional_plans_delete_own" on public.optional_plans
  for delete to authenticated using ((select auth.uid()) = user_id);

-- user_preferences
create policy "user_preferences_select_own" on public.user_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_preferences_insert_own" on public.user_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_preferences_update_own" on public.user_preferences
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "user_preferences_delete_own" on public.user_preferences
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ============================================================================
-- Views Analíticas (security_invoker = true respeita o RLS do usuário)
-- ============================================================================

-- Árvore hierárquica completa com Recursive CTE (profundidade e caminho)
create or replace view public.v_box_tree
with (security_invoker = true) as
with recursive tree as (
  select
    b.id,
    b.user_id,
    b.parent_id,
    b.id as root_id,
    b.title,
    b.icon,
    b.color,
    0 as depth,
    b.title as full_path,
    array[b.sort_order] as sort_path
  from public.boxes b
  where b.parent_id is null

  union all

  select
    c.id,
    c.user_id,
    c.parent_id,
    t.root_id,
    c.title,
    c.icon,
    c.color,
    t.depth + 1 as depth,
    t.full_path || ' › ' || c.title as full_path,
    t.sort_path || c.sort_order as sort_path
  from public.boxes c
  join tree t on c.parent_id = t.id
)
select
  id,
  user_id,
  parent_id,
  root_id,
  title,
  icon,
  color,
  depth,
  full_path,
  sort_path
from tree;

-- Resumo financeiro consolidado diretamente no PostgreSQL
create or replace view public.v_finance_summary
with (security_invoker = true) as
with tx_agg as (
  select
    user_id,
    coalesce(sum(case when tx_type = 'income' then amount else 0 end), 0) as total_income,
    coalesce(sum(case when tx_type = 'expense' then amount else 0 end), 0) as total_expense
  from public.transactions
  group by user_id
),
debt_agg as (
  select
    user_id,
    coalesce(sum(case when not paid then amount else 0 end), 0) as pending_fixed_debts
  from public.fixed_debts
  group by user_id
),
plan_agg as (
  select
    user_id,
    coalesce(sum(case when simulated then amount else 0 end), 0) as simulated_total_impact,
    coalesce(sum(case when simulated then amount / greatest(installments, 1) else 0 end), 0) as simulated_monthly_impact
  from public.optional_plans
  group by user_id
)
select
  u.user_id,
  coalesce(t.total_income, 0) as total_income,
  coalesce(t.total_expense, 0) as total_expense,
  coalesce(t.total_income, 0) - coalesce(t.total_expense, 0) as current_balance,
  coalesce(d.pending_fixed_debts, 0) as pending_fixed_debts,
  (coalesce(t.total_income, 0) - coalesce(t.total_expense, 0)) - coalesce(d.pending_fixed_debts, 0) as free_balance,
  coalesce(p.simulated_monthly_impact, 0) as simulated_monthly_impact,
  coalesce(p.simulated_total_impact, 0) as simulated_total_impact
from (select (select auth.uid()) as user_id) u
left join tx_agg t on t.user_id = u.user_id
left join debt_agg d on d.user_id = u.user_id
left join plan_agg p on p.user_id = u.user_id;

grant select on public.v_box_tree, public.v_finance_summary to authenticated;

-- ============================================================================
-- Realtime (atualização instantânea entre PC, tablet e celular)
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array['boxes', 'box_blocks', 'fixed_debts', 'transactions', 'optional_plans', 'user_preferences']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end;
$$;
