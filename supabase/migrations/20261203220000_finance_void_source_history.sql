-- Preserve provenance while releasing the live source key for a corrected reconciliation.
alter table public.ma2_finance_moves add column voided_source_key text;

create function public.ma2_finance_keep_void_source()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if old.voided_at is null and new.voided_at is not null then
    new.voided_source_key := coalesce(new.voided_source_key, old.source_key);
  end if;
  return new;
end;
$$;

create trigger ma2_finance_keep_void_source
before update of voided_at on public.ma2_finance_moves
for each row execute function public.ma2_finance_keep_void_source();

revoke all on function public.ma2_finance_keep_void_source() from public, anon, authenticated;
notify pgrst,'reload schema';
