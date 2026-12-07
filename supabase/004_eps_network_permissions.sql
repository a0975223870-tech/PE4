-- Best-effort hardening where the executing role owns the grants.
-- Supabase-managed net objects can retain supabase_admin grants; verify below.
-- Do not expose the net schema through the Data API or change managed owners.
-- pg_net is non-relocatable; retain its queues and extension intact.
revoke usage on schema net from public,anon,authenticated;
revoke execute on all functions in schema net from public,anon,authenticated;
grant usage on schema net to service_role,postgres;
grant execute on all functions in schema net to service_role,postgres;
select has_schema_privilege('anon','net','USAGE') as anon_net_usage,
 has_function_privilege('anon','net.http_get(text,jsonb,jsonb,integer)','EXECUTE') as anon_http_execute;
