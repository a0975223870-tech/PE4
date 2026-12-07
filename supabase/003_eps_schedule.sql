-- Requested daily public-EPS refresh, 06:00 Asia/Taipei (22:00 UTC).
-- Token is generated inside Vault and never returned to the browser or source code.
do $$
declare token text;
begin
 select decrypted_secret into token from vault.decrypted_secrets where name='pe_eps_daily_token';
 if token is null then
  token:=encode(extensions.gen_random_bytes(32),'hex');
  perform vault.create_secret(token,'pe_eps_daily_token','PE Lab daily EPS refresh only');
 end if;
 insert into public.pe_eps_config(name,value) values('cron_sha256',to_jsonb(encode(extensions.digest(token,'sha256'),'hex')))
 on conflict(name) do update set value=excluded.value;
end;$$;
select cron.schedule('pe-lab-eps-daily','0 22 * * *',$job$
 select net.http_post(url:='https://dupefyklehempjamioxs.supabase.co/functions/v1/eps-search',
 headers:=jsonb_build_object('Content-Type','application/json','apikey','sb_publishable_WOMQQlqnGBWIa_iP91iOiw_Bw0FzYl6','x-pe-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='pe_eps_daily_token')),
 body:='{"mode":"scheduled"}'::jsonb,timeout_milliseconds:=10000);
$job$);
