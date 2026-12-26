import assert from "node:assert/strict";
import test from "node:test";
import { customerWarrantyQuote } from "../src/lib/support/customer-warranty.ts";
import { credentialsWhatsAppUrl } from "../src/lib/stock/delivery-panel.ts";
import { expiresAfterMonths } from "../src/lib/stock/duration.ts";
import { providerValidationStatus } from "../src/lib/stock/validity.ts";
import { platformCatalogKey, platformCatalogName, stockPlatform } from "../src/lib/stock/master-products.ts";

test("provider notices keep past dates pending until validated without inventing coverage", () => {
  const due = "2027-01-25";
  assert.equal(providerValidationStatus(due,null,"2027-01-22"),"");
  assert.equal(providerValidationStatus(due,null,"2027-01-23"),"Vence en 2 días");
  assert.equal(providerValidationStatus(due,"2027-01-23","2027-01-25"),"Vence hoy");
  assert.match(providerValidationStatus(due,"2027-01-23","2027-02-01"),/Validar cuenta/);
  assert.equal(providerValidationStatus(due,"2027-01-25","2027-02-01"),"");
  assert.equal(expiresAfterMonths("2026-12-25",1),"2027-01-25");
  assert.equal(expiresAfterMonths("2026-12-30",1),"2027-01-30");
});

test("warranty is quoted against the first report date and never auto-credits expired coverage", () => {
  assert.deepEqual(customerWarrantyQuote("2027-01-01","2027-01-21",10000),
    {usedDays:20,eligible:true,remainingDays:5,suggestedCents:2000});
  assert.equal(customerWarrantyQuote("2027-01-01","2027-01-21",10000,30).suggestedCents,3333);
  assert.equal(customerWarrantyQuote("2027-01-01","2027-01-27",10000).eligible,false);
  assert.equal(customerWarrantyQuote(null,"2027-01-21",10000).suggestedCents,0);
});

test("platform identity groups labels and terms without changing distinct stock products", () => {
  assert.equal(platformCatalogName("  Netflix   Perfil  "), "Netflix");
  assert.equal(platformCatalogKey("Netflix Privado  12 Meses"),platformCatalogKey("NETFLIX Completa"));
  assert.notEqual(stockPlatform("Netflix Privado").key,stockPlatform("Netflix Completa").key);
  assert.equal(platformCatalogKey("   Prueba Uno 6m "),platformCatalogKey("PRUEBA UNO"));
  assert.equal(platformCatalogName("Microsoft 365"),"Microsoft 365");
});

test("the WhatsApp draft encodes credentials and rejects unusable recipients", () => {
  const expected = "Servicio ficticio\\nusuario@example.test\\nprueba & confirmación";
  const url = new URL(credentialsWhatsAppUrl("844 000 0000",expected));
  assert.equal(url.origin,"https://wa.me");
  assert.equal(url.pathname,"/528440000000");
  assert.equal(url.searchParams.get("text"),expected);
  assert.equal(credentialsWhatsAppUrl("000","Mensaje"),"");
});
