// drawNotes：音符本体绘制 —— 符头/符干/符梁/休止符/附点/临时记号/连音线/圆滑线/连音括号
import type { Tune } from "@/modules/abc-sheet-generator/types";
import type { LayoutNote, LayoutSystem, ScoreTheme } from "./layout";
import { SERIF_FONT } from "./layout";
import { drawAccidental, setFont } from "./drawPrimitives";

export function drawNotehead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  hollow: boolean,
  theme: ScoreTheme,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.32);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.63 * s, 0.44 * s, 0, 0, Math.PI * 2);
  if (hollow) {
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = Math.max(1.1, 0.17 * s);
    ctx.stroke();
  } else {
    ctx.fillStyle = theme.ink;
    ctx.fill();
  }
  ctx.restore();
}

export function drawStemAndFlag(
  ctx: CanvasRenderingContext2D,
  note: LayoutNote,
  s: number,
  theme: ScoreTheme,
  beamed: boolean,
) {
  const ys = note.absYs;
  if (ys.length === 0) return;
  const up = note.stemUp;
  const startY = up ? Math.max(...ys) - 0.1 * s : Math.min(...ys) + 0.1 * s;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = Math.max(1, 0.115 * s);
  ctx.beginPath();
  ctx.moveTo(note.stemX, startY);
  ctx.lineTo(note.stemX, note.stemEndY);
  ctx.stroke();

  if (beamed || note.flags === 0) return;
  const dir = up ? 1 : -1;
  for (let flag = 0; flag < note.flags; flag++) {
    const baseY = note.stemEndY + flag * 0.75 * s * dir;
    ctx.beginPath();
    ctx.moveTo(note.stemX, baseY);
    ctx.bezierCurveTo(
      note.stemX + 0.95 * s,
      baseY + 0.35 * s * dir,
      note.stemX + 1.15 * s,
      baseY + 1.1 * s * dir,
      note.stemX + 0.62 * s,
      baseY + 1.7 * s * dir,
    );
    ctx.bezierCurveTo(
      note.stemX + 0.85 * s,
      baseY + 1.0 * s * dir,
      note.stemX + 0.7 * s,
      baseY + 0.45 * s * dir,
      note.stemX,
      baseY + 0.2 * s * dir,
    );
    ctx.fillStyle = theme.ink;
    ctx.fill();
  }
}

// 符杠几何（Canvas/SVG 共用）：layout 已把每成员 stemEndY 算成斜杠外缘，
// 这里只负责把组/次级梁/孤立小横杠转成四边形顶点。
export interface BeamShape {
  pts: [number, number][];
}

export function buildBeamShapes(system: LayoutSystem, s: number): BeamShape[] {
  const groups = new Map<number, LayoutNote[]>();
  for (const note of system.notes) {
    if (note.beamGroup < 0) continue;
    const list = groups.get(note.beamGroup) ?? [];
    list.push(note);
    groups.set(note.beamGroup, list);
  }
  const THICK = 0.44 * s;
  const shapes: BeamShape[] = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const up = members[0].stemUp;
    const ySign = up ? 1 : -1;
    const quad = (pts: LayoutNote[], yOff: number): BeamShape => {
      const first = pts[0];
      const last = pts[pts.length - 1];
      return {
        pts: [
          [first.stemX, first.stemEndY + yOff],
          [last.stemX, last.stemEndY + yOff],
          [last.stemX, last.stemEndY + yOff + ySign * THICK],
          [first.stemX, first.stemEndY + yOff + ySign * THICK],
        ],
      };
    };
    shapes.push(quad(members, 0));

    // 次级符梁（16 分、32 分音符）：平行于主符杠，向音符头一侧偏移
    for (let level = 2; level <= 3; level++) {
      let runStart: number | null = null;
      for (let i = 0; i <= members.length; i++) {
        const hasLevel = i < members.length && members[i].flags >= level;
        if (hasLevel && runStart === null) runStart = i;
        if (!hasLevel && runStart !== null) {
          const run = members.slice(runStart, i);
          const yOff = (level - 1) * 0.8 * s * (up ? 1 : -1);
          if (run.length >= 2) {
            shapes.push(quad(run, yOff));
          } else {
            // 孤立十六分音符：朝组内方向伸出 1.1s 小横杠
            const m = run[0];
            const stubRight =
              runStart === 0 || (runStart > 0 && runStart + run.length < members.length);
            const x0 = m.stemX;
            const x1 = stubRight ? x0 + 1.1 * s : x0 - 1.1 * s;
            shapes.push({
              pts: [
                [x0, m.stemEndY + yOff],
                [x1, m.stemEndY + yOff],
                [x1, m.stemEndY + yOff + ySign * THICK],
                [x0, m.stemEndY + yOff + ySign * THICK],
              ],
            });
          }
          runStart = null;
        }
      }
    }
  }
  return shapes;
}

