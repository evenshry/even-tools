// drawSvg —— 复用 ScoreLayout 结果输出 SVG 字符串（无 Canvas 依赖）
// 实现策略：Canvas API 是 imperative，SVG 是 declarative；我们逐类图形写 <path>/<rect>/<text>。
// 所有几何坐标直接从 layout 结果取（staffTop、s、measureStarts 等），与 drawScore 共享同一基准。
import type { Tune } from "@/modules/abc-sheet-generator/types";
import type { DrawOptions } from "./layout";
import {
  CANVAS_PAD_BOTTOM,
  CANVAS_PAD_LEFT,
  CANVAS_PAD_RIGHT,
  CANVAS_PAD_TOP,
  THEME_DARK,
  THEME_LIGHT,
  layoutScore,
} from "./layout";
import {
  CLEF_BOTTOM_DIATONIC,
  KEY_SIGNATURE_DIATONIC,
} from "./layout";

function ink(theme: "light" | "dark") {
  return theme === "dark" ? THEME_DARK.ink : THEME_LIGHT.ink;
}
function paper(theme: "light" | "dark") {
  return theme === "dark" ? THEME_DARK.paper : THEME_LIGHT.paper;
}
function muted(theme: "light" | "dark") {
  return theme === "dark" ? THEME_DARK.muted : THEME_LIGHT.muted;
}

