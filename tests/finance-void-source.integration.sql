begin;
do $$
declare
  account_id uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  source text := 'fixture:' || gen_random_uuid()::text;
begin
  insert into public.ma2_finance_accounts(id,name,opening_cents) values (account_id,source,1000);
  perform public.ma2_finance_post_reconciled(first_id,source,'income',account_id,500,current_date,'Prueba','Prueba',null,false);
  update public.ma2_finance_moves set voided_at=clock_timestamp(),source_key=null where id=first_id;
  if not exists(select 1 from public.ma2_finance_moves where id=first_id and voided_source_key=source and source_key is null and voided_at is not null) then
    raise exception 'Se perdió el origen del movimiento anulado';
  end if;
  perform public.ma2_finance_post_reconciled(second_id,source,'income',account_id,500,current_date,'Prueba','Prueba',null,false);
  perform public.ma2_finance_post_reconciled(gen_random_uuid(),source,'income',account_id,500,current_date,'Prueba','Prueba',null,false);
  if (select count(*) from public.ma2_finance_moves where source_key=source and voided_at is null) <> 1
     or (select expected from public.ma2_finance_cut_totals(account_id,current_date)) <> 1500 then
    raise exception 'La nueva conciliación duplicó o modificó el saldo';
  end if;
end;
$$;
rollback;
select 'Origen de anulación, reintentos y saldo verificados' as verification;