export function drawBeams(
  ctx: CanvasRenderingContext2D,
  system: LayoutSystem,
  s: number,
  theme: ScoreTheme,
) {
  ctx.fillStyle = theme.ink;
  for (const shape of buildBeamShapes(system, s)) {
    ctx.beginPath();
    ctx.moveTo(shape.pts[0][0], shape.pts[0][1]);
    for (let i = 1; i < shape.pts.length; i++) {
      ctx.lineTo(shape.pts[i][0], shape.pts[i][1]);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export function drawRest(
  ctx: CanvasRenderingContext2D,
  note: LayoutNote,
  staffTop: number,
  s: number,
  theme: ScoreTheme,
) {
  const x = note.x;
  const duration = note.note.duration;
  ctx.fillStyle = theme.ink;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = Math.max(1, 0.16 * s);

  if (note.note.wholeMeasureRest || duration >= 3.5) {
    ctx.fillRect(x - 0.62 * s, staffTop + s, 1.24 * s, 0.44 * s);
    return;
  }
  if (duration >= 1.75) {
    ctx.fillRect(x - 0.62 * s, staffTop + 2 * s - 0.44 * s, 1.24 * s, 0.44 * s);
    return;
  }
  if (duration >= 0.875) {
    // 四分休止符：折线形
    const y0 = staffTop + 0.95 * s;
    ctx.beginPath();
    ctx.lineWidth = Math.max(1.3, 0.2 * s);
    ctx.lineJoin = "round";
    ctx.moveTo(x + 0.28 * s, y0);
    ctx.lineTo(x - 0.32 * s, y0 + 0.8 * s);
    ctx.lineTo(x + 0.24 * s, y0 + 1.05 * s);
    ctx.lineTo(x - 0.36 * s, y0 + 1.85 * s);
    ctx.quadraticCurveTo(x - 0.15 * s, y0 + 2.05 * s, x + 0.02 * s, y0 + 1.95 * s);
    ctx.stroke();
    return;
  }
  // 八分 / 十六分休止符
  const y0 = staffTop + 1.35 * s;
  const hooks = duration >= 0.24 ? 2 : 1;
  for (let hook = 0; hook < hooks; hook++) {
    const oy = y0 + hook * 0.75 * s;
    ctx.beginPath();
    ctx.arc(x - 0.12 * s, oy + 0.16 * s, 0.16 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.lineWidth = Math.max(1.1, 0.16 * s);
    ctx.moveTo(x + 0.1 * s, oy + 0.1 * s);
    ctx.quadraticCurveTo(x + 0.4 * s, oy + 0.55 * s, x + 0.28 * s, oy + 1.05 * s);
    ctx.stroke();
  }
}

export function drawAccidentals(
  ctx: CanvasRenderingContext2D,
  note: LayoutNote,
  s: number,
  theme: ScoreTheme,
) {
  const accidentals = note.note.pitches
    .map((pitch, index) => ({ pitch, y: note.absYs[index] }))
    .filter((item) => item.pitch.showAccidental);
  if (accidentals.length === 0) return;

  accidentals.forEach((item, index) => {
    const value = item.pitch.effectiveAccidental;
    const x = note.x - 1.35 * s - (accidentals.length - 1 - index) * 0.82 * s;
    drawAccidental(ctx, value, x, item.y, s, theme);
  });
}

export function drawDots(
  ctx: CanvasRenderingContext2D,
  note: LayoutNote,
  s: number,
  theme: ScoreTheme,
) {
  const dots = note.note.dots;
  if (dots <= 0) return;
  ctx.fillStyle = theme.ink;
  note.note.pitches.forEach((_pitch, index) => {
    const y = note.absYs[index];
    const relY = note.relYs[index];
    // 符头落在线上时，附点画在相邻的间里
    const onLine = Math.abs(relY / s - Math.round(relY / s)) < 0.08;
    const dotY = onLine ? y - s / 2 : y;
    for (let dot = 0; dot < dots; dot++) {
      ctx.beginPath();
      ctx.arc(note.x + 0.95 * s + dot * 0.42 * s, dotY, Math.max(1.4, 0.16 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function drawTie(
  ctx: CanvasRenderingContext2D,
  from: LayoutNote,
  to: LayoutNote,
  pitchIndex: number,
  s: number,
  theme: ScoreTheme,
) {
  const x1 = from.x + 0.55 * s;
  const x2 = to.x - 0.55 * s;
  if (x2 <= x1) return;
  const y1 = from.absYs[pitchIndex] ?? from.absYs[0];
  const y2 = to.absYs[pitchIndex] ?? to.absYs[0];
  const dir = from.stemUp ? 1 : -1;
  const midX = (x1 + x2) / 2;
  const controlY = (y1 + y2) / 2 + dir * 0.95 * s;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = Math.max(1.1, 0.14 * s);
  ctx.beginPath();
  ctx.moveTo(x1, y1 + dir * 0.35 * s);
  ctx.quadraticCurveTo(midX, controlY, x2, y2 + dir * 0.35 * s);
  ctx.stroke();
}

export function drawSlur(
  ctx: CanvasRenderingContext2D,
  from: LayoutNote,
  to: LayoutNote,
  s: number,
  theme: ScoreTheme,
  staffTop: number,
) {
  const x1 = from.x + 0.45 * s;
  const x2 = to.x - 0.45 * s;
  if (x2 <= x1) return;
  const highest = Math.min(...from.absYs, ...to.absYs);
  const above = highest < staffTop + 1.6 * s;
  const topY = Math.min(...from.absYs, ...to.absYs);
  const bottomY = Math.max(...from.absYs, ...to.absYs);
  const y1 = above ? topY - 0.9 * s : bottomY + 0.9 * s;
  const y2 = y1;
  const bend = above ? -1.25 * s : 1.25 * s;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = Math.max(1, 0.13 * s);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + bend, x2, y2);
  ctx.stroke();
}

export function drawTuplets(
  ctx: CanvasRenderingContext2D,
  tune: Tune,
  system: LayoutSystem,
  s: number,
  theme: ScoreTheme,
) {
  const map = new Map<number, LayoutNote[]>();
  for (const item of system.notes) {
    const id = item.note.tupletId;
    if (id === null) continue;
    const list = map.get(id) ?? [];
    list.push(item);
    map.set(id, list);
  }
  ctx.strokeStyle = theme.muted;
  ctx.fillStyle = theme.muted;
  ctx.lineWidth = Math.max(1, 0.1 * s);
  setFont(ctx, 1.15 * s, SERIF_FONT, "600");
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  for (const [id, members] of map) {
    if (members.length < 2) continue;
    const definition = tune.tuplets.find((item) => item.id === id);
    const topY = Math.min(...members.flatMap((item) => item.absYs), ...members.map((item) => item.stemEndY)) - 1.1 * s;
    const x1 = members[0].x - 0.5 * s;
    const x2 = members[members.length - 1].x + 0.5 * s;
    ctx.beginPath();
    ctx.moveTo(x1, topY + 0.4 * s);
    ctx.lineTo(x1, topY);
    ctx.lineTo(x2, topY);
    ctx.lineTo(x2, topY + 0.4 * s);
    ctx.stroke();
    ctx.fillText(definition?.label ?? "3", (x1 + x2) / 2, topY - 0.3 * s);
  }
}
