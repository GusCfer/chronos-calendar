import type { SyncStatus } from '../../shared/types';

/**
 * Extensible provider contract so future integrations (Outlook, iCloud/CalDAV,
 * Notion, etc.) can plug directly into Chronos's synchronization lifecycle.
 */
export interface SyncProvider {
  readonly id: string;
  readonly displayName: string;
  isConnected(): boolean;
  connect(): Promise<{ ok: boolean; email?: string; error?: string }>;
  disconnect(): Promise<void>;
  syncAll(): Promise<SyncStatus>;
  getStatus(): SyncStatus;
}
