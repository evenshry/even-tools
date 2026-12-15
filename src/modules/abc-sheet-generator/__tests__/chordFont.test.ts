// 和弦字体（itim-music + Itim）接线探针：
// ① 导出 SVG 内嵌 base64 @font-face（独立打开也能显示 ♭ ♯ Δ ° º 与 Itim 字母）
// ② 和弦 <text> 引用 CHORD_FONT 栈
// ③ SERIF_FONT 不含 itim（子集无字母，不能提到全文字栈最前）
import { describe, expect, it } from "vitest";
import { parseAbc } from "../utils/abcParser";
import { drawSvg } from "../utils/renderer/drawSvg";
import { CHORD_FONT, SERIF_FONT } from "../utils/renderer/layout";

const SRC = [
  "X:1",
  "T:和弦字体探针",
  "L:1/4",
  "M:4/4",
  "K:C",
  '"B" B2 "Bb" B2 "F#m7" A2 "C#dim" G2 |]',
].join("\n");

describe("和弦字体接线", () => {
  it("CHORD_FONT 以 itim-music / Itim 打头（子集出记号、Itim 出字母）", () => {
    expect(CHORD_FONT.startsWith('"itim-music","Itim"')).toBe(true);
  });

  it("SERIF_FONT（标题/速度/音名等全文字栈）不含 itim——子集里没有字母", () => {
    expect(SERIF_FONT.includes("itim")).toBe(false);
  });

  it("导出 SVG 内嵌 base64 @font-face 且和弦 text 引用 CHORD_FONT", () => {
    const svg = drawSvg(parseAbc(SRC), {
      width: 880,
      staffSpace: 14,
      darkPaper: false,
      showNoteNames: false,
      showMeasureNumbers: false,
    });
    expect(svg).toContain("<defs><style>@font-face{");
    expect(svg).toContain('font-family:"itim-music"');
    expect(svg).toContain("data:font/ttf");
    expect(svg).toContain("data:font/woff2");
    // 和弦 text 带字体栈（F#m7 / C#dim / Bb 都在其中）
    expect(svg).toContain(`font-family='${CHORD_FONT}'`);
  });
});
