// ============================================================
// preload —— contextBridge 同时暴露两套类型安全的桥接 API
// - window.ecap：抓包引擎（channel 前缀 ecap:*）
// - window.edrop：互传引擎（channel 前缀 edrop:*）
// ============================================================
import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  BreakpointHold,
  BreakpointReleasePayload,
  BreakpointSetting,
  CaptureSession,
  ProxyStatus,
  ReplayResult,
  RewriteRule,
  ScopeSetting,
  SystemProxyResult,
  ThrottleSetting,
  UpstreamProxySetting,
} from "../shared/capture";
import type {
  EdropEvent,
  HistoryEntry,
  ServerStatus,
  Settings,
  SharedFile,
} from "../shared/types";

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_e: unknown, payload: T): void => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
}

// —— 抓包引擎桥接（与 even-capture 完全一致）——
const ecapBridge = {
  getStatus: (): Promise<ProxyStatus> => ipcRenderer.invoke("ecap:get-status"),
  startListener: (): Promise<ProxyStatus> => ipcRenderer.invoke("ecap:start-listener"),
  stopListener: (): Promise<ProxyStatus> => ipcRenderer.invoke("ecap:stop-listener"),
  setPaused: (paused: boolean): Promise<void> => ipcRenderer.invoke("ecap:set-paused", paused),
  clearSessions: (): Promise<void> => ipcRenderer.invoke("ecap:clear-sessions"),
  toggleSystemProxy: (enable: boolean): Promise<SystemProxyResult> =>
    ipcRenderer.invoke("ecap:toggle-system-proxy", enable),
  getSystemProxy: (): Promise<boolean> => ipcRenderer.invoke("ecap:get-system-proxy"),
  saveFile: (name: string, content: string): Promise<string | null> =>
    ipcRenderer.invoke("ecap:save-file", name, content),
  saveBinary: (name: string, base64: string): Promise<string | null> =>
    ipcRenderer.invoke("ecap:save-binary", name, base64),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke("ecap:open-external", url),
  revealCert: (): Promise<void> => ipcRenderer.invoke("ecap:reveal-cert"),

  setScope: (scope: ScopeSetting): Promise<void> => ipcRenderer.invoke("ecap:set-scope", scope),
  replay: (session: CaptureSession): Promise<ReplayResult> =>
    ipcRenderer.invoke("ecap:replay", session),

  setRewriteRules: (rules: RewriteRule[]): Promise<void> =>
    ipcRenderer.invoke("ecap:set-rewrite-rules", rules),
  setThrottle: (setting: ThrottleSetting): Promise<void> =>
    ipcRenderer.invoke("ecap:set-throttle", setting),
  setUpstreamProxy: (setting: UpstreamProxySetting): Promise<void> =>
    ipcRenderer.invoke("ecap:set-upstream-proxy", setting),
  setBreakpoints: (setting: BreakpointSetting): Promise<void> =>
    ipcRenderer.invoke("ecap:set-breakpoints", setting),
  releaseBreakpoint: (payload: BreakpointReleasePayload): Promise<void> =>
    ipcRenderer.invoke("ecap:release-breakpoint", payload),

  onSessionNew: (cb: (s: CaptureSession) => void) => subscribe("ecap:session-new", cb),
  onSessionUpdate: (cb: (s: CaptureSession) => void) => subscribe("ecap:session-update", cb),
  onStatus: (cb: (s: ProxyStatus) => void) => subscribe("ecap:status", cb),
  onBreakpointHold: (cb: (h: BreakpointHold) => void) => subscribe("ecap:breakpoint-hold", cb),
};

// —— 互传引擎桥接（与 even-drop 完全一致）——
const edropBridge = {
  getStatus: (): Promise<ServerStatus> => ipcRenderer.invoke("edrop:get-status"),
  startServer: (): Promise<ServerStatus> => ipcRenderer.invoke("edrop:start-server"),
  stopServer: (): Promise<ServerStatus> => ipcRenderer.invoke("edrop:stop-server"),

  setSettings: (patch: Partial<Settings>): Promise<Settings> =>
    ipcRenderer.invoke("edrop:set-settings", patch),
  chooseReceiveDir: (): Promise<string | null> => ipcRenderer.invoke("edrop:choose-receive-dir"),

  getHistory: (): Promise<HistoryEntry[]> => ipcRenderer.invoke("edrop:get-history"),
  clearHistory: (): Promise<void> => ipcRenderer.invoke("edrop:clear-history"),
  openHistoryItem: (id: string): Promise<void> => ipcRenderer.invoke("edrop:open-history-item", id),

  getShareFiles: (): Promise<SharedFile[]> => ipcRenderer.invoke("edrop:get-share-files"),
  addShareFiles: (): Promise<SharedFile[]> => ipcRenderer.invoke("edrop:add-share-files"),
  addSharePaths: (paths: string[]): Promise<SharedFile[]> =>
    ipcRenderer.invoke("edrop:add-share-paths", paths),
  removeShareFile: (id: string): Promise<void> => ipcRenderer.invoke("edrop:remove-share-file", id),
  clearShareFiles: (): Promise<void> => ipcRenderer.invoke("edrop:clear-share-files"),

  copyText: (text: string): Promise<void> => ipcRenderer.invoke("edrop:copy-text", text),
  sendText: (content: string): Promise<void> => ipcRenderer.invoke("edrop:send-text", content),

  // 拖拽文件时取绝对路径（Electron 32+ 需要 webUtils）
  getPathForFile: (file: unknown): string =>
    webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0]),

  onEvent: (cb: (event: EdropEvent) => void) => subscribe("edrop:event", cb),
};

contextBridge.exposeInMainWorld("ecap", ecapBridge);
contextBridge.exposeInMainWorld("edrop", edropBridge);
