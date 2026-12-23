// 路由级 SEO 元数据同步
// index.html 提供爬虫首屏可读的基础信息；路由切换时由此模块更新 title / description / keywords / canonical / OG。
import { tools } from "@/config/tools";

const SITE_NAME = "etools";
const SITE_TAGLINE = "免费在线实用工具集";
const DEFAULT_IMAGE = "./hero-visual.jpg";

export const SITE_DESCRIPTION =
  "etools 是免费、打开即用的纯前端在线工具集，收录 12 款实用工具：正则表达式测试、JSON 格式化与转换、二维码与条形码生成、蓝牙热敏打印、颜色搭配与对比度计算、单位换算、ABC 曲谱生成等，数据留在本机，无需注册。";

export const SITE_KEYWORDS =
  "在线工具,实用工具集,etools,正则表达式,JSON格式化,二维码生成,条形码生成,蓝牙打印机,颜色计算器,单位换算,曲谱生成器,网络抓包,局域网互传";

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

// 仅 http(s) 站点生成绝对 URL；Electron 的 file:// 下跳过 canonical / OG URL。
function toAbsoluteUrl(path: string): string | null {
  if (typeof window === "undefined" || !/^https?:$/.test(window.location.protocol)) {
    return null;
  }
  return new URL(path, window.location.origin).href;
}

export function applySeo({
  title,
  description,
  keywords,
  path,
}: {
  title: string;
  description: string;
  keywords: string;
  path: string;
}) {
  document.title = title;
  upsertMeta("name", "description", description);
  upsertMeta("name", "keywords", keywords);
  upsertMeta("property", "og:title", title);
  upsertMeta("property", "og:description", description);
  upsertMeta("name", "twitter:title", title);
  upsertMeta("name", "twitter:description", description);

  // 网站端使用 BrowserRouter，每个工具页有独立 URL，canonical / og:url 按 path 生成绝对地址；
  // Electron 桌面端是 file://，toAbsoluteUrl 返回 null，跳过绝对 URL 注入。
  const pageUrl = toAbsoluteUrl(path);
  if (pageUrl) {
    upsertLink("canonical", pageUrl);
    upsertMeta("property", "og:url", pageUrl);
    const imageUrl = toAbsoluteUrl(DEFAULT_IMAGE);
    if (imageUrl) {
      upsertMeta("property", "og:image", imageUrl);
      upsertMeta("name", "twitter:image", imageUrl);
    }
  }
}

export function applyRouteSeo(pathname: string) {
  const tool = tools.find((t) => t.path === pathname || t.desktopPath === pathname);
  if (tool) {
    applySeo({
      title: `${tool.name} - ${SITE_NAME}｜${SITE_TAGLINE}`,
      description: tool.description,
      keywords: [tool.keywords, tool.name, "在线工具", SITE_NAME]
        .filter(Boolean)
        .join(", "),
      path: tool.path,
    });
    return;
  }
  applySeo({
    title: `${SITE_NAME} - ${SITE_TAGLINE}｜开发、设计、生活工具`,
    description: SITE_DESCRIPTION,
    keywords: SITE_KEYWORDS,
    path: "/",
  });
}
