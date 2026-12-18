// ============================================================
// etools 桌面壳主进程 —— 一套代码同时承载两个引擎：
// - capture 引擎（./capture）：HTTP(S) 抓包代理，默认不监听，
//   由用户在界面上点「开启监听」才开始抓包
// - drop 引擎（./drop）：局域网互传服务，随应用自动启动，托盘常驻
// IPC channel 名保持 ecap:* / edrop:* 原样，两套模块 UI 零改动移植
// ============================================================
import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  Notification,
  clipboard,
  dialog,
  ipcMain,
  powerSaveBlocker,
  shell,
  nativeImage,
} from "electron";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { randomUUID } from "crypto";
import { CaptureServer } from "./capture/captureServer";
import {
  initSystemProxyBackupDir,
  isSystemProxyTakenOver,
  toggleSystemProxy,
} from "./capture/systemProxy";
import { DropServer } from "./drop/server";
import { SettingsStore } from "./drop/settings";
import { listInterfaces } from "./drop/net";
import type {
  BreakpointReleasePayload,
  BreakpointSetting,
  CaptureSession,
  ProxyStatus,
  RewriteRule,
  ScopeSetting,
  ThrottleSetting,
  UpstreamProxySetting,
} from "../shared/capture";
import type {
  EdropEvent,
  Settings,
  TransferPayload,
} from "../shared/types";

// —— capture 引擎常量 ——
const CAPTURE_PREFERRED_PORT = 8899;
const CAPTURE_PORT_ATTEMPTS = 10; // 8899..8908

// —— drop 引擎常量 ——
const DROP_PREFERRED_PORT = 8890;
const DROP_PORT_ATTEMPTS = 10; // 8890..8899

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

// capture 引擎状态
let captureServer: CaptureServer | null = null;
/** 系统代理是否处于本应用接管态：决定退出时是否需要恢复 */
let systemProxyTakenOver = false;

// drop 引擎状态
let dropServer: DropServer | null = null;
let store: SettingsStore | null = null;
let powerSaveId: number | null = null;
const activeTransfers = new Set<string>();

const isDev = !!process.env.VITE_DEV_SERVER_URL;

