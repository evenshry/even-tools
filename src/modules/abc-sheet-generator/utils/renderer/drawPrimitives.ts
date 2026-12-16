// drawPrimitives：五线谱框架 + 谱号/调号/拍号/小节线/加线 + 升降号矢量绘制
import type { BarlineType, ClefType, KeySignatureInfo, Tune } from "@/modules/abc-sheet-generator/types";
import type {
  LayoutNote,
  LayoutSystem,
  ScoreTheme,
} from "./layout";
import {
  CLEF_BOTTOM_DIATONIC,
  CLEF_GLYPH,
  KEY_SIGNATURE_DIATONIC,
  MUSIC_FONT,
  SERIF_FONT,
} from "./layout";
import { fitGlyph } from "./glyphMetrics";

export function setFont(ctx: CanvasRenderingContext2D, size: number, family: string, weight = "normal") {
  ctx.font = `${weight} ${Math.max(1, size)}px ${family}`;
}

export function drawStaffLines(
  ctx: CanvasRenderingContext2D,
  system: LayoutSystem,
  s: number,
  theme: ScoreTheme,
) {
  ctx.fillStyle = theme.ink;
  for (let line = 0; line < 5; line++) {
    const y = system.staffTop + line * s;
    ctx.fillRect(system.left, y - 0.055 * s, system.right - system.left, Math.max(0.9, 0.11 * s));
  }
}

export function drawClefGlyph(
  ctx: CanvasRenderingContext2D,
  clef: ClefType,
  x: number,
  staffTop: number,
  s: number,
  theme: ScoreTheme,
) {
  const geometry = CLEF_GLYPH[clef];
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  // 实测字形包围盒：高度铺满 targetHeight、包围盒中心对齐五线中心（staffTop + 2s），
  // 不同系统字体度量差异下都稳定垂直居中。
  const fitted = fitGlyph(geometry.glyph, MUSIC_FONT, geometry.targetHeight * s);
  if (fitted) {
    setFont(ctx, fitted.fontSize, MUSIC_FONT);
    ctx.fillText(geometry.glyph, x, staffTop + geometry.centerY * s + fitted.baselineOffsetFromCenter);
  } else {
    setFont(ctx, geometry.fallbackSize * s, MUSIC_FONT);
    ctx.fillText(geometry.glyph, x, staffTop + geometry.fallbackBaseline * s);
  }
}

// 用矢量绘制升降号，避免不同字体字形位置不一致
export function drawAccidental(
  ctx: CanvasRenderingContext2D,
  value: number,
  x: number,
  y: number,
  s: number,
  theme: ScoreTheme,
) {
  const lineWidth = Math.max(0.9, 0.14 * s);
  ctx.strokeStyle = theme.ink;
  ctx.fillStyle = theme.ink;
  ctx.lineCap = "butt";

  if (value > 0) {
    const offsets = Math.abs(value) >= 2 ? [-0.34 * s, 0.34 * s] : [0];
    for (const offset of offsets) {
      const cx = x + offset;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(cx - 0.17 * s, y - 0.82 * s);
      ctx.lineTo(cx - 0.17 * s, y + 0.72 * s);
      ctx.moveTo(cx + 0.17 * s, y - 0.72 * s);
      ctx.lineTo(cx + 0.17 * s, y + 0.82 * s);
      ctx.stroke();
      ctx.lineWidth = lineWidth * 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 0.46 * s, y + 0.32 * s);
      ctx.lineTo(cx + 0.46 * s, y + 0.02 * s);
      ctx.moveTo(cx - 0.46 * s, y - 0.14 * s);
      ctx.lineTo(cx + 0.46 * s, y - 0.44 * s);
      ctx.stroke();
    }
    return;
  }

  if (value < 0) {
    const offsets = Math.abs(value) >= 2 ? [-0.36 * s, 0.36 * s] : [0];
    for (const offset of offsets) {
      const cx = x + offset;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(cx - 0.26 * s, y - 1.05 * s);
      ctx.lineTo(cx - 0.26 * s, y + 0.34 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 0.26 * s, y - 0.34 * s);
      ctx.bezierCurveTo(cx + 0.32 * s, y - 0.3 * s, cx + 0.44 * s, y + 0.12 * s, cx + 0.08 * s, y + 0.52 * s);
      ctx.lineTo(cx - 0.26 * s, y + 0.32 * s);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }

  // 还原号
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x - 0.2 * s, y - 0.9 * s);
  ctx.lineTo(x - 0.2 * s, y + 0.34 * s);
  ctx.moveTo(x + 0.2 * s, y - 0.34 * s);
  ctx.lineTo(x + 0.2 * s, y + 0.9 * s);
  ctx.stroke();
  ctx.lineWidth = lineWidth * 1.8;
  ctx.beginPath();
  ctx.moveTo(x - 0.38 * s, y - 0.28 * s);
  ctx.lineTo(x + 0.3 * s, y - 0.02 * s);
  ctx.moveTo(x - 0.3 * s, y + 0.28 * s);
  ctx.lineTo(x + 0.38 * s, y + 0.02 * s);
  ctx.stroke();
}

