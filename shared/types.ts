// ============================================================
// even-drop 共享类型（主进程 / 渲染进程 / 局域网协议）
// ============================================================

export interface NetInterfaceInfo {
  name: string;
  address: string;
}

export interface ServerStatus {
  running: boolean;
  port: number;
  token: string;
  interfaces: NetInterfaceInfo[];
  selectedAddress: string | null;
  url: string | null;
  error: string | null;
  receiveDir: string;
  autoStart: boolean;
  deviceName: string;
}

export interface Settings {
  receiveDir: string;
  interfaceAddress: string | null;
  autoStart: boolean;
}

export interface TransferItem {
  id: string;
  /** in: 手机→电脑；out: 电脑→手机 */
  direction: "in" | "out";
  name: string;
  size: number;
  transferred: number;
  speed: number;
  status: "active" | "done" | "failed";
  path?: string;
  timestamp: number;
}

export interface HistoryEntry {
  id: string;
  direction: "in" | "out";
  name: string;
  size: number;
  path?: string;
  timestamp: number;
}

export interface SharedFile {
  id: string;
  name: string;
  size: number;
  isDir: boolean;
  path: string;
  timestamp: number;
}

export interface TextMessage {
  id: string;
  direction: "in" | "out";
  content: string;
  timestamp: number;
}

export type TransferAction = "start" | "progress" | "complete" | "failed";

export interface TransferPayload {
  action: TransferAction;
  item: TransferItem;
}

export type EdropEvent =
  | { type: "status"; status: ServerStatus }
  | { type: "transfer"; action: TransferAction; item: TransferItem }
  | { type: "text"; id: string; direction: "in" | "out"; content: string; timestamp: number }
  | { type: "share-changed" };

export interface UploadInitResult {
  uploadId: string;
  chunkSize: number;
  totalChunks: number;
  /** 已接收的分片序号（断点续传跳过用） */
  receivedIndexes: number[];
}

export interface UploadStatusResult {
  uploadId: string;
  chunkSize: number;
  totalChunks: number;
  receivedIndexes: number[];
}