function broadcast(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

// ============================================================
// capture 引擎（抓包代理）
// ============================================================

async function startProxy(): Promise<ProxyStatus> {
  if (!captureServer) return Promise.reject(new Error("capture server 未初始化"));
  if (captureServer.buildStatus().running) {
    return captureServer.buildStatus(); // 已在监听，避免重复启动
  }
  const caDir = path.join(app.getPath("userData"), "ca");
  let lastError: string | null = null;
  for (let i = 0; i < CAPTURE_PORT_ATTEMPTS; i++) {
    const port = CAPTURE_PREFERRED_PORT + i;
    try {
      await captureServer.start(port, caDir);
      console.log(`[even-capture] proxy started on :${port}`);
      return captureServer.buildStatus();
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.warn(`[even-capture] proxy start failed on :${port} → ${lastError}`);
      captureServer.stop();
    }
  }
  return captureServer.buildStatus(lastError ?? "代理启动失败");
}

/** 停止监听：先恢复用户网络（系统代理接管中则先还原），再关闭端口监听 */
async function stopProxy(): Promise<ProxyStatus> {
  if (systemProxyTakenOver) {
    const recovered = await toggleSystemProxy(false, "", 0);
    systemProxyTakenOver = recovered.enabled;
  }
  captureServer?.stop();
  return captureServer!.buildStatus();
}

function registerCaptureIpc(): void {
  ipcMain.handle("ecap:get-status", () => captureServer!.buildStatus());
  ipcMain.handle("ecap:start-listener", async () => {
    const st = await startProxy();
    broadcast("ecap:status", st);
    return st;
  });
  ipcMain.handle("ecap:stop-listener", async () => {
    const st = await stopProxy();
    broadcast("ecap:status", st);
    return st;
  });
  ipcMain.handle("ecap:set-paused", (_e, paused: boolean) => {
    captureServer!.setPaused(paused);
  });
  ipcMain.handle("ecap:clear-sessions", () => {
    captureServer!.clearSessions();
  });
  ipcMain.handle("ecap:toggle-system-proxy", async (_e, enable: boolean) => {
    const st = captureServer!.buildStatus();
    const host = st.lanAddresses[0] ?? "127.0.0.1";
    const result = await toggleSystemProxy(enable, host, st.port);
    systemProxyTakenOver = result.enabled;
    return result;
  });
  ipcMain.handle("ecap:get-system-proxy", () => isSystemProxyTakenOver());
  ipcMain.handle("ecap:open-external", (_e, url: string) => {
    // 只放行 http/https，防止 file:// 等任意协议被 shell.openExternal 执行
    if (typeof url === "string" && /^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
  });
  ipcMain.handle("ecap:reveal-cert", () => {
    const st = captureServer!.buildStatus();
    shell.showItemInFolder(st.caPath);
  });

  // —— 会话 / 抓包控制 ——
  ipcMain.handle("ecap:set-scope", (_e, scope: ScopeSetting) => {
    captureServer!.setScope(scope);
  });
  ipcMain.handle("ecap:replay", (_e, session: CaptureSession) =>
    captureServer!.replay(session),
  );
  ipcMain.handle("ecap:set-rewrite-rules", (_e, rules: RewriteRule[]) => {
    captureServer!.setRewriteRules(rules);
  });
  ipcMain.handle("ecap:set-throttle", (_e, setting: ThrottleSetting) => {
    captureServer!.setThrottle(setting);
  });
  ipcMain.handle("ecap:set-upstream-proxy", (_e, setting: UpstreamProxySetting) => {
    captureServer!.setUpstreamProxy(setting);
  });
  ipcMain.handle("ecap:set-breakpoints", (_e, setting: BreakpointSetting) => {
    captureServer!.setBreakpoints(setting);
  });
  ipcMain.handle("ecap:release-breakpoint", (_e, payload: BreakpointReleasePayload) => {
    captureServer!.releaseBreakpoint(payload);
  });
  ipcMain.handle(
    "ecap:save-file",
    async (_e, name: string, content: string): Promise<string | null> => {
      if (!mainWindow) return null;
      const result = await dialog.showSaveDialog(mainWindow, { defaultPath: name });
      if (result.canceled || !result.filePath) return null;
      await import("fs").then((f) => f.promises.writeFile(result.filePath!, content, "utf-8"));
      return result.filePath;
    },
  );
  ipcMain.handle(
    "ecap:save-binary",
    async (_e, name: string, base64: string): Promise<string | null> => {
      if (!mainWindow) return null;
      const result = await dialog.showSaveDialog(mainWindow, { defaultPath: name });
      if (result.canceled || !result.filePath) return null;
      await import("fs").then((f) =>
        f.promises.writeFile(result.filePath!, Buffer.from(base64, "base64")),
      );
      return result.filePath;
    },
  );
}

// ============================================================
// drop 引擎（局域网互传）
// ============================================================

function sendDropEvent(event: EdropEvent): void {
  broadcast("edrop:event", event);
}

function buildDropStatus() {
  const interfaces = listInterfaces();
  const saved = store!.settings.interfaceAddress;
  const selectedAddress =
    saved && interfaces.some((i) => i.address === saved)
      ? saved
      : interfaces[0]?.address ?? null;
  const running = dropServer?.running ?? false;
  return {
    running,
    port: dropServer?.port ?? DROP_PREFERRED_PORT,
    token: dropServer?.token ?? "",
    interfaces,
    selectedAddress,
    url:
      running && selectedAddress
        ? `http://${selectedAddress}:${dropServer!.port}/?t=${dropServer!.token}`
        : null,
    error: dropServer?.error ?? null,
    receiveDir: store!.settings.receiveDir,
    autoStart: store!.settings.autoStart,
    deviceName: os.hostname(),
  };
}

async function startDropServer() {
  if (!dropServer || !store) return buildDropStatus();
  if (dropServer.running) return buildDropStatus();
  let lastError: string | null = null;
  for (let i = 0; i < DROP_PORT_ATTEMPTS; i++) {
    try {
      await dropServer.start(DROP_PREFERRED_PORT + i, store.settings.receiveDir);
      const interfaces = listInterfaces();
      const addr = interfaces[0]?.address ?? "127.0.0.1";
      console.log(
        `[even-drop] transfer server started on :${DROP_PREFERRED_PORT + i} → http://${addr}:${DROP_PREFERRED_PORT + i}/?t=${dropServer.token}`,
      );
      lastError = null;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.warn(`[even-drop] port :${DROP_PREFERRED_PORT + i} failed → ${lastError}`);
    }
  }
  if (lastError) dropServer.error = `服务启动失败：${lastError}`;
  return buildDropStatus();
}

function applyLoginItem(enabled: boolean): void {
  try {
    app.setLoginItemSettings({ openAtLogin: enabled });
  } catch {
    // 忽略平台差异
  }
}

// —— 传输事件：转发渲染进程 + 历史记录 + 防休眠 ——

function updatePowerSave(): void {
  const shouldBlock = activeTransfers.size > 0;
  if (shouldBlock && powerSaveId === null) {
    powerSaveId = powerSaveBlocker.start("prevent-app-suspension");
  } else if (!shouldBlock && powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
    powerSaveBlocker.stop(powerSaveId);
    powerSaveId = null;
  }
}

function onTransfer(payload: TransferPayload): void {
  const { action, item } = payload;
  if (action === "start") activeTransfers.add(item.id);
  if (action === "complete" || action === "failed") activeTransfers.delete(item.id);
  updatePowerSave();
  sendDropEvent({ type: "transfer", action, item });
  if (action === "complete") {
    store!.addHistory({
      id: item.id,
      direction: item.direction,
      name: item.name,
      size: item.size || item.transferred,
      path: item.path,
      timestamp: item.timestamp,
    });
  }
}

function onTextIn(payload: { content: string }): void {
  const { content } = payload;
  clipboard.writeText(content);
  const id = randomUUID();
  sendDropEvent({ type: "text", id, direction: "in", content, timestamp: Date.now() });
  try {
    const notification = new Notification({
      title: "收到新文本",
      body: content.slice(0, 60) + (content.length > 60 ? "…" : ""),
      silent: false,
    });
    notification.on("click", () => showWindow());
    notification.show();
  } catch {
    // 通知失败不影响主流程
  }
}

type ShareFileList = ReturnType<DropServer["share"]["list"]>;

function registerDropIpc(): void {
  ipcMain.handle("edrop:get-status", () => buildDropStatus());
  ipcMain.handle("edrop:start-server", () => startDropServer());
  ipcMain.handle("edrop:stop-server", () => {
    dropServer?.stop();
    return buildDropStatus();
  });

  ipcMain.handle("edrop:set-settings", (_e, patch: Partial<Settings>) => {
    const s = store!.settings;
    if (patch.interfaceAddress !== undefined) {
      s.interfaceAddress = patch.interfaceAddress;
    }
    if (patch.autoStart !== undefined) {
      s.autoStart = !!patch.autoStart;
      applyLoginItem(s.autoStart);
    }
    if (patch.receiveDir !== undefined && patch.receiveDir !== s.receiveDir) {
      s.receiveDir = String(patch.receiveDir);
      fs.mkdirSync(s.receiveDir, { recursive: true });
      // 接收目录变更需要重建上传管理器：重启服务
      if (dropServer?.running) {
        dropServer.stop();
        void startDropServer();
      }
    }
    store!.save();
    const status = buildDropStatus();
    sendDropEvent({ type: "status", status });
    return s;
  });

  ipcMain.handle("edrop:choose-receive-dir", async (): Promise<string | null> => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "选择接收目录",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("edrop:get-history", () => store!.history);
  ipcMain.handle("edrop:clear-history", () => store!.clearHistory());
  ipcMain.handle("edrop:open-history-item", (_e, id: string) => {
    const entry = store!.history.find((h) => h.id === id);
    if (entry?.path && fs.existsSync(entry.path)) {
      shell.showItemInFolder(entry.path);
    }
  });

  ipcMain.handle("edrop:get-share-files", () => dropServer!.share.list());
  ipcMain.handle("edrop:add-share-files", async (): Promise<ShareFileList> => {
    if (!mainWindow) return dropServer!.share.list();
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "添加要共享给手机的文件",
      properties: ["openFile", "multiSelections"],
    });
    if (!result.canceled && result.filePaths.length > 0) {
      dropServer!.share.addPaths(result.filePaths);
    }
    return dropServer!.share.list();
  });
  ipcMain.handle("edrop:add-share-paths", (_e, paths: unknown) => {
    if (Array.isArray(paths)) {
      dropServer!.share.addPaths(paths.filter((p): p is string => typeof p === "string"));
    }
    return dropServer!.share.list();
  });
  ipcMain.handle("edrop:remove-share-file", (_e, id: string) => dropServer!.share.remove(id));
  ipcMain.handle("edrop:clear-share-files", () => dropServer!.share.clear());

  ipcMain.handle("edrop:copy-text", (_e, text: unknown) => {
    if (typeof text === "string") clipboard.writeText(text);
  });
  ipcMain.handle("edrop:send-text", (_e, content: unknown) => {
    if (typeof content !== "string" || !content.trim()) return;
    dropServer?.sendTextToMobile(content.slice(0, 20000));
    sendDropEvent({ type: "text", id: randomUUID(), direction: "out", content, timestamp: Date.now() });
  });
}

// ============================================================
// 窗口 / 托盘
// ============================================================

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1040,
    minHeight: 640,
    title: "etools",
    backgroundColor: "#f7f8fa",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // 窗口标题固定，页面 document.title 不覆盖
  mainWindow.on("page-title-updated", (e) => e.preventDefault());

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL!);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist-renderer", "index.html"));
  }

  // 关闭窗口 = 隐藏到托盘（托盘菜单里可真正退出）
  mainWindow.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // 外链一律走系统浏览器（仅 http/https）
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  mainWindow.show();
  mainWindow.focus();
}

