import test from "node:test";
import assert from "node:assert/strict";
import { readNoticeTemplates, renderNoticeTemplate } from "../src/lib/workspace/notice-templates.ts";

test("saved notice templates fill only their requested service details", () => {
  const template = "Hola {cliente}, {servicio} vence {vencimiento}.";
  assert.equal(renderNoticeTemplate(template,{client:"Ana",service:"Netflix · Perfil",expiry:"02/01/2027"}),
    "Hola Ana, Netflix · Perfil vence 02/01/2027.");
  assert.equal(renderNoticeTemplate(template,{service:"Canva"}),"Hola cliente, Canva vence fecha por confirmar.");
  assert.deepEqual(readNoticeTemplates('{"upcoming":"Hola","expired":7,"other":"x"}'), { upcoming:"Hola" });
  assert.deepEqual(readNoticeTemplates("invalid"),{});
});
