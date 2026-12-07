-- Independent public market-data cache. Never alters pe_stock_snapshots or Auth.
create table public.pe_eps_reports(
 report_id text primary key,stock_id text not null check(stock_id~'^[0-9]{4,6}[A-Z]{0,2}$'),provider text not null,
 published_at timestamptz not null,obtained_at timestamptz not null default now(),payload jsonb not null check(jsonb_typeof(payload)='object')
);
create index pe_eps_reports_stock_date on public.pe_eps_reports(stock_id,published_at desc);
create table public.pe_eps_cache(
 stock_id text primary key check(stock_id~'^[0-9]{4,6}[A-Z]{0,2}$'),stock jsonb not null,years integer[] not null,
 payload jsonb not null default '{}'::jsonb,attempted_at timestamptz,successful_at timestamptz
);
create table public.pe_eps_runs(
 id bigint generated always as identity primary key,stock_id text,mode text not null,status text not null,created_at timestamptz not null default now(),
 latency_ms integer not null default 0,requests integer not null default 0,paid_requests integer not null default 0,failures jsonb not null default '[]',queries jsonb not null default '[]'
);
create table public.pe_eps_budget(bucket text not null,period text not null,used integer not null default 0,primary key(bucket,period));
create table public.pe_eps_config(name text primary key,value jsonb not null);
insert into public.pe_eps_config values('limits','{"daily_stocks":20,"daily_free_runs":500,"actor_daily_runs":30,"daily_paid_requests":0,"cache_minutes":15}'::jsonb);
alter table public.pe_eps_reports enable row level security;
alter table public.pe_eps_cache enable row level security;
alter table public.pe_eps_runs enable row level security;
alter table public.pe_eps_budget enable row level security;
alter table public.pe_eps_config enable row level security;
create policy public_verified_eps_read on public.pe_eps_reports for select to anon,authenticated using((payload->>'verified')::boolean is true);
create policy public_eps_cache_read on public.pe_eps_cache for select to anon,authenticated using(true);
revoke all on public.pe_eps_reports,public.pe_eps_cache,public.pe_eps_runs,public.pe_eps_budget,public.pe_eps_config from anon,authenticated;
grant select on public.pe_eps_reports,public.pe_eps_cache to anon,authenticated;
grant all on public.pe_eps_reports,public.pe_eps_cache,public.pe_eps_runs,public.pe_eps_budget,public.pe_eps_config to service_role;
grant usage,select on sequence public.pe_eps_runs_id_seq to service_role;
create function public.pe_eps_take_budget(p_bucket text,p_period text,p_limit integer) returns boolean
language plpgsql security invoker set search_path=public as $$
declare n integer;
begin
 if p_limit<1 then return false;end if;
 insert into public.pe_eps_budget(bucket,period,used) values(p_bucket,p_period,1)
 on conflict(bucket,period) do update set used=pe_eps_budget.used+1 where pe_eps_budget.used<p_limit returning used into n;
 return n is not null;
end;$$;
revoke all on function public.pe_eps_take_budget(text,text,integer) from public,anon,authenticated;
grant execute on function public.pe_eps_take_budget(text,text,integer) to service_role;
create extension if not exists pg_cron;
create extension if not exists pg_net;
