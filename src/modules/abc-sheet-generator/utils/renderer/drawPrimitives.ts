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
  setFont(ctx, geometry.size * s, MUSIC_FONT);
  ctx.fillText(geometry.glyph, x, staffTop + geometry.baseline * s);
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
  ctx.textBaseline = "middle";
  if (tune.meterLabel === "C" || tune.meterLabel === "C|") {
    setFont(ctx, 3.0 * s, SERIF_FONT, "600");
    ctx.fillText("C", x, staffTop + 2 * s);
    if (tune.meterLabel === "C|") {
      ctx.fillRect(x - 0.12 * s, staffTop + 0.85 * s, 0.24 * s, 2.3 * s);
    }
    return;
  }
  setFont(ctx, 2.1 * s, SERIF_FONT, "600");
  ctx.fillText(String(tune.meterNumerator), x, staffTop + s);
  ctx.fillText(String(tune.meterDenominator), x, staffTop + 3 * s);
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
  const width = 1.55 * s;
  ctx.fillStyle = theme.ink;
  for (const relY of note.relYs) {
    if (relY < topLineRel - 0.01) {
      for (let y = topLineRel - s; y >= relY - 0.01; y -= s) {
        ctx.fillRect(note.x - width / 2, staffTop + y - 0.05 * s, width, Math.max(0.9, 0.1 * s));
      }
    } else if (relY > bottomLineRel + 0.01) {
      for (let y = bottomLineRel + s; y <= relY + 0.01; y += s) {
        ctx.fillRect(note.x - width / 2, staffTop + y - 0.05 * s, width, Math.max(0.9, 0.1 * s));
      }
    }
  }
}
