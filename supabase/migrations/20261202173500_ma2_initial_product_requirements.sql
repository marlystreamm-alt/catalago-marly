-- Configure existing, specifically identified products without replacing custom requirements.
update public.ma2_product_prices
set request_requirements = '{
  "eta": "",
  "fields": [{
    "id": "452bc6c4-3231-41cb-8e07-736930d5cb42",
    "label": "Correo electrónico",
    "type": "email",
    "required": true
  }]
}'::jsonb, updated_at = clock_timestamp()
where request_requirements is null and product_key in (
  'canva por invitacion 1 mes|catalog-request-ia-creatividad|1',
  'canva por invitacion 3 meses|catalog-request-ia-creatividad|3',
  'canva por invitacion 6 meses|catalog-request-ia-creatividad|6',
  'canva por invitacion 1 ano|catalog-request-ia-creatividad|12'
);

update public.ma2_product_prices
set request_requirements = '{
  "eta": "",
  "fields": [{
    "id": "809e6ad9-7fd4-4288-8415-7b3a7289b97f",
    "label": "CURP",
    "type": "curp",
    "required": true
  }, {
    "id": "526b5dc0-e165-4d38-8f64-d2faf43c213f",
    "label": "Documento",
    "type": "attachment",
    "required": false
  }]
}'::jsonb, updated_at = clock_timestamp()
where request_requirements is null
  and product_key = 'acta de nacimiento express|catalog-request-tramites|1';
