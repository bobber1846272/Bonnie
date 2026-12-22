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
  if tg_op = 'DELETE' then return old; end if;
  new.bijgewerkt := now();
  return new;
end $$;
