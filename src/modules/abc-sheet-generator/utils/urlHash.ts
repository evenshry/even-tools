// URL 分享：abcText ↔ 查询参数 s 编解码（浏览器原生 btoa/atob + UTF-8 安全化）
// 不引入 pako/deflate，纯 base64（压缩率够用：一个模板 ≈ 200-400 byte → hash ≈ 300-500 字符）
// 网站端 BrowserRouter：/abc-sheet-generator?s=xxx
// 桌面端 HashRouter：#/abc-sheet-generator?s=xxx
const isDesktop = import.meta.env.VITE_TARGET === "desktop";
const SHARE_PATH = "/abc-sheet-generator";

export function encodeAbcToHash(abcText: string): string {
  const utf8 = encodeURIComponent(abcText);
  const base64 = btoa(utf8);
  // URL-safe base64：+→-  /→_  =→去掉
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeHashToAbc(hashPart: string): string | null {
  try {
    // URL-safe → 标准 base64
    let b64 = hashPart.replace(/-/g, "+").replace(/_/g, "/");
    // 补回 padding
    while (b64.length % 4 !== 0) b64 += "=";
    const utf8 = atob(b64);
    return decodeURIComponent(utf8);
  } catch {
    return null;
  }
}

/** 读取当前路由的 query 部分：网站端从 location.search，桌面端从 hash */
function readShareParams(): { path: string; search: string } {
  if (isDesktop) {
    const raw = window.location.hash.replace(/^#/, "");
    const q = raw.indexOf("?");
    return q < 0 ? { path: raw, search: "" } : { path: raw.slice(0, q), search: raw.slice(q + 1) };
  }
  return {
    path: window.location.pathname,
    search: window.location.search.replace(/^\?/, ""),
  };
}

/** 生成完整分享 URL（网站端 /abc-sheet-generator?s=xxx，桌面端 #/abc-sheet-generator?s=xxx） */
export function buildShareUrl(abcText: string): string {
  const encoded = encodeAbcToHash(abcText);
  const params = new URLSearchParams(readShareParams().search);
  params.set("s", encoded);
  const query = params.toString();
  if (isDesktop) {
    return `${window.location.origin}${window.location.pathname}${window.location.search}#${SHARE_PATH}?${query}`;
  }
  return `${window.location.origin}${SHARE_PATH}?${query}`;
}

/** 从当前 URL 读取 s 参数，不要求 s 排在首位 */
export function readShareUrl(): string | null {
  const { search } = readShareParams();
  if (!search) return null;
  const s = new URLSearchParams(search).get("s");
  if (!s) return null;
  return decodeHashToAbc(s);
}

/** 把 s 参数从 URL 移除（恢复后保持 URL 干净），保留其他 query 参数 */
export function clearShareParam() {
  const { path, search } = readShareParams();
  const params = new URLSearchParams(search);
  if (!params.has("s")) return;
  params.delete("s");
  const rest = params.toString();
  const query = rest ? `?${rest}` : "";
  if (isDesktop) {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}#${path}${query}`,
    );
  } else {
    window.history.replaceState(null, "", `${path}${query}${window.location.hash}`);
  }
}
