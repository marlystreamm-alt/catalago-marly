import type { Buffer } from "node:buffer";

export interface BackupReceiverConfig {
  key: Buffer;
  token: string;
  url: string;
}

export function backupConfig(env: Record<string, string | undefined>): BackupReceiverConfig;

export function sendBackup(
  payload: unknown,
  config: BackupReceiverConfig,
  request?: typeof fetch,
): Promise<{ id: string; name: string }>;

export function requestBackupReceiver(
  url: string,
  body: unknown,
  options: { request?: typeof fetch; signal: AbortSignal; redirectSignal?: AbortSignal | (() => AbortSignal) },
): Promise<Response>;
