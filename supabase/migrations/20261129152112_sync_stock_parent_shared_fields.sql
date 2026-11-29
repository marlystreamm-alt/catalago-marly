create or replace function ma2_private.sync_stock_parent_shared_fields()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if new.parent_stock_id is not null or old.parent_stock_id is not null then return new; end if;
  if (new.platform,new.username,new.password_cipher,new.panel_url,new.panel_username,new.panel_password_cipher,new.provider,new.provider_expires_on,new.acquired_on,new.duration_months,new.starts_on_sale)
    is not distinct from (old.platform,old.username,old.password_cipher,old.panel_url,old.panel_username,old.panel_password_cipher,old.provider,old.provider_expires_on,old.acquired_on,old.duration_months,old.starts_on_sale) then return new; end if;
  update public.stock_items c set
    platform=case when new.platform is distinct from old.platform then new.platform else c.platform end,
    username=case when new.username is distinct from old.username then new.username else c.username end,
    password_cipher=case when new.password_cipher is distinct from old.password_cipher then new.password_cipher else c.password_cipher end,
    panel_url=case when new.panel_url is distinct from old.panel_url then new.panel_url else c.panel_url end,
    panel_username=case when new.panel_username is distinct from old.panel_username then new.panel_username else c.panel_username end,
    panel_password_cipher=case when new.panel_password_cipher is distinct from old.panel_password_cipher then new.panel_password_cipher else c.panel_password_cipher end,
    provider=case when new.provider is distinct from old.provider then new.provider else c.provider end,
    provider_expires_on=case when new.provider_expires_on is distinct from old.provider_expires_on then new.provider_expires_on else c.provider_expires_on end,
    acquired_on=case when new.acquired_on is distinct from old.acquired_on then new.acquired_on else c.acquired_on end,
    duration_months=case when c.status='available' and c.delivered_on is null and new.duration_months is distinct from old.duration_months then new.duration_months else c.duration_months end,
    starts_on_sale=case when c.status='available' and c.delivered_on is null and new.starts_on_sale is distinct from old.starts_on_sale then new.starts_on_sale else c.starts_on_sale end,
    updated_at=clock_timestamp()
  where c.parent_stock_id=new.id and c.business_id is not distinct from new.business_id and c.stock_kind='profile';
  return new;
end $$;
revoke all on function ma2_private.sync_stock_parent_shared_fields() from public,anon,authenticated;
create trigger ma2_sync_stock_parent_shared_fields after update of platform,username,password_cipher,panel_url,panel_username,panel_password_cipher,provider,provider_expires_on,acquired_on,duration_months,starts_on_sale on public.stock_items for each row execute function ma2_private.sync_stock_parent_shared_fields();