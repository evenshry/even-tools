// ============================================================
// 分片上传管理 —— 手机 → 电脑
// - 4MB 分片，按偏移写入 .part 文件（不整驻内存）
// - .part 预分配稀疏文件，支持乱序写
// - 同名同大小复用会话 → 页面刷新/重试即断点续传
// ============================================================
import * as fs from "fs";
import * as path from "path";
import { randomUUID } from "crypto";
import type { TransferAction, TransferItem, UploadInitResult, UploadStatusResult } from "../../shared/types";

export const CHUNK_SIZE = 4 * 1024 * 1024;
const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024; // 10GB
const PROGRESS_INTERVAL = 400; // ms

interface UploadSession {
  id: string;
  name: string;
  size: number;
  totalChunks: number;
  received: Set<number>;
  receivedBytes: number;
  handle: fs.promises.FileHandle;
  partPath: string;
  createdAt: number;
  lastEmit: number;
  lastBytes: number;
  speed: number;
}

/** 清理文件名中的路径与非法字符 */
export function sanitizeName(raw: string): string {
  const base = path
    .basename(String(raw ?? ""))
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .trim();
  return (base || "未命名文件").slice(0, 180);
}

/** 落定文件重名时追加序号：name (1).ext */
function uniquePath(dir: string, name: string): string {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = path.join(dir, name);
  let i = 1;
  for (;;) {
    try {
      fs.accessSync(candidate);
    } catch {
      return candidate; // 不存在，可用
    }
    candidate = path.join(dir, `${stem} (${i++})${ext}`);
  }
}

export class UploadManager {
  private sessions = new Map<string, UploadSession>();
  private tmpDir: string;
  private receiveDir: string;
  private readonly notify: (action: TransferAction, item: TransferItem) => void;

  constructor(receiveDir: string, notify: (action: TransferAction, item: TransferItem) => void) {
    this.receiveDir = receiveDir;
    this.notify = notify;
    this.tmpDir = path.join(receiveDir, ".uploads");
    fs.mkdirSync(this.tmpDir, { recursive: true });
    this.cleanupStale();
  }

  private cleanupStale(): void {
    // 上次异常退出可能残留 .part，启动时清空
    try {
      for (const f of fs.readdirSync(this.tmpDir)) {
        if (f.endsWith(".part")) fs.rmSync(path.join(this.tmpDir, f), { force: true });
      }
    } catch {
      // 忽略
    }
  }

  private buildItem(s: UploadSession, status: TransferItem["status"], filePath?: string): TransferItem {
    return {
      id: s.id,
      direction: "in",
      name: s.name,
      size: s.size,
      transferred: s.receivedBytes,
      speed: s.speed,
      status,
      path: filePath,
      timestamp: s.createdAt,
    };
  }

  private emitProgress(s: UploadSession, force = false): void {
    const now = Date.now();
    if (!force && now - s.lastEmit < PROGRESS_INTERVAL) return;
    const dt = (now - s.lastEmit) / 1000;
    if (dt > 0.2) s.speed = Math.max(0, (s.receivedBytes - s.lastBytes) / dt);
    s.lastEmit = now;
    s.lastBytes = s.receivedBytes;
    this.notify("progress", this.buildItem(s, "active"));
  }

  async init(name: string, size: number): Promise<UploadInitResult> {
    const clean = sanitizeName(name);
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_SIZE) {
      throw new Error("文件大小无效");
    }
    // 断点续传：同名同大小的会话还在，直接续
    for (const s of this.sessions.values()) {
      if (s.name === clean && s.size === size) {
        return { uploadId: s.id, chunkSize: CHUNK_SIZE, totalChunks: s.totalChunks, receivedIndexes: [...s.received] };
      }
    }
    const id = randomUUID();
    const totalChunks = Math.max(1, Math.ceil(size / CHUNK_SIZE));
    const partPath = path.join(this.tmpDir, `${id}.part`);
    const handle = await fs.promises.open(partPath, "w");
    await handle.truncate(size); // 预分配稀疏文件
    const session: UploadSession = {
      id,
      name: clean,
      size,
      totalChunks,
      received: new Set<number>(),
      receivedBytes: 0,
      handle,
      partPath,
      createdAt: Date.now(),
      lastEmit: Date.now(),
      lastBytes: 0,
      speed: 0,
    };
    this.sessions.set(id, session);
    this.notify("start", this.buildItem(session, "active"));
    return { uploadId: id, chunkSize: CHUNK_SIZE, totalChunks, receivedIndexes: [] };
  }

  status(uploadId: string): UploadStatusResult | null {
    const s = this.sessions.get(uploadId);
    if (!s) return null;
    return { uploadId: s.id, chunkSize: CHUNK_SIZE, totalChunks: s.totalChunks, receivedIndexes: [...s.received] };
  }

  async writeChunk(uploadId: string, index: number, buf: Buffer): Promise<void> {
    const s = this.sessions.get(uploadId);
    if (!s) throw new Error("上传会话不存在");
    if (!Number.isInteger(index) || index < 0 || index >= s.totalChunks) {
      throw new Error("分片序号无效");
    }
    if (s.received.has(index)) return; // 幂等：重传的分片直接跳过
    await s.handle.write(buf, 0, buf.length, index * CHUNK_SIZE);
    s.received.add(index);
    s.receivedBytes += buf.length;
    this.emitProgress(s);
  }

  /** 校验分片数与总大小后，把 .part 重命名落定到接收目录 */
  async complete(uploadId: string): Promise<string> {
    const s = this.sessions.get(uploadId);
    if (!s) throw new Error("上传会话不存在");
    if (s.received.size !== s.totalChunks) {
      throw new Error(`分片不完整（${s.received.size}/${s.totalChunks}）`);
    }
    if (s.receivedBytes !== s.size) {
      throw new Error(`大小校验失败（${s.receivedBytes}/${s.size}）`);
    }
    await s.handle.close();
    const finalPath = uniquePath(this.receiveDir, s.name);
    await fs.promises.rename(s.partPath, finalPath);
    this.sessions.delete(uploadId);
    s.speed = 0;
    this.notify("complete", this.buildItem(s, "done", finalPath));
    return finalPath;
  }
}
