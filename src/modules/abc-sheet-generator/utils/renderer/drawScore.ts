// drawScore：顶层 orchestrate —— 标题 + 循环绘制每个 system + 和弦/歌词/标签
import type { Tune } from "@/modules/abc-sheet-generator/types";
import { splitTrailingPunct } from "@/modules/abc-sheet-generator/utils/voiceParser";
import { pitchName } from "@/modules/abc-sheet-generator/utils/keySignature";
import type { DrawOptions, DrawResult, ScoreLayout } from "./layout";
import {
  CANVAS_PAD_RIGHT,
  CHORD_FONT,
  MUSIC_FONT,
  SERIF_FONT,
  THEME_DARK,
  THEME_LIGHT,
  layoutScore,
} from "./layout";
import { fitGlyph } from "./glyphMetrics";
import {
  drawBarline,
  drawClefGlyph,
  drawKeySignature,
  drawLedgerLines,
  drawStaffLines,
  drawTimeSignature,
  setFont,
} from "./drawPrimitives";
import {
  drawAccidentals,
  drawBeams,
  drawDots,
  drawNotehead,
  drawRest,
  drawSlur,
  drawStemAndFlag,
  drawTie,
  drawTuplets,
} from "./drawNotes";

// 在 canvas 上绘制整首曲谱
export function drawScore(
  canvas: HTMLCanvasElement,
  tune: Tune,
  options: DrawOptions,
  pixelRatio = 1,
): DrawResult {
  const layout = layoutScore(tune, options);
  const theme = options.darkPaper ? THEME_DARK : THEME_LIGHT;
  const ratio = Math.max(1, pixelRatio);
  canvas.width = Math.round(layout.width * ratio);
  canvas.height = Math.round(layout.height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return { width: layout.width, height: layout.height, hits: [], layout };
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, layout.width, layout.height);

  const s = layout.s;

  ctx.save();
  ctx.translate(layout.offsetX, layout.offsetY);

  // —— 标题区（在已 translate 的坐标系内，用内容区中心） ——
  const contentWidth = layout.width - layout.offsetX - CANVAS_PAD_RIGHT;
  ctx.fillStyle = theme.ink;
  if (tune.title) {
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    setFont(ctx, 2.45 * s, SERIF_FONT, "600");
    ctx.fillText(tune.title, contentWidth / 2, 2.2 * s);
    // composer/作者：主标题下 4.7s 处
    if (tune.composer || tune.origin) {
      ctx.textAlign = "right";
      setFont(ctx, 1.35 * s, SERIF_FONT, "italic");
      ctx.fillStyle = theme.ink;
      ctx.fillText(tune.composer || tune.origin, contentWidth - Math.max(2.4 * s, 24), 6.9 * s);
    }
    // subtitle：主标题下 8.9s 处（与 composer 间隔 4.2s）
    tune.subtitles.forEach((subtitle, index) => {
      ctx.textAlign = "center";
      setFont(ctx, 1.4 * s, SERIF_FONT, "normal");
      ctx.fillStyle = theme.muted;
      ctx.fillText(subtitle, contentWidth / 2, (11.1 + index * 2.5) * s);
    });
  } else if (tune.composer || tune.origin) {
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = theme.ink;
    setFont(ctx, 1.35 * s, SERIF_FONT, "italic");
    ctx.fillText(tune.composer || tune.origin, contentWidth - Math.max(2.4 * s, 24), 2.2 * s);
  }

  const voiceSystems = layout.systems;
  const totalVoices = tune.voices.length;

  voiceSystems.forEach((system, systemIndex) => {
    const isFirstOfVoice =
      systemIndex === 0 || system.voiceIndex !== voiceSystems[systemIndex - 1].voiceIndex;
    const staffTop = system.staffTop;
    const clef = system.voiceClef;

    drawStaffLines(ctx, system, s, theme);

    // 声部名左侧标注（多声部时）
    if (totalVoices > 1 && isFirstOfVoice && system.voiceName) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      setFont(ctx, 1.15 * s, SERIF_FONT, "italic");
      ctx.fillText(system.voiceName, system.left - 0.4 * s, staffTop + 2 * s);
    }

    // 谱号、调号、拍号
    drawClefGlyph(ctx, clef, system.left + 0.25 * s, staffTop, s, theme);
    const keyX = system.left + 3.15 * s + 0.35 * s;
    const resolvedKey = system.voiceKeyOverride ?? tune.key;
    drawKeySignature(ctx, tune, clef, keyX, staffTop, s, theme, system.voiceKeyOverride);
    if (isFirstOfVoice) {
      const timeX = keyX + Math.abs(resolvedKey.accidentals) * 0.85 * s + 1.05 * s;
      drawTimeSignature(ctx, tune, timeX, staffTop, s, theme);
    }

    // 速度标记（仅首行）——基线在谱顶上方 5s（与和弦线拉开身位）；♩ 音乐字体实测缩放、与文本同基线、墨色
    if (systemIndex === 0) {
      ctx.fillStyle = theme.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      const baselineY = staffTop - 5.0 * s;
      const fitted = fitGlyph("♩", MUSIC_FONT, 1.7 * s);
      let textX = system.left + 1.5 * s;
      if (fitted) {
        setFont(ctx, fitted.fontSize, MUSIC_FONT);
        ctx.fillText("♩", system.left + 0.1 * s, baselineY);
        textX = system.left + 0.1 * s + fitted.bbox.width * fitted.scale + 0.35 * s;
      } else {
        setFont(ctx, 2.4 * s, MUSIC_FONT);
        ctx.fillText("♩", system.left + 0.1 * s, baselineY);
      }
      setFont(ctx, 1.45 * s, SERIF_FONT, "600");
      ctx.fillText(`= ${tune.tempo}`, textX, baselineY);
    }

    // 小节线
    for (const barline of system.barlines) {
      drawBarline(ctx, barline.type, barline.x, staffTop, s, theme);
    }

    // 选中高亮：蓝色方框，区别于播放高亮的红色圆形
    if (options.selectedNoteId != null) {
      for (const item of system.notes) {
        if (item.note.id !== options.selectedNoteId) continue;
        const h = item.hit;
        ctx.fillStyle = "rgba(59,130,246,0.14)";
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = Math.max(1.4, 0.18 * s);
        ctx.beginPath();
        roundRect(ctx, h.x, h.y, h.w, h.h, 0.28 * s);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 播放高亮
    if (options.activeNoteId != null) {
      for (const item of system.notes) {
        if (item.note.id !== options.activeNoteId) continue;
        const centerY = item.absYs.length
          ? item.absYs.reduce((sum, value) => sum + value, 0) / item.absYs.length
          : staffTop + 2 * s;
        ctx.fillStyle = theme.accentSoft;
        ctx.beginPath();
        ctx.arc(item.x, centerY, 1.9 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = Math.max(1.2, 0.16 * s);
        ctx.stroke();
      }
    }

    // 加线
    for (const item of system.notes) {
      if (!item.note.isRest) drawLedgerLines(ctx, item, staffTop, s, theme);
    }

    // 符干与符梁
    for (const item of system.notes) {
      if (item.note.isRest) continue;
      if (item.note.duration >= 3.9) continue;
      drawStemAndFlag(ctx, item, s, theme, item.beamGroup >= 0);
    }
    drawBeams(ctx, system, s, theme);

    // 符头 / 休止符
    for (const item of system.notes) {
      if (item.note.isRest) {
        drawRest(ctx, item, staffTop, s, theme);
        continue;
      }
      const hollow = item.note.duration >= 1.9;
      item.absYs.forEach((y) => drawNotehead(ctx, item.x, y, s, hollow, theme));
    }

    // 和弦符号（文字标注，如 "C" "G7"）——墨色正体，锚定谱顶上方（高音符头时上移避让）
    // 字体：itim-music 子集出 ♭ ♯ Δ ° º，字母数字走 Times 回退
    for (const item of system.notes) {
      if (item.note.isRest || !item.note.chordSymbol) continue;
      ctx.fillStyle = theme.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      setFont(ctx, 1.35 * s, CHORD_FONT, "600");
      const chordY = staffTop + Math.min(-1.6 * s, Math.min(...item.relYs) - 1.6 * s);
      ctx.fillText(item.note.chordSymbol, item.x, chordY);
    }

    // 附点
    for (const item of system.notes) {
      if (!item.note.isRest) drawDots(ctx, item, s, theme);
    }

    // 临时记号
    for (const item of system.notes) {
      if (!item.note.isRest) drawAccidentals(ctx, item, s, theme);
    }

    // 连音线（tie）与圆滑线（slur）
    const slurStack: typeof system.notes[number][] = [];
    for (let index = 0; index < system.notes.length; index++) {
      const item = system.notes[index];
      if (item.note.tieToNext) {
        const next = system.notes[index + 1];
        if (next && !next.note.isRest && next.note.pitches.length > 0) {
          drawTie(ctx, item, next, 0, s, theme);
        }
      }
      if (item.note.slurStart) slurStack.push(item);
      if (item.note.slurEnd && slurStack.length > 0) {
        const start = slurStack.pop() as typeof system.notes[number];
        if (start !== item) drawSlur(ctx, start, item, s, theme, staffTop);
      }
    }

    // 三连音等连音符括号
    drawTuplets(ctx, tune, system, s, theme);

    // 小节号
    if (options.showMeasureNumbers) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      setFont(ctx, 0.95 * s, SERIF_FONT);
      system.measureStarts.forEach((start, index) => {
        if (index === 0) return;
        ctx.fillText(String(start.index + 1), start.x + 0.25 * s, staffTop - 0.7 * s);
      });
    }

    // 音名标注
    if (options.showNoteNames) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      setFont(ctx, 0.92 * s, SERIF_FONT);
      for (const item of system.notes) {
        if (item.note.isRest) continue;
        const names = item.note.pitches
          .map((pitch) => pitchName(pitch.step, pitch.octave, pitch.effectiveAccidental))
          .join(" ");
        ctx.fillText(names, item.x, staffTop + 4 * s + 1.75 * s);
      }
    }

    // 歌词（一字一音：有字画字；无字占位在音符正下画延音横线）
    for (const lyric of system.lyrics) {
      ctx.fillStyle = theme.ink;
      ctx.strokeStyle = theme.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      setFont(ctx, 1.2 * s, "STIXGeneral,Baskerville,Times New Roman,Songti SC,serif", "normal");
      const lineY = lyric.y;
      let prevRight = 0;
      let prevExtension = false;
      for (let idx = 0; idx < lyric.syllables.length; idx++) {
        const syl = lyric.syllables[idx];
        if (prevExtension) {
          // 词内连字（ASCII 音节尾部 "-"）：紧贴前一音节右边界的短短横线
          const gap = syl.x - prevRight;
          const hyLen = Math.min(0.45 * s, Math.max(0.25 * s, gap * 0.55));
          if (hyLen > 0.12 * s) {
            ctx.strokeStyle = theme.ink;
            ctx.lineWidth = Math.max(1, 0.08 * s);
            ctx.beginPath();
            ctx.moveTo(prevRight + 0.05 * s, lineY - 0.15 * s);
            ctx.lineTo(prevRight + 0.05 * s + hyLen, lineY - 0.15 * s);
            ctx.stroke();
          }
        }
        if (syl.text) {
          // 标点紧跟句末字：字本体居中对齐音符，尾部标点挂在字右侧不挤占居中位
          const { base, punct } = splitTrailingPunct(syl.text);
          ctx.fillText(base, syl.x, lineY);
          const half = ctx.measureText(base).width / 2;
          if (punct) {
            const punctW = ctx.measureText(punct).width;
            ctx.textAlign = "left";
            ctx.fillText(punct, syl.x + half + 0.05 * s, lineY);
            ctx.textAlign = "center";
            prevRight = syl.x + half + 0.05 * s + punctW;
          } else {
            prevRight = syl.x + half;
          }
          prevExtension = syl.extension;
        } else {
          // 无字占位（用户输入 "-"）：横线居中在该音符正下方
          ctx.strokeStyle = theme.ink;
          ctx.lineWidth = Math.max(1, 0.08 * s);
          ctx.beginPath();
          ctx.moveTo(syl.x - 0.35 * s, lineY - 0.15 * s);
          ctx.lineTo(syl.x + 0.35 * s, lineY - 0.15 * s);
          ctx.stroke();
          prevRight = syl.x + 0.35 * s;
          prevExtension = false;
        }
      }
      if (prevExtension && prevRight > 0) {
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = Math.max(1, 0.08 * s);
        ctx.beginPath();
        ctx.moveTo(prevRight + 0.15 * s, lineY - 0.15 * s);
        ctx.lineTo(prevRight + 0.5 * s, lineY - 0.15 * s);
        ctx.stroke();
      }
    }
  });

  // —— 错误小节红框 ——
  if (options.issues && options.issues.length > 0) {
    drawIssueHighlights(ctx, layout, options, theme);
  }

  ctx.restore();
  return { width: layout.width, height: layout.height, hits: layout.hits, layout };
}

