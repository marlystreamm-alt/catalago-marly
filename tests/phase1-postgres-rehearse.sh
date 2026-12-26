#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "Only the isolated disposable CI runner is permitted"; exit 2; }
[[ "${GITHUB_REF_NAME:-}" == audit/ma2-fase1-ensayo-20261226 ]] || exit 2
# No production credentials, no exposed ports, no network in the database container.
name=ma2-phase1-pg-ci
docker run --detach --rm --name "$name" --network none \
  -e POSTGRES_PASSWORD=fixture-only-ci -e POSTGRES_DB=ma2_fixture postgres:17.6 >/dev/null
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
for n in $(seq 1 40); do
  if docker exec "$name" pg_isready -U postgres -d ma2_fixture >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$name" pg_isready -U postgres -d ma2_fixture
test "$(docker inspect "$name" --format '{{.HostConfig.NetworkMode}}')" = none
psql_fixture() { docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d ma2_fixture "$@"; }
psql_restore() { docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d ma2_restored "$@"; }
psql_fixture -Atc "select current_database(), current_setting('server_version'), inet_server_addr() is null;"
# Use actual pre-existing app DDL for the affected tables and relevant triggers.
# Minimal stubs for unrelated FK targets: this is not a production schema dump.
m=supabase/migrations
{
cat <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.menu_businesses(id uuid primary key);
create table public.stock_items(id uuid primary key);
create table public.notification_log(id uuid primary key);
SQL
cat "$m/20261101230504_seller_workspace_operations.sql"
sed '/^create function public.ma2_customer_limit/,$d' "$m/20261104080848_customer_portal_shops.sql"
head -n 1 "$m/20261125194942_ma2_customer_tiers_and_central_prices.sql"
cat "$m/20261126084500_contact_price_tier.sql"
cat "$m/20261127071000_customer_identity_recovery.sql"
} | psql_fixture >/dev/null
psql_fixture < tests/phase1-postgres-fixture.sql
# Exact candidate SQL, in order (first migration wrapped in a transaction).
echo "e1de9dc883cc18a32de3cce88291c421ede06b0dd153faf557fb88e9eebebf03  $m/20261219120000_ma2_customer_invitations.sql" | sha256sum -c -
echo "2f23fc57c6c3094f0a3e8a587bf12fe7fe866c945efae42798600d43d122b771  $m/20261223190000_verified_invitation.sql" | sha256sum -c -
psql_fixture --single-transaction < "$m/20261219120000_ma2_customer_invitations.sql"
psql_fixture < "$m/20261223190000_verified_invitation.sql"
psql_fixture < tests/phase1-postgres-assertions.sql
# An independent later event is captured by a fresh, consistent PostgreSQL dump.
psql_fixture <<'SQL'
insert into public.ma2_wallet_entries(client_id,amount_cents,kind,note,request_id)
values ('00000000-0000-4000-8000-000000000002',250,'recharge','Synthetic later movement','00000000-0000-4000-8000-000000000902');
SQL
# Real pg_dump/pg_restore, synthetic records only. Nothing is published as an artifact.
docker exec "$name" pg_dump -U postgres -Fc --no-owner ma2_fixture > "$RUNNER_TEMP/ma2-synthetic.dump"
test -s "$RUNNER_TEMP/ma2-synthetic.dump"
docker exec "$name" createdb -U postgres ma2_restored
docker exec -i "$name" pg_restore --exit-on-error --no-owner -U postgres -d ma2_restored < "$RUNNER_TEMP/ma2-synthetic.dump"
# Compare exact rows and selected catalog properties, never print row contents.
read -r -d '' fingerprint <<'SQL' || true
select md5(string_agg(x, '|' order by x)) from (
select 'ops:'||to_jsonb(t)::text x from public.ma2_ops_records t
union all select 'accounts:'||to_jsonb(t)::text from public.ma2_customer_accounts t
union all select 'wallet:'||to_jsonb(t)::text from public.ma2_wallet_entries t
union all select 'orders:'||to_jsonb(t)::text from public.ma2_customer_orders t
union all select 'sessions:'||to_jsonb(t)::text from public.ma2_customer_sessions t
union all select 'identity:'||to_jsonb(t)::text from public.ma2_customer_identity_uses t
union all select 'invites:'||to_jsonb(t)::text from public.ma2_customer_invitations t
union all select 'requests:'||to_jsonb(t)::text from public.ma2_activation_requests t
union all select 'stock:'||to_jsonb(t)::text from public.stock_items t
) a;
SQL
# Use md5 only for non-secret test comparison, not security.
before=$(psql_fixture -Atc "$fingerprint")
after=$(psql_restore -Atc "$fingerprint")
test -n "$before" && test "$before" = "$after"
psql_restore <<'SQL'
do $$
begin
 if (select sum(amount_cents) from public.ma2_wallet_entries where client_id='00000000-0000-4000-8000-000000000002') <> 7250 then raise exception 'later event not restored'; end if;
 if not exists(select 1 from public.ma2_customer_accounts where client_id='00000000-0000-4000-8000-000000000002' and email_verified_at is not null) then raise exception 'link not recovered'; end if;
 if not exists(select 1 from public.ma2_customer_orders where client_id='00000000-0000-4000-8000-000000000002') then raise exception 'historical order not recovered'; end if;
 if has_function_privilege('authenticated','public.ma2_confirm_activation(uuid,text,uuid,text,text)','execute') then raise exception 'ACL not recovered'; end if;
 if not (select relrowsecurity from pg_class where oid='public.ma2_customer_invitations'::regclass) then raise exception 'RLS not recovered'; end if;
 if not exists(select 1 from pg_trigger where tgname='email_proven' and tgrelid='public.ma2_customer_identity_uses'::regclass and not tgisinternal) then raise exception 'trigger not recovered'; end if;
end $$;
select 'PASS native PostgreSQL pg_dump/pg_restore, row fingerprints, later wallet event, historic order, verified link, ACL, RLS, trigger; synthetic only' as verification;
SQL
rm -f "$RUNNER_TEMP/ma2-synthetic.dump"
