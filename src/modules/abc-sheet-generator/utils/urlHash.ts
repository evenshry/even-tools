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
  // 保留页面原本的 query（若有），不把它吞掉
  return `${base}${window.location.search}#/abc-sheet-generator?s=${encoded}`;
}

/** 把 hash 拆成路径与 query，形如 #/abc-sheet-generator?s=xxx&foo=y */
function splitHash(): { path: string; search: string } {
  const raw = window.location.hash.replace(/^#/, "");
  const q = raw.indexOf("?");
  return q < 0 ? { path: raw, search: "" } : { path: raw.slice(0, q), search: raw.slice(q + 1) };
}

/** 从当前 URL 读取 s 参数（hash 路由的 query 部分），不要求 s 排在首位 */
export function readShareUrl(): string | null {
  const { search } = splitHash();
  if (!search) return null;
  const s = new URLSearchParams(search).get("s");
  if (!s) return null;
  return decodeHashToAbc(s);
}

/** 把 s 参数从 URL 移除（恢复后保持 URL 干净），保留其他 query 参数 */
export function clearShareParam() {
  const { path, search } = splitHash();
  const params = new URLSearchParams(search);
  if (!params.has("s")) return;
  params.delete("s");
  const rest = params.toString();
  const newHash = `${path}${rest ? `?${rest}` : ""}`;
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}#${newHash}`,
  );
}
