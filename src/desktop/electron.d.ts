import type { EcapBridge } from "@shared/capture";
import type {
  EdropEvent,
  HistoryEntry,
  ServerStatus,
  Settings,
  SharedFile,
} from "@shared/types";

interface EdropBridge {
  getStatus(): Promise<ServerStatus>;
  startServer(): Promise<ServerStatus>;
  stopServer(): Promise<ServerStatus>;
  setSettings(patch: Partial<Settings>): Promise<Settings>;
  chooseReceiveDir(): Promise<string | null>;
  getHistory(): Promise<HistoryEntry[]>;
  clearHistory(): Promise<void>;
  openHistoryItem(id: string): Promise<void>;
  getShareFiles(): Promise<SharedFile[]>;
  addShareFiles(): Promise<SharedFile[]>;
  addSharePaths(paths: string[]): Promise<SharedFile[]>;
  removeShareFile(id: string): Promise<void>;
  clearShareFiles(): Promise<void>;
  copyText(text: string): Promise<void>;
  sendText(content: string): Promise<void>;
  getPathForFile(file: File): string;
  onEvent(cb: (event: EdropEvent) => void): () => void;
}

declare global {
  interface Window {
    /** 抓包引擎桥接（仅桌面构建可用） */
    ecap: EcapBridge;
    /** 互传引擎桥接（仅桌面构建可用） */
    edrop: EdropBridge;
  }
}

export {};
