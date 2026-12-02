-- Apply to the NEW, independent PE Lab Supabase project only.
begin;
create table if not exists public.pe_stock_snapshots (
  owner_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  snapshot jsonb not null,
  stock jsonb not null,
  end_year integer not null check(end_year between 1990 and 2100),
  fetched_at timestamptz not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key(owner_id,key),
  constraint valid_snapshot check (
    snapshot->>'schema' in ('pe-lab/1', 'pe-lab/2')
    and jsonb_typeof(snapshot->'raw')='object'
    and stock=snapshot->'stock'
    and end_year=(snapshot->>'endYear')::integer
    and fetched_at=(snapshot->>'fetchedAt')::timestamptz
    and key=(stock->>'id')||':'||end_year::text
    and octet_length(snapshot::text)<=20971520
  )
);
create index if not exists pe_stock_owner_date on public.pe_stock_snapshots(owner_id,fetched_at desc,key);
alter table public.pe_stock_snapshots enable row level security;
alter table public.pe_stock_snapshots force row level security;
revoke all on public.pe_stock_snapshots from anon;
grant select,insert,update,delete on public.pe_stock_snapshots to authenticated;
drop policy if exists pe_own_records on public.pe_stock_snapshots;
create policy pe_own_records on public.pe_stock_snapshots for all to authenticated
  using ((select auth.uid())=owner_id)
  with check ((select auth.uid())=owner_id);
create or replace function public.pe_stock_revision() returns trigger
language plpgsql set search_path='' as $$
begin
  if TG_OP='INSERT' then new.revision:=1;
  else new.revision:=old.revision+1; end if;
  new.updated_at:=now();
  return new;
end;
$$;
revoke all on function public.pe_stock_revision() from public;
drop trigger if exists pe_stock_version on public.pe_stock_snapshots;
create trigger pe_stock_version before insert or update on public.pe_stock_snapshots
  for each row execute function public.pe_stock_revision();
commit;
