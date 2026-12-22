create schema if not exists priv;
grant usage on schema priv to authenticated;
alter function public.is_lid(uuid) set schema priv;
alter function public.zaak_eigenaar() set schema priv;
revoke execute on function priv.zaak_eigenaar() from public, anon, authenticated;
revoke execute on function priv.is_lid(uuid) from public, anon;
grant execute on function priv.is_lid(uuid) to authenticated;
