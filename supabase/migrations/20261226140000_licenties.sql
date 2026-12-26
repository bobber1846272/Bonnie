-- Licenties. Het schema beheer is niet bereikbaar via de API: alleen de licentiemaker
-- (via de Supabase-koppeling van de beheerder) kan hierbij.
create schema if not exists beheer;
revoke all on schema beheer from public, anon, authenticated;

create table beheer.licenties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  mail text not null,
  naam text not null default '',
  laatste_dag date,                       -- leeg = zonder einddatum
  status text not null default 'actief' check (status in ('actief','gepauzeerd','geblokkeerd')),
  gepauzeerd_op date,
  zaak_id uuid unique references public.zaken(id) on delete set null,
  gemaakt timestamptz not null default now()
);
create unique index licenties_mail on beheer.licenties (lower(mail));
alter table beheer.licenties enable row level security;

-- De kassa leest de stand uit zaken. Klanten mogen zaken wel lezen, niet wijzigen.
alter table public.zaken add column licentie_status text;
alter publication supabase_realtime add table public.zaken;

create function beheer.vandaag() returns date language sql stable set search_path = '' as
$$ select (now() at time zone 'Europe/Amsterdam')::date $$;

-- Elke wijziging van een licentie gaat meteen door naar de zaak
create function beheer.naar_zaak() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.zaak_id is not null and (tg_op = 'DELETE' or new.zaak_id is distinct from old.zaak_id) then
    update public.zaken set licentie_tot = null, licentie_status = null where id = old.zaak_id;
  end if;
  if tg_op <> 'DELETE' and new.zaak_id is not null then
    update public.zaken set licentie_status = new.status,
      licentie_tot = coalesce((new.laatste_dag + 1)::timestamp at time zone 'Europe/Amsterdam', '9999-12-31')
    where id = new.zaak_id;
  end if;
  return null;
end $$;
create trigger naar_zaak after insert or update or delete on beheer.licenties
  for each row execute function beheer.naar_zaak();

-- Een klant kan zichzelf geen proefperiode of licentie geven bij het aanmaken van een zaak
create function priv.zaak_schoon() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.proef_tot := now() + interval '30 days';
    new.licentie_tot := null;
    new.licentie_status := null;
  end if;
  return new;
end $$;
create trigger zaak_schoon before insert on public.zaken for each row execute function priv.zaak_schoon();

-- Nieuwe zaak: een klaarliggende licentie op dit e-mailadres wordt vanzelf gekoppeld
create function priv.zaak_licentie() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update beheer.licenties l set zaak_id = new.id
  where l.zaak_id is null
    and lower(l.mail) = (select lower(u.email) from auth.users u where u.id = new.owner and u.email_confirmed_at is not null);
  return null;
end $$;
create trigger zaak_licentie after insert on public.zaken for each row execute function priv.zaak_licentie();
revoke execute on function priv.zaak_schoon(), priv.zaak_licentie() from public, anon, authenticated;

create function beheer.overzicht() returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'licenties', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'code', l.code, 'mail', l.mail, 'naam', coalesce(nullif(l.naam, ''), z.naam, ''),
        'dag', l.laatste_dag, 'status', l.status, 'pauze', l.gepauzeerd_op, 'zaak', z.naam,
        'over', l.laatste_dag - beheer.vandaag()) order by l.gemaakt desc), '[]')
      from beheer.licenties l left join public.zaken z on z.id = l.zaak_id),
    'zonder', (select coalesce(jsonb_agg(jsonb_build_object(
        'naam', z.naam, 'mail', u.email, 'proef', (z.proef_tot at time zone 'Europe/Amsterdam')::date,
        'over', ceil(extract(epoch from z.proef_tot - now()) / 86400)) order by z.gemaakt desc), '[]')
      from public.zaken z join auth.users u on u.id = z.owner
      where not exists (select 1 from beheer.licenties l where l.zaak_id = z.id)))
$$;

