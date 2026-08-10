create table if not exists public.quick_export_groups (
  id text primary key,
  name text not null unique check (char_length(trim(name)) between 1 and 50),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quick_export_products (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.quick_export_templates (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.quick_export_saved_proposals (
  id text primary key,
  payload jsonb not null,
  saved_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.quick_export_saved_direct_quotes (
  id text primary key,
  group_id text references public.quick_export_groups(id) on update cascade on delete restrict,
  payload jsonb not null,
  saved_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.quick_export_settings (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists quick_export_saved_proposals_saved_at_idx
  on public.quick_export_saved_proposals(saved_at desc);
create index if not exists quick_export_saved_direct_quotes_saved_at_idx
  on public.quick_export_saved_direct_quotes(saved_at desc);
create index if not exists quick_export_saved_direct_quotes_group_id_idx
  on public.quick_export_saved_direct_quotes(group_id);

create or replace function public.quick_export_set_updated_at()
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

drop trigger if exists quick_export_groups_set_updated_at on public.quick_export_groups;
create trigger quick_export_groups_set_updated_at
before update on public.quick_export_groups
for each row execute function public.quick_export_set_updated_at();

drop trigger if exists quick_export_products_set_updated_at on public.quick_export_products;
create trigger quick_export_products_set_updated_at
before update on public.quick_export_products
for each row execute function public.quick_export_set_updated_at();

drop trigger if exists quick_export_templates_set_updated_at on public.quick_export_templates;
create trigger quick_export_templates_set_updated_at
before update on public.quick_export_templates
for each row execute function public.quick_export_set_updated_at();

drop trigger if exists quick_export_saved_proposals_set_updated_at on public.quick_export_saved_proposals;
create trigger quick_export_saved_proposals_set_updated_at
before update on public.quick_export_saved_proposals
for each row execute function public.quick_export_set_updated_at();

drop trigger if exists quick_export_saved_direct_quotes_set_updated_at on public.quick_export_saved_direct_quotes;
create trigger quick_export_saved_direct_quotes_set_updated_at
before update on public.quick_export_saved_direct_quotes
for each row execute function public.quick_export_set_updated_at();

drop trigger if exists quick_export_settings_set_updated_at on public.quick_export_settings;
create trigger quick_export_settings_set_updated_at
before update on public.quick_export_settings
for each row execute function public.quick_export_set_updated_at();

alter table public.quick_export_groups enable row level security;
alter table public.quick_export_products enable row level security;
alter table public.quick_export_templates enable row level security;
alter table public.quick_export_saved_proposals enable row level security;
alter table public.quick_export_saved_direct_quotes enable row level security;
alter table public.quick_export_settings enable row level security;

revoke all on table
  public.quick_export_groups,
  public.quick_export_products,
  public.quick_export_templates,
  public.quick_export_saved_proposals,
  public.quick_export_saved_direct_quotes,
  public.quick_export_settings
from anon, authenticated;

grant select, insert, update, delete on table
  public.quick_export_groups,
  public.quick_export_products,
  public.quick_export_templates,
  public.quick_export_saved_proposals,
  public.quick_export_saved_direct_quotes,
  public.quick_export_settings
to service_role;

revoke all on function public.quick_export_set_updated_at() from public, anon, authenticated;
grant execute on function public.quick_export_set_updated_at() to service_role;

insert into public.quick_export_groups (id, name, sort_order)
values
  ('default-group-a', 'A组', 10),
  ('default-group-b', 'B组', 20)
on conflict (id) do nothing;