export function drawKeySignature(
  ctx: CanvasRenderingContext2D,
  tune: Tune,
  clef: ClefType,
  x: number,
  staffTop: number,
  s: number,
  theme: ScoreTheme,
  keyOverride?: KeySignatureInfo,
) {
  const key = keyOverride ?? tune.key;
  const count = key.accidentals;
  if (!count) return;
  const bottomDia = CLEF_BOTTOM_DIATONIC[clef];
  const positions = count > 0 ? KEY_SIGNATURE_DIATONIC[clef].sharps : KEY_SIGNATURE_DIATONIC[clef].flats;
  for (let i = 0; i < Math.min(Math.abs(count), positions.length); i++) {
    const dia = positions[i];
    const y = staffTop + 4 * s - (dia - bottomDia) * (s / 2);
    drawAccidental(ctx, count > 0 ? 1 : -1, x + i * 0.85 * s, y, s, theme);
  }
}

export function drawTimeSignature(
  ctx: CanvasRenderingContext2D,
  tune: Tune,
  x: number,
  staffTop: number,
  s: number,
  theme: ScoreTheme,
) {
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  // 拍号用文字字体（Times 600，与速度标 "= 120" / 标题同字形），实测包围盒定位：
  // 分子中心在第 2 线与第 3 线之间（staffTop+1s）、分母在 +3s，各铺 1.9s 高。
  const placeGlyph = (text: string, centerY: number, targetHeight: number) => {
    const fitted = fitGlyph(text, SERIF_FONT, targetHeight * s, "600");
    if (fitted) {
      setFont(ctx, fitted.fontSize, SERIF_FONT, "600");
      ctx.fillText(text, x, staffTop + centerY * s + fitted.baselineOffsetFromCenter);
    } else {
      setFont(ctx, 2.6 * s, SERIF_FONT, "600");
      ctx.fillText(text, x, staffTop + (centerY + 0.62) * s);
    }
  };
  if (tune.meterLabel === "C" || tune.meterLabel === "C|") {
    placeGlyph("C", 2, 2.4);
    if (tune.meterLabel === "C|") {
      ctx.fillRect(x - 0.12 * s, staffTop + 0.85 * s, 0.24 * s, 2.3 * s);
    }
    return;
  }
  placeGlyph(String(tune.meterNumerator), 1, 1.9);
  placeGlyph(String(tune.meterDenominator), 3, 1.9);
}

export function drawBarline(
  ctx: CanvasRenderingContext2D,
  type: BarlineType,
  x: number,
  staffTop: number,
  s: number,
  theme: ScoreTheme,
) {
  const top = staffTop - 0.15 * s;
  const height = 4.3 * s;
  const thin = Math.max(0.9, 0.12 * s);
  const thick = Math.max(2.2, 0.42 * s);
  ctx.fillStyle = theme.ink;

  if (type === "single") {
    ctx.fillRect(x, top, thin, height);
    return;
  }
  if (type === "double") {
    ctx.fillRect(x - 0.62 * s, top, thin, height);
    ctx.fillRect(x, top, thin, height);
    return;
  }
  if (type === "final") {
    ctx.fillRect(x - 0.7 * s, top, thin, height);
    ctx.fillRect(x - 0.12 * s, top, thick, height);
    return;
  }
  if (type === "repeatStart") {
    ctx.fillRect(x, top, thick, height);
    ctx.fillRect(x + 0.62 * s, top, thin, height);
    ctx.beginPath();
    ctx.arc(x + 1.15 * s, staffTop + 1.5 * s, 0.19 * s, 0, Math.PI * 2);
    ctx.arc(x + 1.15 * s, staffTop + 2.5 * s, 0.19 * s, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (type === "repeatEnd") {
    ctx.fillRect(x - 0.62 * s, top, thin, height);
    ctx.fillRect(x - 0.12 * s, top, thick, height);
    ctx.beginPath();
    ctx.arc(x - 1.15 * s, staffTop + 1.5 * s, 0.19 * s, 0, Math.PI * 2);
    ctx.arc(x - 1.15 * s, staffTop + 2.5 * s, 0.19 * s, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // repeatBoth
  ctx.fillRect(x - 0.62 * s, top, thin, height);
  ctx.fillRect(x - 0.12 * s, top, thick, height);
  ctx.fillRect(x + 0.62 * s, top, thin, height);
  ctx.beginPath();
  ctx.arc(x - 1.15 * s, staffTop + 1.5 * s, 0.19 * s, 0, Math.PI * 2);
  ctx.arc(x - 1.15 * s, staffTop + 2.5 * s, 0.19 * s, 0, Math.PI * 2);
  ctx.fill();
}

export function drawLedgerLines(
  ctx: CanvasRenderingContext2D,
  note: LayoutNote,
  staffTop: number,
  s: number,
  theme: ScoreTheme,
) {
  const topLineRel = 0;
  const bottomLineRel = 4 * s;
  // 加线要明显伸出符头两侧（符头 rx 0.63s → 宽 1.9s），过短会像漂浮的碎线
  const width = 1.9 * s;
  ctx.fillStyle = theme.ink;
  for (const relY of note.relYs) {
    if (relY < topLineRel - 0.01) {
      for (let y = topLineRel - s; y >= relY - 0.01; y -= s) {
        ctx.fillRect(note.x - width / 2, staffTop + y - 0.065 * s, width, Math.max(1, 0.13 * s));
      }
    } else if (relY > bottomLineRel + 0.01) {
      for (let y = bottomLineRel + s; y <= relY + 0.01; y += s) {
        ctx.fillRect(note.x - width / 2, staffTop + y - 0.065 * s, width, Math.max(1, 0.13 * s));
      }
    }
  }
}
