-- Solo lectura. Revisar en sesión administrativa. Las fechas usan Monterrey.
begin transaction read only;
with d as (select (now() at time zone 'America/Monterrey')::date hoy)
select s.id,s.status,s.stock_kind,s.parent_stock_id,s.expires_on,
 coalesce(s.provider_expires_on,p.provider_expires_on) fin_proveedor,
 nullif(trim(coalesce(nullif(trim(s.provider),''),p.provider)),'') is null sin_proveedor,
 s.parent_stock_id is null and coalesce(s.cost,0)=0 revisar_costo,
 s.status='available' and not s.starts_on_sale and s.expires_on<d.hoy vencida_fija,
 s.status='assigned' and s.expires_on<d.hoy asignacion_vencida,
 s.status='assigned' and s.expires_on=d.hoy+1 vence_manana,
 coalesce(s.provider_expires_on,p.provider_expires_on)<d.hoy revisar_proveedor
from public.stock_items s cross join d
left join public.stock_items p on s.parent_stock_id=p.id and p.business_id is null
where s.business_id is null and s.status in ('available','assigned','provider_replacement','review')
order by s.status,s.expires_on,s.id;

with d as (select (now() at time zone 'America/Monterrey')::date hoy)
select kind,count(*) movimientos,sum(amount_cents)/100.0 pesos,
 count(*) filter(where source_key is null) sin_clave,
 count(source_key)-count(distinct source_key) claves_repetidas,
 count(*) filter(where account_id is null) sin_cuenta
from public.ma2_finance_moves cross join d
where voided_at is null and occurred_on between date_trunc('month',d.hoy)::date and d.hoy
group by kind;

select id,amount_cents/100.0 pesos,expires_at<now() vencida,
 receipt_uploaded_at is not null con_comprobante,credited_at is not null con_abono
from public.ma2_recharge_requests where status='pending';
rollback;
