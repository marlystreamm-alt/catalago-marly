-- Manual only. Default is a dry run. Run blocks independently after approval.
-- Save the prior flags and updated_at privately first. Never target by display name.
begin;
set local lock_timeout='2s';
do $$
declare target_id public.menu_businesses.id%type;
begin
  select id into strict target_id from public.menu_businesses
    where slug='martgor-piloto-comercial' and strict_modules and active and not access_suspended
    for update;
  update public.menu_businesses set active=false, access_suspended=true
    where id=target_id and slug='martgor-piloto-comercial' and strict_modules;
  if not found or not exists (select 1 from public.menu_businesses where id=target_id
      and slug='martgor-piloto-comercial' and not active and access_suspended)
  then raise exception 'Estado del piloto inesperado'; end if;
end $$;
rollback;

-- Separate optional channel pause. Keep push and global gate for backup alarms.
begin;
set local lock_timeout='2s';
do $$
begin
  update public.notification_settings
    set channel_alexa=false, channel_alexa_app=false, escalate_enabled=false
    where id=1 and enabled and channel_push and not repeat_enabled
      and channel_alexa and channel_alexa_app and escalate_enabled and escalate_channel='alexa';
  if not found then raise exception 'Revisar canales antes de continuar'; end if;
end $$;
rollback;
