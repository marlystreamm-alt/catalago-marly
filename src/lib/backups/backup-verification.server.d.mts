import type { BackupReceiverConfig } from "./backup-transport.server.mjs";

export function backupManifestId(value: string): string | null;

export function verifyDriveBackup(
  manifestId: string,
  config: BackupReceiverConfig,
  request?: typeof fetch,
): Promise<
  | { status: "verified"; parts: number; tables: number; records: number }
  | { status: "busy" | "unavailable" }
>;