export function drawSvg(tune: Tune, options: DrawOptions): string {
  const layout = layoutScore(tune, options);
  const themeName = options.darkPaper ? "dark" : "light";
  const s = layout.s;
  const w = layout.width;
  const h = layout.height;
  const offsetX = layout.offsetX;
  const offsetY = layout.offsetY;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  );
  parts.push(`<rect width="100%" height="100%" fill="${paper(themeName)}"/>`);

  const gx = offsetX;
  const gy = offsetY;

  // —— 标题区（Canvas 里在 translate 坐标系下）——
  parts.push(`<g transform="translate(${gx},${gy})" font-family="'Times New Roman',serif">`);
  if (tune.title) {
    parts.push(
      `<text x="${w / 2 - offsetX}" y="${2.2 * s}" text-anchor="middle" font-size="${2.45 * s}" font-weight="600" fill="${ink(themeName)}">${escapeXml(tune.title)}</text>`,
    );
    if (tune.composer || tune.origin) {
      parts.push(
        `<text x="${w - offsetX - 48}" y="${6.9 * s}" text-anchor="end" font-style="italic" font-size="${1.35 * s}" fill="${ink(themeName)}">${escapeXml(tune.composer || tune.origin || "")}</text>`,
      );
    }
    tune.subtitles.forEach((sub, i) => {
      parts.push(
        `<text x="${w / 2 - offsetX}" y="${(11.1 + i * 2.5) * s}" text-anchor="middle" font-size="${1.4 * s}" fill="${muted(themeName)}">${escapeXml(sub)}</text>`,
      );
    });
  } else if (tune.composer || tune.origin) {
    parts.push(
      `<text x="${w - offsetX - 48}" y="${2.2 * s}" text-anchor="end" font-style="italic" font-size="${1.35 * s}" fill="${ink(themeName)}">${escapeXml(tune.composer || tune.origin || "")}</text>`,
    );
  }
  parts.push(`</g>`);

  // —— 每个 system 一个 group ——
  for (const sys of layout.systems) {
    parts.push(`<g transform="translate(${gx + sys.left},${gy + sys.staffTop})">`);
    // 五线
    for (let line = 0; line < 5; line++) {
      const y = line * s;
      const thickness = Math.max(0.9, 0.11 * s);
      parts.push(
        `<rect x="0" y="${y - thickness / 2}" width="${sys.right - sys.left}" height="${thickness}" fill="${ink(themeName)}"/>`,
      );
    }

    // 小节线
    for (const bl of sys.barlines) {
      const x = bl.x - sys.left;
      drawBarlineSvg(parts, bl.type, x, s, themeName);
    }

    // 调号
    const clef = sys.voiceClef;
    const key = sys.voiceKeyOverride ?? tune.key;
    if (key.accidentals !== 0) {
      const bottomDia = CLEF_BOTTOM_DIATONIC[clef];
      const positions = key.accidentals > 0
        ? KEY_SIGNATURE_DIATONIC[clef].sharps
        : KEY_SIGNATURE_DIATONIC[clef].flats;
      const baseX = 3.15 * s + 0.35 * s;
      for (let i = 0; i < Math.min(Math.abs(key.accidentals), positions.length); i++) {
        const dia = positions[i];
        const y = 4 * s - (dia - bottomDia) * (s / 2);
        drawAccidentalSvg(parts, key.accidentals > 0 ? 1 : -1, baseX + i * 0.85 * s, y, s, themeName);
      }
    }

    // 音符
    for (const ln of sys.notes) {
      if (ln.note.isRest) {
        drawRestSvg(parts, ln, s, themeName);
        continue;
      }
      const hollow = ln.note.duration >= 1.9;
      for (const absY of ln.absYs) {
        const relY = absY - sys.staffTop;
        drawNoteheadSvg(parts, ln.x - sys.left, relY, s, hollow, themeName);
      }
      // 附点
      for (let dot = 0; dot < ln.note.dots; dot++) {
        for (const absY of ln.absYs) {
          const relY = absY - sys.staffTop;
          const onLine = Math.abs(relY / s - Math.round(relY / s)) < 0.08;
          const dy = onLine ? relY - s / 2 : relY;
          const cx = ln.x - sys.left + 0.95 * s + dot * 0.42 * s;
          parts.push(
            `<circle cx="${cx}" cy="${dy}" r="${Math.max(1.4, 0.16 * s)}" fill="${ink(themeName)}"/>`,
          );
        }
      }
      // 升号/降号（showAccidental）
      for (let idx = 0; idx < ln.note.pitches.length; idx++) {
        const pitch = ln.note.pitches[idx];
        if (!pitch.showAccidental) continue;
        const absY = ln.absYs[idx];
        const relY = absY - sys.staffTop;
        const accCount = ln.note.pitches.filter((p) => p.showAccidental).length;
        const idxOfThis = ln.note.pitches.slice(0, idx + 1).filter((p) => p.showAccidental).length - 1;
        const x = ln.x - sys.left - 1.35 * s - (accCount - 1 - idxOfThis) * 0.82 * s;
        drawAccidentalSvg(parts, pitch.effectiveAccidental, x, relY, s, themeName);
      }
      // 和弦符号
      if (ln.note.chordSymbol) {
        parts.push(
          `<text x="${ln.x - sys.left}" y="${Math.min(...ln.relYs) - 1.4 * s}" text-anchor="middle" font-size="${1.2 * s}" font-style="italic" fill="${muted(themeName)}">${escapeXml(ln.note.chordSymbol)}</text>`,
        );
      }
      // 符干
      if (ln.note.duration < 3.9) {
        const startY = ln.stemUp ? Math.max(...ln.relYs) - 0.1 * s : Math.min(...ln.relYs) + 0.1 * s;
        parts.push(
          `<line x1="${ln.stemX - sys.left}" y1="${startY}" x2="${ln.stemX - sys.left}" y2="${ln.stemEndRel}" stroke="${ink(themeName)}" stroke-width="${Math.max(1, 0.115 * s)}"/>`,
        );
      }
    }

    // 音符连线（tie/slur 简化，SVG 里都用 path）
    parts.push(`</g>`);

    // 歌词（独立 group，基线取自 layout 的 lyric.y——每个 verse 一行）
    // 一字一音：有字画字；无字占位在音符正下画延音横线；ASCII 连字画右侧短线
    for (const lyric of sys.lyrics) {
      const hyphenY = -0.15 * s;
      parts.push(
        `<g transform="translate(${gx + sys.left},${gy + lyric.y})" font-family="'Times New Roman',serif">`,
      );
      for (let i = 0; i < lyric.syllables.length; i++) {
        const syl = lyric.syllables[i];
        const lineW = Math.max(1, 0.08 * s);
        if (syl.text) {
          parts.push(
            `<text x="${syl.x - sys.left}" y="0" text-anchor="middle" font-size="${1.2 * s}" fill="${ink(themeName)}">${escapeXml(syl.text)}</text>`,
          );
          if (syl.extension) {
            // 词内连字：画在该音节右侧（SVG 无文本测量，取近似位置）
            const x0 = syl.x - sys.left + 1.3 * s;
            parts.push(
              `<line x1="${x0}" y1="${hyphenY}" x2="${x0 + 0.35 * s}" y2="${hyphenY}" stroke="${ink(themeName)}" stroke-width="${lineW}"/>`,
            );
          }
        } else if (syl.extension) {
          // 无字占位：横线居中在该音符正下方
          const cx = syl.x - sys.left;
          parts.push(
            `<line x1="${cx - 0.35 * s}" y1="${hyphenY}" x2="${cx + 0.35 * s}" y2="${hyphenY}" stroke="${ink(themeName)}" stroke-width="${lineW}"/>`,
          );
        }
      }
      parts.push(`</g>`);
    }
  }

  parts.push(`</svg>`);
  return parts.join("\n");
}

