// drawSvg —— 复用 ScoreLayout 结果输出 SVG 字符串（无 Canvas 依赖）
// 实现策略：Canvas API 是 imperative，SVG 是 declarative；我们逐类图形写 <path>/<rect>/<text>。
// 所有几何坐标直接从 layout 结果取（staffTop、s、measureStarts 等），与 drawScore 共享同一基准。
// 谱面元素与 drawScore 对齐：谱号/拍号/速度标/加线/符干/符尾/符杠/tie/slur/连音括号/和弦/音名/小节号。
import type { Tune } from "@/modules/abc-sheet-generator/types";
import { CJK_RE, splitTrailingPunct } from "@/modules/abc-sheet-generator/utils/voiceParser";
import { pitchName } from "@/modules/abc-sheet-generator/utils/keySignature";
import type { DrawOptions } from "./layout";
import {
  CANVAS_PAD_BOTTOM,
  CANVAS_PAD_LEFT,
  CANVAS_PAD_RIGHT,
  CANVAS_PAD_TOP,
  CHORD_FONT,
  CLEF_GLYPH,
  MUSIC_FONT,
  SERIF_FONT,
  THEME_DARK,
  THEME_LIGHT,
  layoutScore,
} from "./layout";
import {
  CLEF_BOTTOM_DIATONIC,
  KEY_SIGNATURE_DIATONIC,
} from "./layout";
import { buildBeamShapes } from "./drawNotes";
import { fitGlyph } from "./glyphMetrics";
import { CHORD_FONT_FACE_CSS } from "./chordFontEmbed";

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
  // 内嵌和弦字体的 @font-face（base64），导出的独立 SVG 不依赖外部字体
  parts.push(`<defs><style>${CHORD_FONT_FACE_CSS}</style></defs>`);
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
  layout.systems.forEach((sys, systemIndex) => {
    const isFirstOfVoice =
      systemIndex === 0 || sys.voiceIndex !== layout.systems[systemIndex - 1].voiceIndex;
    const clef = sys.voiceClef;
    const key = sys.voiceKeyOverride ?? tune.key;

    parts.push(
      `<g transform="translate(${gx + sys.left},${gy + sys.staffTop})" font-family="'Times New Roman',serif">`,
    );
    // 五线
    for (let line = 0; line < 5; line++) {
      const y = line * s;
      const thickness = Math.max(0.9, 0.11 * s);
      parts.push(
        `<rect x="0" y="${y - thickness / 2}" width="${sys.right - sys.left}" height="${thickness}" fill="${ink(themeName)}"/>`,
      );
    }

    // 谱号（与 drawScore.drawClefGlyph 同参同机制：实测包围盒缩放定位）
    const glyph = CLEF_GLYPH[clef];
    const fittedClef = fitGlyph(glyph.glyph, MUSIC_FONT, glyph.targetHeight * s);
    if (fittedClef) {
      const clefY = glyph.centerY * s + fittedClef.baselineOffsetFromCenter;
      parts.push(
        `<text x="${0.25 * s}" y="${clefY}" font-family='${MUSIC_FONT}' font-size="${fittedClef.fontSize}" fill="${ink(themeName)}">${glyph.glyph}</text>`,
      );
    } else {
      parts.push(
        `<text x="${0.25 * s}" y="${glyph.fallbackBaseline * s}" font-family='${MUSIC_FONT}' font-size="${glyph.fallbackSize * s}" fill="${ink(themeName)}">${glyph.glyph}</text>`,
      );
    }

    // 调号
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

    // 拍号（每个声部第一行）——文字字体 Times 600（与 "= 120"/标题同字形）、实测定位（与 drawScore.drawTimeSignature 一致）
    if (isFirstOfVoice) {
      const timeX = 3.15 * s + 0.35 * s + Math.abs(key.accidentals) * 0.85 * s + 1.05 * s;
      const meterText = (text: string, centerY: number, targetHeight: number) => {
        const fitted = fitGlyph(text, SERIF_FONT, targetHeight * s, "600");
        if (fitted) {
          return { fontSize: fitted.fontSize, y: centerY * s + fitted.baselineOffsetFromCenter };
        }
        return { fontSize: 2.6 * s, y: (centerY + 0.62) * s };
      };
      if (tune.meterLabel === "C" || tune.meterLabel === "C|") {
        const p = meterText("C", 2, 2.4);
        parts.push(
          `<text x="${timeX}" y="${p.y}" text-anchor="middle" font-family='${SERIF_FONT}' font-weight="600" font-size="${p.fontSize}" fill="${ink(themeName)}">C</text>`,
        );
        if (tune.meterLabel === "C|") {
          parts.push(
            `<rect x="${timeX - 0.12 * s}" y="${0.85 * s}" width="${0.24 * s}" height="${2.3 * s}" fill="${ink(themeName)}"/>`,
          );
        }
      } else {
        const pNum = meterText(String(tune.meterNumerator), 1, 1.9);
        const pDen = meterText(String(tune.meterDenominator), 3, 1.9);
        parts.push(
          `<text x="${timeX}" y="${pNum.y}" text-anchor="middle" font-family='${SERIF_FONT}' font-weight="600" font-size="${pNum.fontSize}" fill="${ink(themeName)}">${tune.meterNumerator}</text>`,
          `<text x="${timeX}" y="${pDen.y}" text-anchor="middle" font-family='${SERIF_FONT}' font-weight="600" font-size="${pDen.fontSize}" fill="${ink(themeName)}">${tune.meterDenominator}</text>`,
        );
      }
    }

    // 速度标记（仅全曲第一行）——与 drawScore 一致：基线谱顶上方 5s、♩ 音乐字体实测缩放、同基线、墨色
    if (systemIndex === 0) {
      const baselineY = -5 * s;
      const fittedNote = fitGlyph("♩", MUSIC_FONT, 1.7 * s);
      let textX = 1.5 * s;
      if (fittedNote) {
        textX = 0.1 * s + fittedNote.bbox.width * fittedNote.scale + 0.35 * s;
        parts.push(
          `<text x="${0.1 * s}" y="${baselineY}" font-family='${MUSIC_FONT}' font-size="${fittedNote.fontSize}" fill="${ink(themeName)}">♩</text>`,
        );
      } else {
        parts.push(
          `<text x="${0.1 * s}" y="${baselineY}" font-family='${MUSIC_FONT}' font-size="${2.4 * s}" fill="${ink(themeName)}">♩</text>`,
        );
      }
      parts.push(
        `<text x="${textX}" y="${baselineY}" font-size="${1.45 * s}" font-weight="600" fill="${ink(themeName)}">= ${tune.tempo}</text>`,
      );
    }

    // 小节线
    for (const bl of sys.barlines) {
      const x = bl.x - sys.left;
      drawBarlineSvg(parts, bl.type, x, s, themeName);
    }

    // —— 音符 ——
    for (const ln of sys.notes) {
      if (ln.note.isRest) {
        drawRestSvg(parts, ln, s, themeName);
        continue;
      }
      // 加线
      drawLedgerLinesSvg(parts, ln, s, themeName);
      const hollow = ln.note.duration >= 1.9;
      for (const absY of ln.absYs) {
        const relY = absY - sys.staffTop;
        drawNoteheadSvg(parts, ln.x - sys.left, relY, s, hollow, themeName);
      }
      // 附点
      for (let dot = 0; dot < ln.note.dots; dot++) {
        for (let idx = 0; idx < ln.absYs.length; idx++) {
          const relY = ln.absYs[idx] - sys.staffTop;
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
      // 和弦符号 —— 墨色正体，锚定在谱顶上方（高音符头时再上移避让）
      if (ln.note.chordSymbol) {
        const chordY = Math.min(-1.6 * s, Math.min(...ln.relYs) - 1.6 * s);
        parts.push(
          `<text x="${ln.x - sys.left}" y="${chordY}" text-anchor="middle" font-size="${1.35 * s}" font-weight="600" font-family='${CHORD_FONT}' fill="${ink(themeName)}">${escapeXml(ln.note.chordSymbol)}</text>`,
        );
      }
      // 符干
      if (ln.note.duration < 3.9) {
        const startY = ln.stemUp ? Math.max(...ln.relYs) - 0.1 * s : Math.min(...ln.relYs) + 0.1 * s;
        parts.push(
          `<line x1="${ln.stemX - sys.left}" y1="${startY}" x2="${ln.stemX - sys.left}" y2="${ln.stemEndRel}" stroke="${ink(themeName)}" stroke-width="${Math.max(1, 0.115 * s)}"/>`,
        );
        // 符尾（未成组的带符音符，与 drawStemAndFlag 同形）
        if (ln.beamGroup < 0 && ln.flags > 0) {
          const dir = ln.stemUp ? 1 : -1;
          for (let flag = 0; flag < ln.flags; flag++) {
            const baseY = ln.stemEndRel + flag * 0.75 * s * dir;
            const x0 = ln.stemX - sys.left;
            parts.push(
              `<path d="M${x0} ${baseY} C${x0 + 0.95 * s} ${baseY + 0.35 * s * dir} ${x0 + 1.15 * s} ${baseY + 1.1 * s * dir} ${x0 + 0.62 * s} ${baseY + 1.7 * s * dir} C${x0 + 0.85 * s} ${baseY + 1.0 * s * dir} ${x0 + 0.7 * s} ${baseY + 0.45 * s * dir} ${x0} ${baseY + 0.2 * s * dir} Z" fill="${ink(themeName)}"/>`,
            );
          }
        }
      }
    }

    // 符杠（斜四边形 + 次级梁 + 孤立小横杠，与 drawScore 共用 buildBeamShapes）
    // buildBeamShapes 返回绝对坐标：x 减 sys.left、y 减 sys.staffTop 归位到本 system 坐标系
    for (const shape of buildBeamShapes(sys, s)) {
      const pts = shape.pts
        .map(([x, y]) => `${(x - sys.left).toFixed(2)},${(y - sys.staffTop).toFixed(2)}`)
        .join(" ");
      parts.push(`<polygon points="${pts}" fill="${ink(themeName)}"/>`);
    }

    // tie / slur（与 drawScore.drawTie/drawSlur 同参）
    const slurStack: typeof sys.notes[number][] = [];
    for (let index = 0; index < sys.notes.length; index++) {
      const item = sys.notes[index];
      if (item.note.tieToNext) {
        const next = sys.notes[index + 1];
        if (next && !next.note.isRest && next.note.pitches.length > 0) {
          const x1 = item.x - sys.left + 0.55 * s;
          const x2 = next.x - sys.left - 0.55 * s;
          if (x2 > x1) {
            const y1 = item.absYs[0];
            const y2 = next.absYs[0];
            const dir = item.stemUp ? 1 : -1;
            const midX = (x1 + x2) / 2;
            const controlY = (y1 + y2) / 2 + dir * 0.95 * s;
            parts.push(
              `<path d="M${x1} ${y1 + dir * 0.35 * s} Q${midX} ${controlY} ${x2} ${y2 + dir * 0.35 * s}" stroke="${ink(themeName)}" stroke-width="${Math.max(1.1, 0.14 * s)}" fill="none"/>`,
            );
          }
        }
      }
      if (item.note.slurStart) slurStack.push(item);
      if (item.note.slurEnd && slurStack.length > 0) {
        const start = slurStack.pop() as typeof sys.notes[number];
        if (start !== item) {
          const x1 = start.x - sys.left + 0.45 * s;
          const x2 = item.x - sys.left - 0.45 * s;
          if (x2 > x1) {
            const topY = Math.min(...start.absYs, ...item.absYs);
            const bottomY = Math.max(...start.absYs, ...item.absYs);
            const above = topY < 1.6 * s;
            const y1 = above ? topY - 0.9 * s : bottomY + 0.9 * s;
            const bend = above ? -1.25 * s : 1.25 * s;
            parts.push(
              `<path d="M${x1} ${y1} Q${(x1 + x2) / 2} ${y1 + bend} ${x2} ${y1}" stroke="${ink(themeName)}" stroke-width="${Math.max(1, 0.13 * s)}" fill="none"/>`,
            );
          }
        }
      }
    }

    // 连音括号（tuplet，与 drawScore.drawTuplets 同参）
    {
      const map = new Map<number, typeof sys.notes[number][]>();
      for (const item of sys.notes) {
        const id = item.note.tupletId;
        if (id === null) continue;
        const list = map.get(id) ?? [];
        list.push(item);
        map.set(id, list);
      }
      for (const [id, members] of map) {
        if (members.length < 2) continue;
        const definition = tune.tuplets.find((item) => item.id === id);
        const topY = Math.min(...members.flatMap((item) => item.absYs), ...members.map((item) => item.stemEndY)) - 1.1 * s - sys.staffTop;
        const x1 = members[0].x - sys.left - 0.5 * s;
        const x2 = members[members.length - 1].x - sys.left + 0.5 * s;
        parts.push(
          `<path d="M${x1} ${topY + 0.4 * s} L${x1} ${topY} L${x2} ${topY} L${x2} ${topY + 0.4 * s}" stroke="${muted(themeName)}" stroke-width="${Math.max(1, 0.1 * s)}" fill="none"/>`,
          `<text x="${(x1 + x2) / 2}" y="${topY - 0.3 * s}" text-anchor="middle" font-size="${1.15 * s}" font-weight="600" fill="${muted(themeName)}">${definition?.label ?? "3"}</text>`,
        );
      }
    }

    // 小节号
    if (options.showMeasureNumbers) {
      sys.measureStarts.forEach((start, index) => {
        if (index === 0) return;
        parts.push(
          `<text x="${start.x - sys.left + 0.25 * s}" y="${-0.7 * s}" font-size="${0.95 * s}" fill="${muted(themeName)}">${start.index + 1}</text>`,
        );
      });
    }

    // 音名标注
    if (options.showNoteNames) {
      for (const item of sys.notes) {
        if (item.note.isRest) continue;
        const names = item.note.pitches
          .map((pitch) =>
            pitchName(pitch.step, pitch.octave, pitch.effectiveAccidental),
          )
          .join(" ");
        parts.push(
          `<text x="${item.x - sys.left}" y="${4 * s + 1.75 * s}" text-anchor="middle" font-size="${0.92 * s}" fill="${muted(themeName)}">${escapeXml(names)}</text>`,
        );
      }
    }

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
          // 标点紧跟句末字：字本体居中对齐音符，尾部标点挂在字右侧（SVG 无文本测量，按字数近似字宽）
          const { base, punct } = splitTrailingPunct(syl.text);
          parts.push(
            `<text x="${syl.x - sys.left}" y="0" text-anchor="middle" font-size="${1.2 * s}" fill="${ink(themeName)}">${escapeXml(base)}</text>`,
          );
          if (punct) {
            const charW = (ch: string) =>
              CJK_RE.test(ch) || /[\u3000-\u303F\uFF00-\uFFEF]/.test(ch) ? 1.2 * s : 0.5 * s;
            const baseW = [...base].reduce((sum, ch) => sum + charW(ch), 0);
            parts.push(
              `<text x="${syl.x - sys.left + baseW / 2 + 0.05 * s}" y="0" text-anchor="start" font-size="${1.2 * s}" fill="${ink(themeName)}">${escapeXml(punct)}</text>`,
            );
          }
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
  });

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

// 加线（与 drawPrimitives.drawLedgerLines 同参同形）
function drawLedgerLinesSvg(
  parts: string[],
  note: { x: number; relYs: number[] },
  s: number,
  theme: string,
) {
  const topLineRel = 0;
  const bottomLineRel = 4 * s;
  const width = 1.9 * s;
  const color = ink(theme as "light" | "dark");
  for (const relY of note.relYs) {
    if (relY < topLineRel - 0.01) {
      for (let y = topLineRel - s; y >= relY - 0.01; y -= s) {
        parts.push(
          `<rect x="${note.x - width / 2}" y="${y - 0.065 * s}" width="${width}" height="${Math.max(1, 0.13 * s)}" fill="${color}"/>`,
        );
      }
    } else if (relY > bottomLineRel + 0.01) {
      for (let y = bottomLineRel + s; y <= relY + 0.01; y += s) {
        parts.push(
          `<rect x="${note.x - width / 2}" y="${y - 0.065 * s}" width="${width}" height="${Math.max(1, 0.13 * s)}" fill="${color}"/>`,
        );
      }
    }
  }
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c] || c));
}

// 导出常量（供外部工具函数使用，保持 barrel 结构）
export { CANVAS_PAD_LEFT, CANVAS_PAD_RIGHT, CANVAS_PAD_TOP, CANVAS_PAD_BOTTOM };
