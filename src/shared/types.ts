export const PLUGIN_ID = "private-qr-sync";
export const CONFLICT_ROOT = ".private-qr-sync-conflicts";
export type Language = "zh" | "en";

export interface PeerRecord {
  id: string;
  name: string;
  secretName: string;
  createdAt: number;
  policy?: PeerPolicy;
}

export type SyncMode = "two-way" | "host-to-client" | "client-to-host";

export interface PeerPolicy {
  enabled: boolean;
  mode: SyncMode;
  paths: string[];
  syncDeletes: boolean;
  deleteEnabledAt: number;
  allowTransfers: boolean;
}

export interface PendingPairing {
  id: string;
  secretName: string;
  expiresAt: number;
}

export interface MobilePeer {
  id: string;
  name: string;
  baseUrl: string;
  secretName: string;
  vaultId: string;
}

export interface PrivateQrSyncSettings {
  language: Language;
  port: number;
  serverAddress?: string;
  deviceName: string;
  allowMobileUploads: boolean;
  maxFileSizeMb: number;
  syncOnStartup: boolean;
  pairedPeers: PeerRecord[];
  deletions: DeletionRecord[];
  transferPaths: string[];
  pendingPairing?: PendingPairing;
  mobilePeer?: MobilePeer;
}

export const DEFAULT_SETTINGS: PrivateQrSyncSettings = {
  language: "en",
  port: 27123,
  deviceName: "",
  allowMobileUploads: true,
  maxFileSizeMb: 20,
  syncOnStartup: true,
  pairedPeers: [],
  deletions: [],
  transferPaths: [],
};

export interface PairingInvite {
  version: 1;
  baseUrl: string;
  pairingId: string;
  pairingSecret: string;
  desktopName: string;
  vaultId: string;
  expiresAt: number;
}

export interface EncryptedEnvelope {
  iv: string;
  data: string;
}

export interface SecureMessage<T> {
  timestamp: number;
  nonce: string;
  payload: T;
}

export interface SecureResponse<T> {
  timestamp: number;
  requestNonce: string;
  path: string;
  payload: T;
}

export interface FileEntry {
  path: string;
  size: number;
  mtime: number;
  hash: string;
}

export interface FilePayload {
  path: string;
  mtime: number;
  data: string;
}

export interface DeletionRecord {
  path: string;
  deletedAt: number;
  deviceName: string;
}

export interface PairResponse {
  peerId: string;
  peerSecret: string;
  desktopName: string;
  vaultId: string;
}

export interface SyncReport {
  uploaded: number;
  downloaded: number;
  deleted: number;
  conflictsPreserved: number;
  skipped: number;
  failures: SyncFailure[];
}

export interface SyncFailure {
  action: string;
  path: string;
  reason: string;
}

export interface SyncResult {
  report: SyncReport;
  deletions: DeletionRecord[];
  policy: PeerPolicy;
}

export interface TransferReport {
  copied: number;
  duplicates: number;
  unchanged: number;
  skipped: number;
  failures: SyncFailure[];
}

export interface TransferWriteResult {
  path: string;
  duplicated: boolean;
  unchanged: boolean;
}

