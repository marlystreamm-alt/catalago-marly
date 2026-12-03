import { test } from "node:test";
import assert from "node:assert/strict";
import { reportHelpIncidents } from "../src/lib/reports/visual-help.ts";
import { purchaseRecordId } from "../src/lib/customer/purchase-identity.server.ts";

test("report help shows incidents for the service and only adds panel issues when applicable", () => {
  assert.deepEqual(reportHelpIncidents("Netflix Premium · Perfil"), [
    "subscription", "credentials", "missing", "locked", "region", "playback",
  ]);
  assert.deepEqual(reportHelpIncidents("Netflix Premium con panel").slice(-2), ["panel", "panelCredentials"]);
  assert.deepEqual(reportHelpIncidents("Canva por invitación"), ["subscription", "inviteMissing", "inviteExpired", "plan"]);
  assert.deepEqual(reportHelpIncidents("Spotify · 3 meses"), [
    "subscription", "credentials", "missing", "locked", "inviteMissing", "inviteExpired", "plan",
  ]);
  assert.deepEqual(reportHelpIncidents("Constancia de situación fiscal"), []);
});

test("report visual settings have distinct record IDs by store and record type", () => {
  const ids = [
    purchaseRecordId("report-help", "main"),
    purchaseRecordId("report-help", "tienda-a"),
    purchaseRecordId("report-help", "tienda-b"),
    purchaseRecordId("document", "tienda-a"),
  ];
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(purchaseRecordId("report-help", "tienda-a"), ids[1]);
});
