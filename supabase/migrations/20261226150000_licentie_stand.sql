-- Bonnie binnen Claude heeft geen login per zaak. Die versie vraagt de stand hier op, via de Supabase-koppeling van de beheerder.
alter table beheer.licenties add column gezien_op timestamptz;

create function beheer.stand(p_code text, p_mail text) returns jsonb
language plpgsql set search_path = '' as $$
declare l beheer.licenties;
begin
  select * into l from beheer.licenties
    where case when btrim(coalesce(p_code, '')) <> '' then code = upper(btrim(p_code)) else lower(mail) = lower(btrim(p_mail)) end;
  if not found then return null; end if;
  if l.gezien_op is null then update beheer.licenties set gezien_op = now() where id = l.id; end if;
  return jsonb_build_object('code', l.code, 'status', l.status,
    'tot', coalesce((l.laatste_dag + 1)::timestamp at time zone 'Europe/Amsterdam', '9999-12-31'));
end $$;

create or replace function beheer.overzicht() returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'licenties', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'code', l.code, 'mail', l.mail, 'naam', coalesce(nullif(l.naam, ''), z.naam, ''),
        'dag', l.laatste_dag, 'status', l.status, 'pauze', l.gepauzeerd_op,
        'zaak', coalesce(z.naam, case when l.gezien_op is not null then 'Bonnie in Claude' end),
        'over', l.laatste_dag - beheer.vandaag()) order by l.gemaakt desc), '[]')
      from beheer.licenties l left join public.zaken z on z.id = l.zaak_id),
    'zonder', (select coalesce(jsonb_agg(jsonb_build_object(
        'naam', z.naam, 'mail', u.email, 'proef', (z.proef_tot at time zone 'Europe/Amsterdam')::date,
        'over', ceil(extract(epoch from z.proef_tot - now()) / 86400)) order by z.gemaakt desc), '[]')
      from public.zaken z join auth.users u on u.id = z.owner
      where not exists (select 1 from beheer.licenties l where l.zaak_id = z.id)))
$$;
revoke execute on all functions in schema beheer from public, anon, authenticated;
