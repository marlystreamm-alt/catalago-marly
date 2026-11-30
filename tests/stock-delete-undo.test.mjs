import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin stock deletion returns the exact version needed for undo", async () => {
  const api = await readFile(new URL("../src/lib/stock/stock.functions.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../src/components/catalog/stock-manager-dialog.tsx", import.meta.url), "utf8");
  assert.match(api, /from\("entity_versions"\)[\s\S]*?eq\("entity_type","stock_items"\)[\s\S]*?eq\("entity_id",data\.id\)[\s\S]*?eq\("action","delete"\)/);
  assert.match(api, /undoVersionId/);
  assert.match(ui, /label: "Deshacer"/);
  assert.match(ui, /stockAdminRestoreDeleted\(\{ data: \{ code: adminCode, id: versionId \} \}\)/);
});
