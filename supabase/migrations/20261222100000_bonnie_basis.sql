-- Zaken (bedrijven) en wie erbij hoort
create table public.zaken (
  id uuid primary key default gen_random_uuid(),
  naam text not null,
  owner uuid not null references auth.users(id) on delete restrict,
  proef_tot timestamptz not null default now() + interval '30 days',
  licentie_tot timestamptz,
  gemaakt timestamptz not null default now()
);
create table public.leden (
  zaak_id uuid not null references public.zaken(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rol text not null default 'apparaat' check (rol in ('eigenaar','beheerder','apparaat')),
  primary key (zaak_id, user_id)
);
create index leden_user on public.leden(user_id);

-- Alle gegevens van de kassa: collectie + document
create table public.docs (
  zaak_id uuid not null references public.zaken(id) on delete cascade,
  col text not null,
  id text not null,
  data jsonb not null,
  bijgewerkt timestamptz not null default now(),
  primary key (zaak_id, col, id)
);
create index docs_zaak_col on public.docs(zaak_id, col);

create or replace function public.is_lid(z uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.leden l where l.zaak_id = z and l.user_id = (select auth.uid()))
$$;
revoke execute on function public.is_lid(uuid) from public, anon;
grant execute on function public.is_lid(uuid) to authenticated;

alter table public.zaken enable row level security;
alter table public.leden enable row level security;
alter table public.docs enable row level security;

create policy zaken_lezen on public.zaken for select to authenticated using (public.is_lid(id));
create policy zaken_maken on public.zaken for insert to authenticated with check (owner = (select auth.uid()));
create policy leden_lezen on public.leden for select to authenticated using (user_id = (select auth.uid()) or public.is_lid(zaak_id));
create policy docs_lezen on public.docs for select to authenticated using (public.is_lid(zaak_id));
create policy docs_maken on public.docs for insert to authenticated with check (public.is_lid(zaak_id));
create policy docs_wijzigen on public.docs for update to authenticated using (public.is_lid(zaak_id)) with check (public.is_lid(zaak_id));
create policy docs_wissen on public.docs for delete to authenticated using (public.is_lid(zaak_id) and col not in ('receipts','closings','log','shifts'));

-- Eigenaar wordt automatisch lid van een nieuwe zaak
create or replace function public.zaak_eigenaar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.leden(zaak_id, user_id, rol) values (new.id, new.owner, 'eigenaar');
  return new;
end $$;
create trigger zaak_eigenaar after insert on public.zaken for each row execute function public.zaak_eigenaar();

-- Kassa-eisen: een bon met zegel mag niet meer veranderen of verdwijnen
create or replace function public.bon_vast() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.col in ('receipts','closings') then
    if tg_op = 'DELETE' then raise exception 'Bonnen en dagafsluitingen kunnen niet worden gewist'; end if;
    if old.col = 'receipts' and old.data ? 'h' and (new.data - 'gb') is distinct from (old.data - 'gb') then
      raise exception 'Een bon met zegel kan niet worden aangepast';
    end if;
    if old.col = 'closings' and new.data is distinct from old.data then
      raise exception 'Een dagafsluiting kan niet worden aangepast';
    end if;
  end if;
  new.bijgewerkt := now();
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger bon_vast before update or delete on public.docs for each row execute function public.bon_vast();

alter publication supabase_realtime add table public.docs;
