-- Kocowa is a streaming product. Apply the standard 25-day warranty and allow automatic replacement within the existing 18-day rule when eligible stock is available.
update public.ma2_product_prices
set warranty_days=25, automatic_replacement=true, updated_at=clock_timestamp()
where product_key='kocowa|complete|1'
  and warranty_days=0
  and automatic_replacement=false;
