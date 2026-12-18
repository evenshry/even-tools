// ============================================================
// Even Drop 局域网传输服务
// - HTTP：手机页面直出 + 分片上传 + 下载（Range / 文件夹 zip）
// - WebSocket：文本互传、共享列表变更推送
// - 所有请求/连接必须带 ?t=<token>，无 token 一律 401
// ============================================================
import * as http from "http";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { randomInt, randomUUID } from "crypto";
import { EventEmitter } from "events";
import { WebSocketServer, WebSocket } from "ws";
import archiver from "archiver";
import { CHUNK_SIZE, UploadManager } from "./uploads";
import { ShareManager } from "./share";
import type {
  SharedFile,
  TransferAction,
  TransferItem,
  TransferPayload,
  UploadInitResult,
} from "../../shared/types";

const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024; // 10GB

function json(res: http.ServerResponse, code: number, data: unknown): void {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (c: Buffer) => {
      total += c.length;
      if (total > limit) {
        reject(new Error("请求体过大"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** RFC 5987 编码，支持中文文件名 */
function contentDisposition(name: string): string {
  return `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  )}`;
}

export class DropServer extends EventEmitter {
  running = false;
  port = 8890;
  token = "";
  error: string | null = null;

  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();
  /** 最近文本（新手机连接/刷新后补发，cap 20） */
  private recentTexts: { content: string; timestamp: number }[] = [];
  private uploads: UploadManager | null = null;
  readonly share = new ShareManager(() => this.handleShareChanged());

  // —— 生命周期 ——

  async start(port: number, receiveDir: string): Promise<void> {
    fs.mkdirSync(receiveDir, { recursive: true });
    this.uploads = new UploadManager(receiveDir, (action, item) => this.emitTransfer(action, item));
    this.token = String(randomInt(0, 1_000_000)).padStart(6, "0");

    const server = http.createServer((req, res) => this.handle(req, res));
    this.wss = new WebSocketServer({ noServer: true });
    server.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.searchParams.get("t") !== this.token) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      this.wss!.handleUpgrade(req, socket, head, (ws) => {
        this.clients.add(ws);
        ws.on("close", () => this.clients.delete(ws));
        ws.on("error", () => this.clients.delete(ws));
        ws.on("message", (data) => this.onWsMessage(data));
        // 新连接补发最近文本（页面刷新不丢）
        if (this.recentTexts.length > 0) {
          try {
            ws.send(JSON.stringify({ type: "texts", items: this.recentTexts }));
          } catch {
            // 忽略
          }
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "0.0.0.0", () => resolve());
    });
    this.httpServer = server;
    this.port = port;
    this.running = true;
    this.error = null;
  }

  stop(): void {
    for (const ws of this.clients) {
      try {
        ws.close();
      } catch {
        // 忽略
      }
    }
    this.clients.clear();
    this.httpServer?.close();
    this.httpServer = null;
    this.wss = null;
    this.uploads = null;
    this.running = false;
  }

  // —— 对主进程的事件 ——

  private emitTransfer(action: TransferAction, item: TransferItem): void {
    this.emit("transfer", { action, item } satisfies TransferPayload);
  }

  private handleShareChanged(): void {
    this.broadcastMobile({ type: "files" });
    this.emit("share-changed");
  }

  // —— WebSocket ——

  private onWsMessage(data: unknown): void {
    let msg: { type?: string; content?: unknown };
    try {
      msg = JSON.parse(String(data)) as { type?: string; content?: unknown };
    } catch {
      return;
    }
    if (msg.type === "text" && typeof msg.content === "string" && msg.content.trim().length > 0) {
      this.emit("text-in", { content: msg.content.slice(0, 20000) });
    }
  }

  /** 电脑 → 手机 文本广播 */
  sendTextToMobile(content: string): void {
    this.recentTexts.push({ content, timestamp: Date.now() });
    if (this.recentTexts.length > 20) this.recentTexts.shift();
    this.broadcastMobile({ type: "text", content, from: "computer" });
  }

  private broadcastMobile(payload: Record<string, unknown>): void {
    const text = JSON.stringify(payload);
    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(text);
        } catch {
          // 忽略
        }
      }
    }
  }

  // —— 路由 ——

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    // token 校验：所有资源（页面、API、ws）统一入口
    if (url.searchParams.get("t") !== this.token) {
      res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<!doctype html><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>" +
        "<body style=\"font-family:-apple-system,sans-serif;display:grid;place-items:center;height:100vh;color:#666;margin:0\">" +
        "配对码无效或已过期，请在电脑端重新扫码</body>",
      );
      return;
    }
    const p = url.pathname;
    try {
      if (req.method === "GET" && (p === "/" || p === "/index.html")) return this.serveMobile(res);
      if (req.method === "GET" && p === "/api/info") return json(res, 200, { name: os.hostname(), platform: process.platform });
      if (req.method === "GET" && p === "/api/files") return json(res, 200, this.share.list());
      if (req.method === "POST" && p === "/api/upload/init") return void this.apiUploadInit(req, res);
      if (req.method === "POST" && p === "/api/upload/chunk") return void this.apiUploadChunk(req, res, url);
      if (req.method === "POST" && p === "/api/upload/complete") return void this.apiUploadComplete(req, res);
      if (req.method === "GET" && p === "/api/upload/status") return this.apiUploadStatus(res, url);
      const dl = /^\/api\/download\/([\w-]+)$/.exec(p);
      if (dl && req.method === "GET") return void this.apiDownload(res, dl[1], req);
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) json(res, 400, { error: message });
      else res.destroy();
    }
  }

  /** 手机页面单文件直出（asar 内用相对路径解析） */
  private serveMobile(res: http.ServerResponse): void {
    try {
      const html = fs.readFileSync(path.join(__dirname, "..", "mobile", "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("手机页面资源缺失");
    }
  }

  // —— 上传 API ——

  private async apiUploadInit(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const body = await readBody(req, 64 * 1024);
    const parsed = JSON.parse(body.toString("utf-8") || "{}") as { name?: unknown; size?: unknown };
    if (!this.uploads) throw new Error("服务未就绪");
    const name = typeof parsed.name === "string" ? parsed.name : "";
    const size = Number(parsed.size);
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_SIZE) {
      json(res, 400, { error: "文件大小无效" });
      return;
    }
    const result: UploadInitResult = await this.uploads.init(name, size);
    json(res, 200, result);
  }

  private async apiUploadChunk(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
    const uploadId = String(url.searchParams.get("uploadId") ?? "");
    const index = Number(url.searchParams.get("index"));
    const buf = await readBody(req, CHUNK_SIZE + 1024 * 1024);
    if (!this.uploads) throw new Error("服务未就绪");
    await this.uploads.writeChunk(uploadId, index, buf);
    json(res, 200, { ok: true });
  }

  private async apiUploadComplete(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const body = await readBody(req, 8 * 1024);
    const parsed = JSON.parse(body.toString("utf-8") || "{}") as { uploadId?: unknown };
    if (!this.uploads) throw new Error("服务未就绪");
    const finalPath = await this.uploads.complete(String(parsed.uploadId ?? ""));
    json(res, 200, { ok: true, name: path.basename(finalPath) });
  }

  private apiUploadStatus(res: http.ServerResponse, url: URL): void {
    const st = this.uploads?.status(String(url.searchParams.get("uploadId") ?? ""));
    if (!st) {
      json(res, 404, { error: "上传会话不存在" });
      return;
    }
    json(res, 200, st);
  }

  // —— 下载 API ——

  private apiDownload(res: http.ServerResponse, id: string, req: http.IncomingMessage): void {
    const file = this.share.get(id);
    if (!file || !fs.existsSync(file.path)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("文件不存在或已被移除");
      return;
    }
    if (file.isDir) {
      this.downloadZip(res, file);
    } else {
      this.downloadFile(res, file, req);
    }
  }

  private downloadFile(res: http.ServerResponse, file: SharedFile, req: http.IncomingMessage): void {
    const stat = fs.statSync(file.path);
    const base: TransferItem = {
      id: randomUUID(),
      direction: "out",
      name: file.name,
      size: stat.size,
      transferred: 0,
      speed: 0,
      status: "active",
      timestamp: Date.now(),
    };
    this.emitTransfer("start", { ...base });

    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (range && stat.size > 0) {
      if (range[1]) start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), stat.size - 1);
      if (start > end || start >= stat.size) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
        res.end();
        return;
      }
      status = 206;
    }
    const headers: http.OutgoingHttpHeaders = {
      "Content-Type": "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Disposition": contentDisposition(file.name),
    };
    if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
    res.writeHead(status, headers);

    const stream = fs.createReadStream(file.path, { start, end });
    let sent = start;
    let lastEmit = Date.now();
    let lastBytes = start;
    stream.on("data", (c: Buffer | string) => {
      sent += c.length;
      const now = Date.now();
      if (now - lastEmit >= 400) {
        const dt = (now - lastEmit) / 1000;
        const speed = dt > 0.2 ? (sent - lastBytes) / dt : base.speed;
        lastEmit = now;
        lastBytes = sent;
        this.emitTransfer("progress", { ...base, transferred: sent, speed });
      }
    });
    stream.on("error", () => {
      this.emitTransfer("failed", { ...base, transferred: sent, status: "failed" });
      res.destroy();
    });
    let failed = false;
    res.on("close", () => {
      stream.destroy();
      if (failed) return;
      const completed = sent >= stat.size;
      this.emitTransfer(completed ? "complete" : "failed", {
        ...base,
        transferred: sent,
        status: completed ? "done" : "failed",
        path: file.path,
      });
    });
    res.on("error", () => {
      failed = true;
      stream.destroy();
    });
    stream.pipe(res);
  }

  private downloadZip(res: http.ServerResponse, file: SharedFile): void {
    const base: TransferItem = {
      id: randomUUID(),
      direction: "out",
      name: `${file.name}.zip`,
      size: 0,
      transferred: 0,
      speed: 0,
      status: "active",
      timestamp: Date.now(),
    };
    this.emitTransfer("start", { ...base });
    let sent = 0;
    let failed = false;
    res.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Disposition": contentDisposition(`${file.name}.zip`),
    });
    const archive = archiver("zip", { zlib: { level: 1 } });
    archive.on("data", (c: Buffer | string) => {
      sent += c.length;
    });
    archive.on("error", () => {
      failed = true;
      this.emitTransfer("failed", { ...base, status: "failed" });
      res.destroy();
    });
    res.on("close", () => {
      if (!failed) {
        this.emitTransfer("complete", {
          ...base,
          size: sent,
          transferred: sent,
          status: "done",
          path: file.path,
        });
      }
    });
    archive.pipe(res);
    archive.directory(file.path, file.name);
    void archive.finalize();
  }
}
