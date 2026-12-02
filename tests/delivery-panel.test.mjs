import assert from "node:assert/strict";
import test from "node:test";
import { stockDeliveryAccess } from "../src/lib/stock/delivery-panel.ts";

const account = {
  platform: "Servicio ficticio", stockKind: "complete", accountType: "full",
  parentStockId: null, username: "cliente@example.test", password: "ficticia",
  panelUrl: "https://panel.example.test", panelUsername: "proveedor", panelPassword: "panel-ficticio",
};

test("delivery keeps customer access and shares the administrative panel only with a confirmed full-account reseller", () => {
  assert.equal(stockDeliveryAccess(account, "reseller").link, account.panelUrl);
  for (const [item, tier] of [
    [account, "retail"],
    [account, undefined],
    [{ ...account, stockKind: "profile" }, "reseller"],
    [{ ...account, parentStockId: "parent" }, "reseller"],
    [{ ...account, accountType: "split_parent" }, "reseller"],
  ]) {
    assert.deepEqual(stockDeliveryAccess(item, tier), {
      link: "", panelUsername: "", panelPassword: "", username: item.username, password: item.password,
    });
  }
});

test("Microsoft invitation is shared as a customer link without administrative access", () => {
  const invitation = "https://aka.ms/fixture";
  assert.deepEqual(stockDeliveryAccess({ ...account, platform: "Microsoft 365", username: invitation }, "reseller"), {
    link: invitation, panelUsername: "", panelPassword: "", username: "", password: "",
  });
});