-- p_maanden 0 = zonder einddatum
create function beheer.maak(p_mail text, p_naam text, p_maanden int) returns jsonb
language plpgsql set search_path = '' as $$
declare v_mail text := lower(btrim(p_mail)); v_zaak uuid; v_code text := ''; t text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
begin
  if v_mail !~ '^\S+@\S+\.\S+$' then raise exception 'Dit e-mailadres klopt niet.'; end if;
  if p_maanden not between 0 and 60 then raise exception 'Deze looptijd kan niet.'; end if;
  if exists (select 1 from beheer.licenties where lower(mail) = v_mail) then
    raise exception 'Dit e-mailadres heeft al een licentie. Gebruik Upgraden om die te verlengen.';
  end if;
  -- bytes 6 en 8 van een uuid zijn niet helemaal willekeurig
  for i in 0..14 loop
    if i not in (6, 8, 14) then v_code := v_code || substr(t, get_byte(b, i) % 32 + 1, 1); end if;
  end loop;
  select z.id into v_zaak from public.zaken z join auth.users u on u.id = z.owner
    where lower(u.email) = v_mail and not exists (select 1 from beheer.licenties l where l.zaak_id = z.id)
    order by z.gemaakt limit 1;
  insert into beheer.licenties (code, mail, naam, laatste_dag, zaak_id)
  values ('BN-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4), v_mail, btrim(coalesce(p_naam, '')),
    case when p_maanden > 0 then (beheer.vandaag() + make_interval(months => p_maanden))::date end, v_zaak);
  return beheer.overzicht();
end $$;

-- Pauze telt niet mee voor de looptijd: bij hervatten schuift de einddatum op
create function beheer.zet_status(p_id uuid, p_status text) returns jsonb
language plpgsql set search_path = '' as $$
begin
  update beheer.licenties set
    laatste_dag = laatste_dag + case when status = 'gepauzeerd' and p_status <> 'gepauzeerd' then beheer.vandaag() - gepauzeerd_op else 0 end,
    gepauzeerd_op = case when p_status <> 'gepauzeerd' then null when status = 'gepauzeerd' then gepauzeerd_op else beheer.vandaag() end,
    status = p_status
  where id = p_id;
  if not found then raise exception 'Deze licentie bestaat niet meer.'; end if;
  return beheer.overzicht();
end $$;

-- Verlengen begint na de huidige einddatum, dus de klant verliest geen dagen
create function beheer.verleng(p_id uuid, p_maanden int) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if p_maanden not between 0 and 60 then raise exception 'Deze looptijd kan niet.'; end if;
  update beheer.licenties set laatste_dag = case when p_maanden > 0 then
    (greatest(coalesce(laatste_dag, beheer.vandaag()), coalesce(gepauzeerd_op, beheer.vandaag())) + make_interval(months => p_maanden))::date end
  where id = p_id;
  if not found then raise exception 'Deze licentie bestaat niet meer.'; end if;
  return beheer.overzicht();
end $$;

create function beheer.verwijder(p_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
begin
  delete from beheer.licenties where id = p_id;
  return beheer.overzicht();
end $$;
revoke execute on all functions in schema beheer from public, anon, authenticated;

-- Voor de klant: een code invullen in de kassa (nodig als het e-mailadres anders is)
create function public.licentie_activeren(p_zaak uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare l beheer.licenties;
begin
  if not priv.is_lid(p_zaak) then raise exception 'Je hoort niet bij deze zaak.'; end if;
  select * into l from beheer.licenties where code = upper(regexp_replace(p_code, '\s', '', 'g')) for update;
  if not found then raise exception 'Deze code bestaat niet. Controleer de code.'; end if;
  if l.zaak_id = p_zaak then return; end if;
  if l.zaak_id is not null then raise exception 'Deze code is al in gebruik bij een andere zaak.'; end if;
  if exists (select 1 from beheer.licenties where zaak_id = p_zaak) then raise exception 'Je zaak heeft al een licentie. Neem contact op om die te wijzigen.'; end if;
  update beheer.licenties set zaak_id = p_zaak where id = l.id;
end $$;
revoke execute on function public.licentie_activeren(uuid, text) from public, anon;
grant execute on function public.licentie_activeren(uuid, text) to authenticated;
