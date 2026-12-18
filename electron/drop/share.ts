// ============================================================
// 共享队列 —— 电脑 → 手机，供手机页面浏览下载
// ============================================================
import { randomUUID } from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { SharedFile } from "../../shared/types";

export class ShareManager {
  private files: SharedFile[] = [];
  private readonly onChange: () => void;

  constructor(onChange: () => void) {
    this.onChange = onChange;
  }

  list(): SharedFile[] {
    return this.files;
  }

  get(id: string): SharedFile | null {
    return this.files.find((f) => f.id === id) ?? null;
  }

  addPaths(paths: string[]): SharedFile[] {
    for (const p of paths) {
      if (typeof p !== "string" || !path.isAbsolute(p)) continue;
      if (this.files.some((f) => f.path === p)) continue; // 已在队列
      let stat: fs.Stats;
      try {
        stat = fs.statSync(p);
      } catch {
        continue; // 路径不存在
      }
      this.files.push({
        id: randomUUID(),
        name: path.basename(p),
        size: stat.size,
        isDir: stat.isDirectory(),
        path: p,
        timestamp: Date.now(),
      });
    }
    this.onChange();
    return this.files;
  }

  remove(id: string): void {
    this.files = this.files.filter((f) => f.id !== id);
    this.onChange();
  }

  clear(): void {
    this.files = [];
    this.onChange();
  }
}
