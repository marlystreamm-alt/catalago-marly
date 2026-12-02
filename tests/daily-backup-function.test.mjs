import test from "node:test";
import assert from "node:assert/strict";
import backup from "../netlify/functions/martgor-daily-backup.mjs";

test("backup function logs a safe code and stage for invalid configuration", async () => {
  const oldEnv = { ...process.env };
  const logs = [];
  const oldError = console.error;
  try {
    delete process.env.CONTEXT;
    process.env.MA2_BACKUP_MODE = "live";
    delete process.env.MA2_BACKUP_ENCRYPTION_KEY;
    delete process.env.MA2_BACKUP_AUTH_TOKEN;
    delete process.env.MA2_BACKUP_WEBHOOK_URL;
    console.error = (...args) => logs.push(args.join(" "));
    const response = await backup(undefined, { deploy: { context: "production" } });
    const body = await response.json();
    assert.equal(response.status, 500);
    assert.deepEqual(body, {
      ok: false,
      error: "Backup failed",
      stage: "configuration",
      code: "invalid_configuration",
    });
    assert.equal(logs.length, 1);
    assert.match(logs[0], /"stage":"configuration"/);
    assert.match(logs[0], /"code":"invalid_configuration"/);
    assert.doesNotMatch(logs[0], /key|token|script\.google|FICTICIO/i);
  } finally {
    console.error = oldError;
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
    Object.assign(process.env, oldEnv);
  }
});

test("backup function returns disabled outside enabled production mode", async () => {
  const oldContext = process.env.CONTEXT;
  const oldMode = process.env.MA2_BACKUP_MODE;
  try {
    process.env.CONTEXT = "production";
    process.env.MA2_BACKUP_MODE = "live";
    const response = await backup(undefined, { deploy: { context: "deploy-preview" } });
    assert.deepEqual(await response.json(), { ok: true, disabled: true });
  } finally {
    if (oldContext === undefined) delete process.env.CONTEXT;
    else process.env.CONTEXT = oldContext;
    if (oldMode === undefined) delete process.env.MA2_BACKUP_MODE;
    else process.env.MA2_BACKUP_MODE = oldMode;
  }
});