// —— 错误小节红框 ——
function drawIssueHighlights(
  ctx: CanvasRenderingContext2D,
  layout: ScoreLayout,
  options: DrawOptions,
  theme: unknown,
) {
  void theme;
  const s = layout.s;
  const accent = options.darkPaper ? "#f25962" : "#e0484f";
  const accentSoft = options.darkPaper ? "rgba(242, 89, 98, 0.18)" : "rgba(224, 72, 79, 0.14)";

  if (!options.issues) return;

  // 去重：同一个 voiceIndex + measureIndex 对只画一个框
  const seen = new Set<string>();
  for (const issue of options.issues) {
    if (issue.voiceIndex == null || issue.measureIndex == null) continue;
    const key = `${issue.voiceIndex}:${issue.measureIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const { voiceIndex, measureIndex } = issue;

    // 遍历同 voiceIndex 的所有 system，找包含该 measure 的行
    for (const system of layout.systems) {
      if (system.voiceIndex !== voiceIndex) continue;
      if (!system.measures.some((m) => m.index === measureIndex)) continue;

      // 算 x 范围：该 measure 的 startBarline 到下一 measure 的 startBarline
      const starts = system.measureStarts;
      let startX: number | null = null;
      let endX: number | null = null;
      for (let idx = 0; idx < starts.length; idx++) {
        if (starts[idx].index === measureIndex) {
          startX = starts[idx].x;
          // end = 下一 measure 的 start（或 system 末尾）
          endX = idx + 1 < starts.length ? starts[idx + 1].x : system.right - 0.5 * s;
          break;
        }
      }
      if (startX == null || endX == null) continue;

      const staffTop = system.staffTop;
      const boxY = staffTop - 0.3 * s;
      const boxH = 4.6 * s;
      const boxW = Math.max(0.6 * s, endX - startX);
      const radius = 0.25 * s;

      // 半透明填充
      ctx.fillStyle = accentSoft;
      ctx.beginPath();
      roundRect(ctx, startX, boxY, boxW, boxH, radius);
      ctx.fill();
      // 细描边
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1, 0.16 * s);
      ctx.setLineDash([3 * s / 14, 2 * s / 14]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}

// Canvas 没有原生 roundRect polyfill（TS 编译目标不一定支持），手动实现
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
}
