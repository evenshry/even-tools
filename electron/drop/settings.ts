// ============================================================
// 设置与历史记录 —— JSON 持久化（无数据库）
// ============================================================
import * as fs from "fs";
import * as path from "path";
import type { HistoryEntry, Settings } from "../../shared/types";

const MAX_HISTORY = 200;

export class SettingsStore {
  settings: Settings;
  history: HistoryEntry[] = [];
  private readonly file: string;
  private readonly historyFile: string;

  constructor(userDataDir: string, defaultReceiveDir: string) {
    this.file = path.join(userDataDir, "settings.json");
    this.historyFile = path.join(userDataDir, "history.json");

    let loaded: Partial<Settings> = {};
    try {
      loaded = JSON.parse(fs.readFileSync(this.file, "utf-8")) as Partial<Settings>;
    } catch {
      // 首次启动或文件损坏，用默认值
    }
    this.settings = {
      receiveDir: defaultReceiveDir,
      interfaceAddress: null,
      autoStart: false,
      ...loaded,
    };

    try {
      const raw = JSON.parse(fs.readFileSync(this.historyFile, "utf-8")) as HistoryEntry[];
      if (Array.isArray(raw)) this.history = raw.slice(0, MAX_HISTORY);
    } catch {
      // 无历史记录
    }
  }

  save(): void {
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.settings, null, 2), "utf-8");
    } catch {
      // 写入失败不阻断主流程
    }
  }

  addHistory(entry: HistoryEntry): void {
    this.history.unshift(entry);
    if (this.history.length > MAX_HISTORY) this.history.length = MAX_HISTORY;
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history), "utf-8");
    } catch {
      // 忽略持久化失败
    }
  }

  clearHistory(): void {
    this.history = [];
    try {
      fs.rmSync(this.historyFile, { force: true });
    } catch {
      // 忽略
    }
  }
}