async function createTray(): Promise<void> {
  let icon = nativeImage.createEmpty();
  try {
    icon = (await app.getFileIcon(process.execPath)).resize({ width: 16, height: 16 });
  } catch {
    // 取不到应用图标就用空图
  }
  tray = new Tray(icon);
  tray.setToolTip("etools —— 工具箱");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "显示主窗口", click: () => showWindow() },
      {
        label: "开机自启",
        type: "checkbox",
        checked: store?.settings.autoStart ?? false,
        click: (item) => {
          if (!store) return;
          store.settings.autoStart = item.checked;
          store.save();
          applyLoginItem(item.checked);
          sendDropEvent({ type: "status", status: buildDropStatus() });
        },
      },
      { type: "separator" },
      {
        label: "退出",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on("click", () => showWindow());
}

// ============================================================
// 应用生命周期
// ============================================================

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());

  app.whenReady().then(async () => {
    // —— capture 引擎初始化 ——
    initSystemProxyBackupDir(app.getPath("userData"));
    // 上次可能崩溃/强制退出：快照残留说明系统代理仍指向本应用端口。
    // 启动时立即自动恢复用户原设置（安全优先）——任何残留都不能卡住用户网络；
    // 正常退出时 before-quit 已恢复并删除快照，不会走到这里。
    if (isSystemProxyTakenOver()) {
      const recovered = await toggleSystemProxy(false, "", 0);
      systemProxyTakenOver = recovered.enabled;
    } else {
      systemProxyTakenOver = false;
    }
    captureServer = new CaptureServer();
    captureServer.on("session:new", (s: CaptureSession) => broadcast("ecap:session-new", s));
    captureServer.on("session:update", (s: CaptureSession) => broadcast("ecap:session-update", s));
    captureServer.on("status", (st: ProxyStatus) => broadcast("ecap:status", st));
    captureServer.on("history:loaded", (sessions: CaptureSession[]) =>
      broadcast("ecap:history-loaded", sessions),
    );
    captureServer.on("breakpoint:hold", (hold: unknown) => broadcast("ecap:breakpoint-hold", hold));

    // —— drop 引擎初始化 ——
    const defaultReceiveDir = path.join(app.getPath("downloads"), "Even Drop");
    store = new SettingsStore(app.getPath("userData"), defaultReceiveDir);
    fs.mkdirSync(store.settings.receiveDir, { recursive: true });
    dropServer = new DropServer();
    dropServer.on("transfer", (payload: TransferPayload) => onTransfer(payload));
    dropServer.on("text-in", (payload: { content: string }) => onTextIn(payload));
    dropServer.on("share-changed", () => sendDropEvent({ type: "share-changed" }));

    registerCaptureIpc();
    registerDropIpc();

    // capture：默认不监听，只推送一次初始状态（running: false）供 UI 渲染
    broadcast("ecap:status", captureServer.buildStatus());
    // drop：服务随应用自动启动
    applyLoginItem(store.settings.autoStart);
    await startDropServer();

    createTray();
    createWindow();
  });

  app.on("activate", () => showWindow());

  app.on("window-all-closed", () => {
    // 托盘常驻：窗口全关也保持运行（macOS 惯例；Win 下 close 已被拦截，走不到这里）
    if (process.platform !== "darwin" && !tray) app.quit();
  });

  app.on("before-quit", (event) => {
    if (quitting) {
      dropServer?.stop();
      return;
    }
    quitting = true;
    // capture 引擎只有接管过系统代理才需要恢复；用户从未开启过开关时绝不触碰系统代理，
    // 避免清掉用户自己配置的代理
    if (!systemProxyTakenOver) {
      captureServer?.stop();
      dropServer?.stop();
      return;
    }
    event.preventDefault();
    void (async () => {
      try {
        const st = captureServer?.buildStatus();
        if (st) {
          const host = st.lanAddresses[0] ?? "127.0.0.1";
          await toggleSystemProxy(false, host, st.port);
        }
      } finally {
        captureServer?.stop();
        dropServer?.stop();
        app.exit(0);
      }
    })();
  });
}
