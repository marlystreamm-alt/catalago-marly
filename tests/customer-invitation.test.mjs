import test from "node:test";
import assert from "node:assert/strict";
import {
  invitationLink,
  invitationText,
  invitationToken,
  inviteDestination,
  validInvite,
} from "../src/lib/customer/invitation.ts";
import { credentialsWhatsAppUrl } from "../src/lib/stock/delivery-panel.ts";

const key = "0123456789abcdef".repeat(4);
const client = {
  module: "clients",
  status: "active",
  data: { shopId: "main", whatsapp: "81 0000 0000" },
};

test("Invitation URLs carry the opaque key only in their fragment", () => {
  const link = new URL(invitationLink(key, "https://martgor.shop"));
  assert.equal(link.origin, "https://martgor.shop");
  assert.equal(link.pathname, "/activar-cuenta");
  assert.equal(link.search, "");
  assert.equal(invitationToken(link.hash), key);
  assert.equal(invitationToken("#invitacion=" + key + "&next=https://example.test"), key);
});

test("An incomplete or malformed link is not an invitation", () => {
  for (const bad of ["", "x".repeat(64), key.slice(1), key + "1", "a b", "https://example.test"]) {
    assert.equal(validInvite(bad), false);
    assert.equal(invitationToken("#invitacion=" + encodeURIComponent(bad)), "");
    assert.throws(() => invitationLink(bad, "https://martgor.shop"));
  }
  assert.equal(invitationToken("#otro=" + key), "");
});

test("Only active contacts of the main shop with a valid WhatsApp can be invited", () => {
  assert.equal(inviteDestination(client), "528100000000");
  assert.equal(inviteDestination({ ...client, data: { whatsapp: "+52 1 81 0000 0000" } }), "528100000000");
  for (const update of [
    { module: "providers" },
    { status: "inactive" },
    { data: { ...client.data, shopId: "another-shop" } },
    { data: { whatsapp: "81" } },
    { data: {} },
  ]) {
    assert.equal(inviteDestination({ ...client, ...update }), "");
  }
});

test("WhatsApp draft encodes the full single-use link and excludes contact data from the text", () => {
  const link = invitationLink(key, "https://martgor.shop");
  const text = invitationText(link);
  const draft = new URL(credentialsWhatsAppUrl(inviteDestination(client), text));
  assert.equal(draft.origin, "https://wa.me");
  assert.equal(draft.pathname, "/528100000000");
  assert.equal(draft.hash, "");
  assert.equal(draft.searchParams.get("text"), text);
  assert.match(text, /24 horas/);
  assert.match(text, /una sola vez/);
  assert.equal(text.split(link).length, 2);
  assert.doesNotMatch(text, /@|528100000000/);
});

test("Test invitations use only the explicitly supplied isolated origin", () => assert.equal(new URL(invitationLink(key, "http://localhost:3000")).origin, "http://localhost:3000"));
