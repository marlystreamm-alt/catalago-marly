import test from "node:test";
import assert from "node:assert/strict";
import { parseStockBulkLine } from "../src/lib/stock/bulk.ts";

test("bulk profiles keep their own PIN and optional name", () => {
  assert.deepEqual(parseStockBulkLine(" user@example.com | pass | 4821 | Sala ", "profile"), {
    username: "user@example.com",
    password: "pass",
    profilePin: "4821",
    profileName: "Sala",
  });
});

test("legacy three-column profile rows remain valid", () => {
  assert.deepEqual(parseStockBulkLine("user@example.com|pass|1234", "profile"), {
    username: "user@example.com",
    password: "pass",
    profilePin: "1234",
    profileName: "",
  });
});

test("profile names are ignored for complete accounts", () => {
  assert.deepEqual(parseStockBulkLine("user@example.com|pass|1234|Not a profile", "complete"), {
    username: "user@example.com",
    password: "pass",
    profilePin: "1234",
    profileName: "",
  });
});