function drawBarlineSvg(
  parts: string[],
  type: string,
  x: number,
  s: number,
  theme: string,
) {
  const top = -0.15 * s;
  const height = 4.3 * s;
  const thin = Math.max(0.9, 0.12 * s);
  const thick = Math.max(2.2, 0.42 * s);
  const color = ink(theme as "light" | "dark");
  if (type === "single") {
    parts.push(`<rect x="${x}" y="${top}" width="${thin}" height="${height}" fill="${color}"/>`);
  } else if (type === "double") {
    parts.push(`<rect x="${x - 0.62 * s}" y="${top}" width="${thin}" height="${height}" fill="${color}"/>`);
    parts.push(`<rect x="${x}" y="${top}" width="${thin}" height="${height}" fill="${color}"/>`);
  } else if (type === "final") {
    parts.push(`<rect x="${x - 0.7 * s}" y="${top}" width="${thin}" height="${height}" fill="${color}"/>`);
    parts.push(`<rect x="${x - 0.12 * s}" y="${top}" width="${thick}" height="${height}" fill="${color}"/>`);
  }
}

function drawNoteheadSvg(
  parts: string[],
  x: number,
  y: number,
  s: number,
  hollow: boolean,
  theme: string,
) {
  const color = ink(theme as "light" | "dark");
  parts.push(
    `<ellipse cx="${x}" cy="${y}" rx="${0.63 * s}" ry="${0.44 * s}" fill="${hollow ? "none" : color}" stroke="${hollow ? color : "none"}" stroke-width="${hollow ? Math.max(1.1, 0.17 * s) : 0}" transform="rotate(-18 ${x} ${y})"/>`,
  );
}

function drawRestSvg(
  parts: string[],
  ln: { x: number; note: { duration: number; wholeMeasureRest?: boolean } },
  s: number,
  theme: string,
) {
  const color = ink(theme as "light" | "dark");
  const x = ln.x;
  if (ln.note.wholeMeasureRest || ln.note.duration >= 3.5) {
    parts.push(
      `<rect x="${x - 0.62 * s}" y="${s}" width="${1.24 * s}" height="${0.44 * s}" fill="${color}"/>`,
    );
  } else if (ln.note.duration >= 1.75) {
    parts.push(
      `<rect x="${x - 0.62 * s}" y="${2 * s - 0.44 * s}" width="${1.24 * s}" height="${0.44 * s}" fill="${color}"/>`,
    );
  } else {
    // 四分休止符（简化折线）
    parts.push(
      `<path d="M${x + 0.28 * s} ${0.95 * s} L${x - 0.32 * s} ${1.75 * s} L${x + 0.24 * s} ${2.0 * s} L${x - 0.36 * s} ${2.8 * s}" stroke="${color}" stroke-width="${Math.max(1.3, 0.2 * s)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }
}

function drawAccidentalSvg(
  parts: string[],
  value: number,
  x: number,
  y: number,
  s: number,
  theme: string,
) {
  const color = ink(theme as "light" | "dark");
  const lw = Math.max(0.9, 0.14 * s);
  if (value > 0) {
    parts.push(
      `<path d="M${x - 0.17 * s} ${y - 0.82 * s} V${y + 0.72 * s} M${x + 0.17 * s} ${y - 0.72 * s} V${y + 0.82 * s} M${x - 0.46 * s} ${y + 0.32 * s} L${x + 0.46 * s} ${y + 0.02 * s} M${x - 0.46 * s} ${y - 0.14 * s} L${x + 0.46 * s} ${y - 0.44 * s}" stroke="${color}" stroke-width="${lw}" stroke-linecap="butt"/>`,
    );
  } else if (value < 0) {
    parts.push(
      `<path d="M${x - 0.26 * s} ${y - 1.05 * s} V${y + 0.34 * s} M${x - 0.26 * s} ${y - 0.34 * s} C${x + 0.32 * s} ${y - 0.3 * s} ${x + 0.44 * s} ${y + 0.12 * s} ${x + 0.08 * s} ${y + 0.52 * s} L${x - 0.26 * s} ${y + 0.32 * s} Z" fill="${color}" stroke="${color}" stroke-width="${lw}"/>`,
    );
  } else {
    parts.push(
      `<path d="M${x - 0.2 * s} ${y - 0.9 * s} V${y + 0.34 * s} M${x + 0.2 * s} ${y - 0.34 * s} V${y + 0.9 * s} M${x - 0.38 * s} ${y - 0.28 * s} L${x + 0.3 * s} ${y - 0.02 * s} M${x - 0.3 * s} ${y + 0.28 * s} L${x + 0.38 * s} ${y + 0.02 * s}" stroke="${color}" stroke-width="${lw}" stroke-linecap="butt"/>`,
    );
  }
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c] || c));
}

// 导出常量（供外部工具函数使用，保持 barrel 结构）
export { CANVAS_PAD_LEFT, CANVAS_PAD_RIGHT, CANVAS_PAD_TOP, CANVAS_PAD_BOTTOM };
