// 字形实测度量：Unicode 音乐字形（𝄞 𝄢 ♩ 等）在不同字体/平台下包围盒差异巨大，
// 写死的 font-size 与 baseline 必然偏位（谱号超线、拍号错位都是这个根因）。
// 浏览器环境用离屏 canvas 实测字形包围盒，按「目标高度 + 中心线」反推字号与基线；
// 无 DOM 环境（node 探针/SSR）返回 null，调用方退回内置近似值。

const PROBE_FONT_SIZE = 100;
let offCtx: CanvasRenderingContext2D | null | undefined;

function getOffscreenCtx(): CanvasRenderingContext2D | null {
  if (offCtx !== undefined) return offCtx;
  try {
    if (typeof document === "undefined") {
      offCtx = null;
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    offCtx = canvas.getContext("2d");
  } catch {
    offCtx = null;
  }
  return offCtx;
}

export interface GlyphBBox {
  ascent: number; // 基线到字形顶部（PROBE_FONT_SIZE 下）
  descent: number; // 基线到字形底部
  width: number; // 字形宽度
}

const bboxCache = new Map<string, GlyphBBox | null>();

export function measureGlyphBBox(glyph: string, family: string, weight = "normal"): GlyphBBox | null {
  const ctx = getOffscreenCtx();
  if (!ctx) return null;
  const key = `${weight}|${family}|${glyph}`;
  if (bboxCache.has(key)) return bboxCache.get(key)!;
  ctx.font = `${weight} ${PROBE_FONT_SIZE}px ${family}`;
  const m = ctx.measureText(glyph);
  const ascent = m.actualBoundingBoxAscent ?? 0;
  const descent = m.actualBoundingBoxDescent ?? 0;
  const result: GlyphBBox | null = ascent + descent > 0 ? { ascent, descent, width: m.width } : null;
  bboxCache.set(key, result);
  return result;
}

export interface FittedGlyph {
  fontSize: number;
  /** baseline 相对「包围盒中心」的偏移：baseline = centerY + baselineOffsetFromCenter */
  baselineOffsetFromCenter: number;
  bbox: GlyphBBox;
  scale: number; // PROBE_FONT_SIZE → fontSize 的缩放
}

/** 让字形包围盒高度 = targetHeight、包围盒中心落在指定中心线上。量不到时返回 null。 */
export function fitGlyph(
  glyph: string,
  family: string,
  targetHeight: number,
  weight = "normal",
): FittedGlyph | null {
  const bbox = measureGlyphBBox(glyph, family, weight);
  if (!bbox) return null;
  const glyphH = bbox.ascent + bbox.descent;
  const scale = targetHeight / glyphH;
  return {
    fontSize: PROBE_FONT_SIZE * scale,
    baselineOffsetFromCenter: ((bbox.ascent - bbox.descent) / 2) * scale,
    bbox,
    scale,
  };
}
