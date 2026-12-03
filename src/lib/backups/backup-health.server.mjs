/** Record only the outcome and safe failure code. Never store secrets or backup content. */
export async function recordBackupOutcome(db, status, detail) {
  const result = await db.from("notification_log").insert({
    channel: "martgor_backup",
    kind: "daily_backup",
    attempt: 1,
    status,
    detail,
  });
  if (result.error) throw new Error("Unable to record backup status");
}
