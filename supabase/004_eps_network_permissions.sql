-- Only the backend and database scheduler may issue outbound requests.
-- pg_net is non-relocatable; retain its queues and extension intact.
revoke usage on schema net from public,anon,authenticated;
revoke execute on all functions in schema net from public,anon,authenticated;
grant usage on schema net to service_role,postgres;
grant execute on all functions in schema net to service_role,postgres;
