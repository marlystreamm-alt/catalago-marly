-- Allow the backup RPC to finish without changing any other endpoint's timeout.
alter function public.ma2_backup_snapshot_v2() set statement_timeout to '18s';
notify pgrst, 'reload schema';
