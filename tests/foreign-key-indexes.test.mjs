import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261130202500_ma2_missing_foreign_key_indexes.sql", import.meta.url),
  "utf8",
);

const indexes = [
  ["directory_menu_requests_trial_business_idx", "directory_menu_requests", "trial_business_id"],
  ["ma2_customer_identity_uses_account_idx", "ma2_customer_identity_uses", "account_id"],
  ["ma2_customer_orders_stock_idx", "ma2_customer_orders", "stock_id"],
  ["ma2_finance_moves_account_idx", "ma2_finance_moves", "account_id"],
  ["ma2_finance_moves_to_account_idx", "ma2_finance_moves", "to_account_id"],
  ["ma2_recharge_events_request_idx", "ma2_recharge_events", "request_id"],
  ["ma2_released_stock_sales_business_idx", "ma2_released_stock_sales", "business_id"],
  ["menu_admins_client_idx", "menu_admins", "client_id"],
];

test("adds every foreign-key index identified by the current Supabase advisor", () => {
  for (const [name, table, column] of indexes) {
    const statement = new RegExp(
      "create\\s+index\\s+if\\s+not\\s+exists\\s+" + name +
      "\\s+on\\s+public\\." + table + "\\s*\\(\\s*" + column + "\\s*\\)",
      "i",
    );
    assert.match(migration, statement, "Missing index " + name);
  }
});

test("the performance migration is idempotent and does not alter application rows", () => {
  assert.equal(migration.toLowerCase().split("create index if not exists").length - 1, indexes.length);
  assert.doesNotMatch(migration, /^\s*(insert|update|delete|truncate|drop)\b/im);
});
