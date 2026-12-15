// URL hash 分享：abcText ↔ hash 编解码（浏览器原生 btoa/atob + UTF-8 安全化）
// 不引入 pako/deflate，纯 base64（压缩率够用：一个模板 ≈ 200-400 byte → hash ≈ 300-500 字符）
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

/** 生成完整分享 URL（含 hash router 前缀 #/abc-sheet-generator?s=xxx） */
export function buildShareUrl(abcText: string): string {
  const encoded = encodeAbcToHash(abcText);
  const base = window.location.origin + window.location.pathname;
  return `${base}#/abc-sheet-generator?s=${encoded}`;
}

/** 从当前 URL 读取 ?s= 参数（hash 路由的 query 部分） */
export function readShareUrl(): string | null {
  const hash = window.location.hash;
  // hash 形如 #/abc-sheet-generator?s=xxx&other=y
  const idx = hash.indexOf("?s=");
  if (idx < 0) return null;
  const rest = hash.slice(idx + 3);
  const end = rest.indexOf("&");
  const part = end >= 0 ? rest.slice(0, end) : rest;
  return decodeHashToAbc(part);
}

/** 把 ?s= 参数从 URL 移除（恢复后保持 URL 干净） */
export function clearShareParam() {
  const hash = window.location.hash;
  const cleaned = hash.replace(/\?s=[^&]*(&)?/, (_m, amp) => (amp ? "?" : ""));
  const url = window.location.pathname + (cleaned || "#");
  window.history.replaceState(null, "", url);
}
