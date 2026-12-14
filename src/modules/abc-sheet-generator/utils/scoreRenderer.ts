// Canvas 曲谱排版与绘制引擎
import type {
  BarlineType,
  ClefType,
  KeySignatureInfo,
  ScoreMeasure,
  ScoreNote,
  Tune,
  Voice,
} from "@/modules/abc-sheet-generator/types";
import { pitchName } from "@/modules/abc-sheet-generator/utils/keySignature";

export interface DrawOptions {
  width: number;
  staffSpace: number;
  darkPaper: boolean;
  showNoteNames: boolean;
  showMeasureNumbers: boolean;
  activeNoteId?: number | null;
}

export interface NoteHit {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DrawResult {
  width: number;
  height: number;
  hits: NoteHit[];
}

interface ScoreTheme {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  faint: string;
}

const THEME_LIGHT: ScoreTheme = {
  paper: "#ffffff",
  ink: "#1a1d21",
  muted: "#8b929c",
  accent: "#e0484f",
  accentSoft: "rgba(224, 72, 79, 0.16)",
  faint: "#d9dde3",
};

const THEME_DARK: ScoreTheme = {
  paper: "#16181d",
  ink: "#f1f3f5",
  muted: "#98a1ac",
  accent: "#f25962",
  accentSoft: "rgba(242, 89, 98, 0.22)",
  faint: "#333941",
};

const MUSIC_FONT = `"Noto Music","Bravura Text","Apple Symbols","Segoe UI Symbol",serif`;
const SYMBOL_FONT = `"Noto Sans Symbols 2","Apple Symbols","Segoe UI Symbol","Noto Music",serif`;
const SERIF_FONT = `"Times New Roman",Times,"Songti SC","Noto Serif CJK SC",serif`;

// 各谱号底线对应的自然音级（treble 底线 E4、bass 底线 G2、alto 底线 F3）
const CLEF_BOTTOM_DIATONIC: Record<ClefType, number> = { treble: 30, bass: 32, alto: 24 };

// 谱号字形（SMuFL 区块的 Unicode 字符）
const CLEF_GLYPH: Record<ClefType, { glyph: string; size: number; baseline: number }> = {
  treble: { glyph: "\u{1D11E}", size: 7.0, baseline: 5.35 },
  bass: { glyph: "\u{1D122}", size: 5.7, baseline: 4.0 },
  alto: { glyph: "\u{1D121}", size: 6.3, baseline: 4.85 },
};

// 调号中各升降号在五线上的自然音级位置
const KEY_SIGNATURE_DIATONIC: Record<ClefType, { sharps: number[]; flats: number[] }> = {
  treble: {
    sharps: [38, 35, 39, 36, 33, 37, 34],
    flats: [34, 37, 33, 36, 32, 35, 31],
  },
  bass: {
    sharps: [24, 21, 25, 22, 19, 23, 20],
    flats: [20, 23, 19, 22, 18, 21, 17],
  },
  alto: {
    sharps: [31, 28, 32, 29, 26, 30, 27],
    flats: [27, 30, 26, 29, 25, 28, 24],
  },
};

interface LayoutNote {
  note: ScoreNote;
  x: number;
  relYs: number[];
  stemUp: boolean;
  stemX: number;
  stemEndRel: number;
  flags: number;
  beamGroup: number;
  absYs: number[];
  stemEndY: number;
  hit: NoteHit;
}

interface LyricLayout {
  verse: number;
  syllables: { x: number; text: string; extension: boolean; noteIndex: number }[];
  y: number; // 基线
}

interface LayoutSystem {
  voiceIndex: number;
  voiceName: string;
  voiceClef: ClefType;
  voiceKeyOverride?: KeySignatureInfo; // undefined 表示用全局
  measures: ScoreMeasure[];
  staffTop: number;
  top: number;
  left: number;
  right: number;
  notes: LayoutNote[];
  barlines: { x: number; type: BarlineType }[];
  measureStarts: { x: number; index: number }[];
  topExtra: number;
  bottomExtra: number;
  lyrics: LyricLayout[];
}

interface ScoreLayout {
  s: number;
  width: number;
  height: number;
  titleHeight: number;
  systems: LayoutSystem[];
  hits: NoteHit[];
  offsetX: number; // 整体绘制时需要 translate 的 x
  offsetY: number; // 整体绘制时需要 translate 的 y
}

// 全局画布边距（绝对值像素，不随 staffSpace 缩放）
const CANVAS_PAD_TOP = 42;
const CANVAS_PAD_BOTTOM = 42;
const CANVAS_PAD_LEFT = 48;
const CANVAS_PAD_RIGHT = 48;

// 时值对应的符尾数量
function flagCount(duration: number): number {
  if (duration >= 0.99) return 0;
  if (duration >= 0.49) return 1;
  if (duration >= 0.24) return 2;
  if (duration >= 0.12) return 3;
  return 4;
}

function beatUnitForMeter(tune: Tune): number {
  const { meterNumerator: num, meterDenominator: den } = tune;
  if (den === 8 && num % 3 === 0) return 1.5;
  if (den === 2) return 1;
  return 4 / den;
}

// 在一个 system 内为声部的歌词计算绘制位置
// 规则：一行谱子一行歌词，把所有 verse 在当前 system 覆盖到的 syllables 按 noteIndex 排序拼成一行
function buildLyricLayouts(
  voice: Voice,
  systemNotes: LayoutNote[],
  staffTop: number,
  s: number,
): LyricLayout[] {
  if (!voice.lyrics || voice.lyrics.length === 0) return [];
  // 预建 voice.notes 的 id → index 表
  const voiceNoteIndexMap = new Map<number, number>();
  for (let i = 0; i < voice.notes.length; i++) {
    voiceNoteIndexMap.set(voice.notes[i].id, i);
  }
  // 当前 system 里的 voice note index 集合（用于过滤 syllables）
  const systemVoiceIndexes = new Set<number>();
  for (const ln of systemNotes) {
    const idx = voiceNoteIndexMap.get(ln.note.id);
    if (idx !== undefined) systemVoiceIndexes.add(idx);
  }
  // noteXMap：当前 system 里 voice note index → x
  const noteXMap = new Map<number, number>();
  for (const ln of systemNotes) {
    const idx = voiceNoteIndexMap.get(ln.note.id);
    if (idx !== undefined) noteXMap.set(idx, ln.x);
  }

  // 收集所有 verse 的 syllables → 过滤当前 system 覆盖的 → 按 noteIndex 升序 → 拼成一行
  const allSyllables = voice.lyrics
    .flatMap((ly) => ly.syllables)
    .filter((syl) => systemVoiceIndexes.has(syl.noteIndex) && noteXMap.has(syl.noteIndex))
    .map((syl) => ({
      x: noteXMap.get(syl.noteIndex)!,
      text: syl.text,
      extension: syl.extension,
      noteIndex: syl.noteIndex,
    }))
    .sort((a, b) => a.noteIndex - b.noteIndex);

  if (allSyllables.length === 0) return [];

  // 一行谱子一行歌词，位置：五线最底线下 3.2s（避开符干向下延伸，比之前更大的 gap）
  return [
    {
      verse: 0,
      syllables: allSyllables,
      y: staffTop + 4 * s + 3.2 * s,
    },
  ];
}

// 为单个声部生成"平面"排版结果（不含垂直堆叠偏移）
function layoutSingleVoice(
  voice: Voice,
  tune: Tune,
  options: DrawOptions,
  voiceIndex: number,
  topY: number,
  maxRight: number,
  forceScale?: number,
): { systems: LayoutSystem[]; bottomCursor: number; allHits: NoteHit[] } {
  const s = options.staffSpace;
  const width = Math.max(360, Math.round(options.width));
  const padX = Math.max(2.4 * s, 24);
  const contentW = width - padX * 2;
  const keyW = Math.abs(tune.key.accidentals) * 0.85 * s;
  const clefW = 3.1 * s;
  const timeW = 2.2 * s;

  const clef = voice.clef ?? tune.clef;
  const bottomDia = CLEF_BOTTOM_DIATONIC[clef];

  const measures = voice.measures.filter((m) => m.notes.length > 0);

  const noteWeight = (note: ScoreNote): number => {
    const base = 0.7 + Math.pow(Math.max(0.05, note.duration), 0.62) * 1.05;
    const accCount = note.pitches.filter((pitch) => pitch.showAccidental).length;
    const chordExtra = Math.max(0, note.pitches.length - 1) * 0.18;
    return base + accCount * 0.78 + chordExtra + note.dots * 0.22;
  };
  const measureWidth = (m: ScoreMeasure): number => {
    const inner = m.notes.reduce((sum, note) => sum + noteWeight(note), 0);
    return (inner + 1.1) * s;
  };

  // —— 分行 ——
  const lines: ScoreMeasure[][] = [];
  let lineMeasures: ScoreMeasure[] = [];
  let lineWidth = 0;
  for (const m of measures) {
    const headerW = clefW + keyW + (lines.length === 0 ? timeW : 0) + 0.5 * s;
    const limit = contentW - headerW;
    const w = measureWidth(m);
    if (lineMeasures.length > 0 && lineWidth + w > limit) {
      lines.push(lineMeasures);
      lineMeasures = [];
      lineWidth = 0;
    }
    lineMeasures.push(m);
    lineWidth += w;
  }
  if (lineMeasures.length > 0) lines.push(lineMeasures);

  const systems: LayoutSystem[] = [];
  const allHits: NoteHit[] = [];
  let yCursor = topY;

  lines.forEach((line, lineIndex) => {
    const isFirst = lineIndex === 0;
    const isLast = lineIndex === lines.length - 1;
    const headerW = clefW + keyW + (isFirst ? timeW : 0) + 0.5 * s;

    const notes: LayoutNote[] = [];
    const barlines: { x: number; type: BarlineType }[] = [];
    const measureStarts: { x: number; index: number }[] = [];
    let cursorX = padX + headerW;

    // 允许外部强制 scale（多声部垂直对齐用），否则自行计算
    let scale = forceScale !== undefined
      ? Math.max(0.5, Math.min(1.7, forceScale))
      : (() => {
          const avail = contentW - headerW;
          const natural = line.reduce((sum, m) => sum + measureWidth(m), 0);
          let s2 = avail / Math.max(1, natural);
          if (isLast) s2 = Math.min(1, s2);
          return Math.max(0.5, Math.min(1.7, s2));
        })();

    for (const m of line) {
      measureStarts.push({ x: cursorX, index: m.index });
      if (m.startBarline !== "single") {
        barlines.push({ x: cursorX, type: m.startBarline });
      }
      cursorX += 0.55 * s * scale;
      for (const note of m.notes) {
        const accCount = note.pitches.filter((pitch) => pitch.showAccidental).length;
        const x = cursorX + accCount * 0.8 * s + 0.45 * s;
        const relYs = note.pitches.map((pitch) => 4 * s - (pitch.diatonic - bottomDia) * (s / 2));
        notes.push({
          note,
          x,
          relYs,
          stemUp: true,
          stemX: x,
          stemEndRel: 0,
          flags: flagCount(note.duration),
          beamGroup: -1,
          absYs: [],
          stemEndY: 0,
          hit: { id: note.id, x: 0, y: 0, w: 0, h: 0 },
        });
        cursorX += noteWeight(note) * s * scale;
      }
      cursorX += 1.0 * s * scale;
      barlines.push({ x: cursorX, type: m.endBarline });
    }

    // —— 符梁分组 ——
    const groupMembers = new Map<number, LayoutNote[]>();
    let groupId = 0;
    let group: LayoutNote[] = [];
    let groupKey = "";
    const flushGroup = () => {
      if (group.length >= 2) {
        for (const item of group) item.beamGroup = groupId;
        groupMembers.set(groupId, [...group]);
        groupId++;
      }
      group = [];
      groupKey = "";
    };
    for (const item of notes) {
      if (item.note.isRest || item.flags === 0) {
        flushGroup();
        continue;
      }
      const measure = voice.measures[item.note.measureIndex];
      if (!measure) {
        flushGroup();
        continue;
      }
      const beatLen = beatUnitForMeter(tune);
      const beatIndex = Math.floor((item.note.start - measure.start) / beatLen + 1e-6);
      const key = `${item.note.measureIndex}:${beatIndex}`;
      if (group.length > 0 && key !== groupKey) flushGroup();
      if (group.length === 0) groupKey = key;
      group.push(item);
    }
    flushGroup();

    // —— 符干方向 ——
    for (const members of groupMembers.values()) {
      const diatonics = members.flatMap((item) => item.note.pitches.map((pitch) => pitch.diatonic));
      const avg = diatonics.reduce((sum, value) => sum + value, 0) / Math.max(1, diatonics.length);
      const up = avg < 34;
      members.forEach((item) => {
        item.stemUp = up;
      });
      let beamRel = 0;
      let initialized = false;
      for (const item of members) {
        const reference = up ? Math.min(...item.relYs) : Math.max(...item.relYs);
        const tip = up ? reference - 3.5 * s : reference + 3.5 * s;
        if (!initialized) {
          beamRel = tip;
          initialized = true;
        } else {
          beamRel = up ? Math.min(beamRel, tip) : Math.max(beamRel, tip);
        }
      }
      for (const item of members) {
        const reference = up ? Math.min(...item.relYs) : Math.max(...item.relYs);
        beamRel = up ? Math.min(beamRel, reference - 2.35 * s) : Math.max(beamRel, reference + 2.35 * s);
      }
      members.forEach((item) => {
        item.stemEndRel = beamRel;
      });
    }

    for (const item of notes) {
      if (item.note.isRest) continue;
      if (item.beamGroup >= 0) {
        item.stemX = item.stemUp ? item.x + 0.6 * s : item.x - 0.6 * s;
        continue;
      }
      const diatonics = item.note.pitches.map((pitch) => pitch.diatonic);
      const avg = diatonics.reduce((sum, value) => sum + value, 0) / Math.max(1, diatonics.length);
      item.stemUp = avg < 34;
      const reference = item.stemUp ? Math.min(...item.relYs) : Math.max(...item.relYs);
      item.stemEndRel = item.stemUp ? reference - 3.5 * s : reference + 3.5 * s;
      item.stemX = item.stemUp ? item.x + 0.6 * s : item.x - 0.6 * s;
    }

    // —— 纵向留白 ——
    let minRel = 0.7 * s;
    let maxRel = 4 * s + 0.6 * s;
    for (const item of notes) {
      if (item.note.isRest) {
        minRel = Math.min(minRel, 0.6 * s);
        maxRel = Math.max(maxRel, 3.4 * s);
        continue;
      }
      for (const relY of item.relYs) {
        minRel = Math.min(minRel, relY);
        maxRel = Math.max(maxRel, relY);
      }
      minRel = Math.min(
        minRel,
        item.stemUp ? item.stemEndRel - (item.flags > 0 ? 1.9 : 0.4) * s : item.stemEndRel,
      );
      maxRel = Math.max(
        maxRel,
        item.stemUp ? item.stemEndRel : item.stemEndRel + (item.flags > 0 ? 1.9 : 0.4) * s,
      );
      if (item.note.chordSymbol) minRel = Math.min(minRel, Math.min(...item.relYs) - 1.7 * s);
      if (options.showNoteNames) maxRel = Math.max(maxRel, 4 * s + 1.9 * s);
    }
    // topExtra：和弦符号（staffTop - 1.4s, 字号 1.2s），上方要更空
    const topExtra = Math.max(3.0 * s, -minRel + 1.1 * s);
    let bottomExtra = Math.max(2.0 * s, maxRel - 4 * s + 1.1 * s);

    // 歌词预留空间（staffTop + 4s + 3.2s 基线，字号 1.2s，余量 0.6s）
    const hasLyrics = (voice.lyrics?.length ?? 0) > 0;
    if (hasLyrics) {
      bottomExtra = Math.max(bottomExtra, 5.0 * s);
    }

    const staffTop = yCursor + topExtra;
    const left = padX;
    const right = Math.max(cursorX + 0.4 * s, padX + headerW, maxRight);

    for (const item of notes) {
      item.absYs = item.relYs.map((relY) => staffTop + relY);
      item.stemEndY = staffTop + item.stemEndRel;
      if (item.note.isRest) {
        item.hit = {
          id: item.note.id,
          x: item.x - 1.3 * s,
          y: staffTop + 0.5 * s,
          w: 2.6 * s,
          h: 3.2 * s,
        };
        allHits.push(item.hit);
        continue;
      }
      const topY = Math.min(...item.absYs, item.stemEndY);
      const bottomY = Math.max(...item.absYs, item.stemEndY);
      item.hit = {
        id: item.note.id,
        x: item.x - 1.35 * s,
        y: topY - 1.1 * s,
        w: 2.7 * s,
        h: bottomY - topY + 2.2 * s,
      };
      allHits.push(item.hit);
    }

    const lyricLayouts = buildLyricLayouts(voice, notes, staffTop, s);

    systems.push({
      voiceIndex,
      voiceName: voice.name,
      voiceClef: clef,
      voiceKeyOverride: voice.key,
      measures: line,
      staffTop,
      top: yCursor,
      left,
      right,
      notes,
      barlines,
      measureStarts,
      topExtra,
      bottomExtra,
      lyrics: lyricLayouts,
    });

    yCursor = staffTop + 4 * s + bottomExtra;
  });

  return { systems, bottomCursor: yCursor, allHits };
}

function layoutScore(tune: Tune, options: DrawOptions): ScoreLayout {
  const s = options.staffSpace;

  // —— 标题区高度（共用）——
  // 设计：元素之间的独立 gap 明确、互不耦合
  //   主标题 baseline 2.2s → composer 6.9s（gap ≈ 4.7s ≈ 66px）→ subtitle 11.1s → staffTop
  let titleHeight = 1.2 * s;
  if (tune.title) {
    // 主标题 2.2 + composer gap 3.5 + composer 自身 1.35/2 + subtitle gap 3.5 + subtitle 自身 + 行距 + 余量
    const composerBase = 6.9 * s;
    const subtitleBase = 11.1 * s;
    const subLineH = 2.5 * s;
    titleHeight = subtitleBase + tune.subtitles.length * subLineH + 3.0 * s;
    if (tune.composer || tune.origin) {
      // composer 比 subtitle 基线上移 4.2s
      void composerBase;
    }
  } else if (tune.composer || tune.origin) {
    titleHeight = 6.0 * s;
  }

  const voices = tune.voices.length > 0 ? tune.voices : ([] as Voice[]);

  // —— 预计算全局 scale：所有声部共享同一份排版密度 → 小节线垂直对齐 ——
  const width = Math.max(360, Math.round(options.width));
  const padX = Math.max(2.4 * s, 24);
  const contentW = width - padX * 2;
  const keyW = Math.abs(tune.key.accidentals) * 0.85 * s;
  const clefW = 3.1 * s;
  const timeW = 2.2 * s;

  // 单声部时允许自由 scale（之前的行为），多声部强制一致 scale
  const forceScale: number | undefined = voices.length > 1
    ? (() => {
        let min = Infinity;
        for (const voice of voices) {
          const measures = voice.measures.filter((m) => m.notes.length > 0);
          let lineMeasures: ScoreMeasure[] = [];
          let lineWidth = 0;
          const noteWeight = (note: ScoreNote): number => {
            const base = 0.7 + Math.pow(Math.max(0.05, note.duration), 0.62) * 1.05;
            const accCount = note.pitches.filter((pitch) => pitch.showAccidental).length;
            const chordExtra = Math.max(0, note.pitches.length - 1) * 0.18;
            return base + accCount * 0.78 + chordExtra + note.dots * 0.22;
          };
          const measureWidth = (m: ScoreMeasure): number => {
            const inner = m.notes.reduce((sum, note) => sum + noteWeight(note), 0);
            return (inner + 1.1) * s;
          };
          let lineCount = 0;
          for (const m of measures) {
            const headerW = clefW + keyW + (lineCount === 0 ? timeW : 0) + 0.5 * s;
            const limit = contentW - headerW;
            const w = measureWidth(m);
            if (lineMeasures.length > 0 && lineWidth + w > limit) {
              const natural = lineMeasures.reduce((sum, lm) => sum + measureWidth(lm), 0);
              const headerWLast = clefW + keyW + 0.5 * s;
              const avail = contentW - headerWLast;
              const sc = avail / Math.max(1, natural);
              min = Math.min(min, sc);
              lineMeasures = [];
              lineWidth = 0;
              lineCount++;
            }
            lineMeasures.push(m);
            lineWidth += w;
          }
          if (lineMeasures.length > 0) {
            const natural = lineMeasures.reduce((sum, lm) => sum + measureWidth(lm), 0);
            const headerWFirst = clefW + keyW + (lineCount === 0 ? timeW : 0) + 0.5 * s;
            const avail = contentW - headerWFirst;
            const sc = avail / Math.max(1, natural);
            min = Math.min(min, sc);
          }
        }
        // clamp 到合法范围，多声部不做最后一行 clamp≤1 的特殊处理
        const clamped = Math.max(0.5, Math.min(1.7, min));
        return Number.isFinite(clamped) ? clamped : 1;
      })()
    : undefined;

  const allSystems: LayoutSystem[] = [];
  const allHits: NoteHit[] = [];
  let yCursor = titleHeight;
  let maxRight = 0;
  const VOICE_GAP = 1.4 * s;

  for (let vIdx = 0; vIdx < voices.length; vIdx++) {
    const voice = voices[vIdx];
    const result = layoutSingleVoice(voice, tune, options, vIdx, yCursor, maxRight, forceScale);
    allSystems.push(...result.systems);
    allHits.push(...result.allHits);
    yCursor = result.bottomCursor + VOICE_GAP;
    for (const sys of result.systems) {
      maxRight = Math.max(maxRight, sys.right);
    }
  }

  const offsetX = CANVAS_PAD_LEFT;
  const offsetY = CANVAS_PAD_TOP;

  return {
    s,
    width: width + CANVAS_PAD_LEFT + CANVAS_PAD_RIGHT,
    height: Math.max(yCursor + 0.8 * s, 200) + CANVAS_PAD_TOP + CANVAS_PAD_BOTTOM,
    titleHeight,
    systems: allSystems,
    hits: allHits.map((h) => ({ ...h, x: h.x + offsetX, y: h.y + offsetY })),
    offsetX,
    offsetY,
  };
}

// ============ 绘制 ============

function setFont(ctx: CanvasRenderingContext2D, size: number, family: string, weight = "normal") {
  ctx.font = `${weight} ${Math.max(1, size)}px ${family}`;
}

function drawStaffLines(ctx: CanvasRenderingContext2D, system: LayoutSystem, s: number, theme: ScoreTheme) {
  ctx.fillStyle = theme.ink;
  for (let line = 0; line < 5; line++) {
    const y = system.staffTop + line * s;
    ctx.fillRect(system.left, y - 0.055 * s, system.right - system.left, Math.max(0.9, 0.11 * s));
  }
}

function drawClefGlyph(ctx: CanvasRenderingContext2D, clef: ClefType, x: number, staffTop: number, s: number, theme: ScoreTheme) {
  const geometry = CLEF_GLYPH[clef];
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  setFont(ctx, geometry.size * s, MUSIC_FONT);
  ctx.fillText(geometry.glyph, x, staffTop + geometry.baseline * s);
}

// 用矢量绘制升降号，避免不同字体字形位置不一致
function drawAccidental(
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

function drawKeySignature(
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

function drawTimeSignature(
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

function drawBarline(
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

function drawLedgerLines(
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

function drawNotehead(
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

function drawStemAndFlag(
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

function drawBeams(
  ctx: CanvasRenderingContext2D,
  system: LayoutSystem,
  s: number,
  theme: ScoreTheme,
) {
  const groups = new Map<number, LayoutNote[]>();
  for (const note of system.notes) {
    if (note.beamGroup < 0) continue;
    const list = groups.get(note.beamGroup) ?? [];
    list.push(note);
    groups.set(note.beamGroup, list);
  }
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const up = members[0].stemUp;
    const y = members[0].stemEndY + (up ? 0 : -0.5 * s);
    const x1 = members[0].stemX;
    const x2 = members[members.length - 1].stemX;
    ctx.fillStyle = theme.ink;
    ctx.fillRect(Math.min(x1, x2), y, Math.abs(x2 - x1) + 0.1 * s, 0.5 * s);

    // 次级符梁（16 分、32 分音符）
    for (let level = 2; level <= 3; level++) {
      let runStart: number | null = null;
      for (let i = 0; i <= members.length; i++) {
        const hasLevel = i < members.length && members[i].flags >= level;
        if (hasLevel && runStart === null) runStart = i;
        if (!hasLevel && runStart !== null) {
          const run = members.slice(runStart, i);
          if (run.length >= 1) {
            const offset = (level - 1) * 0.85 * s * (up ? 1 : -1);
            const left = run[0].stemX;
            const right = run[run.length - 1].stemX;
            ctx.fillRect(Math.min(left, right), y + offset, Math.abs(right - left) + 0.1 * s, 0.45 * s);
          }
          runStart = null;
        }
      }
    }
  }
}

function drawRest(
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

function drawAccidentals(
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

function drawDots(ctx: CanvasRenderingContext2D, note: LayoutNote, s: number, theme: ScoreTheme) {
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

function drawTie(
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

function drawSlur(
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

function drawTuplets(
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
  if (!ctx) return { width: layout.width, height: layout.height, hits: [] };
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

    // 速度标记（仅首行）
    if (systemIndex === 0) {
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      setFont(ctx, 1.9 * s, SYMBOL_FONT);
      ctx.fillText("♩", system.left + 0.1 * s, staffTop - 1.7 * s);
      setFont(ctx, 1.45 * s, SERIF_FONT, "500");
      ctx.fillText(`= ${tune.tempo}`, system.left + 1.3 * s, staffTop - 1.7 * s);
    }

    // 小节线
    for (const barline of system.barlines) {
      drawBarline(ctx, barline.type, barline.x, staffTop, s, theme);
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

    // 和弦符号（文字标注，如 "C" "G7"）——画在五线谱最顶线之上
    for (const item of system.notes) {
      if (item.note.isRest || !item.note.chordSymbol) continue;
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      setFont(ctx, 1.2 * s, "STIXGeneral,Baskerville,Times New Roman,serif", "italic");
      ctx.fillText(item.note.chordSymbol, item.x, staffTop - 1.4 * s);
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
    const slurStack: LayoutNote[] = [];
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
        const start = slurStack.pop() as LayoutNote;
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

    // 歌词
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
          const gap = syl.x - prevRight;
          // melisma hyphen：紧贴前一个音节右边界的短短横线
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
          ctx.fillText(syl.text, syl.x, lineY);
          // text-align: center → 实际右边界 = x + width/2
          const half = ctx.measureText(syl.text).width / 2;
          prevRight = syl.x + half;
        } else {
          prevRight = syl.x;
        }
        prevExtension = syl.extension;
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

  ctx.restore();
  return { width: layout.width, height: layout.height, hits: layout.hits };
}
