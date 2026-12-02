-- Give newly created stores an independent theme. Existing appearances are preserved.
alter table public.menu_businesses
  alter column appearance set default '{"palette":"perla"}'::jsonb;
