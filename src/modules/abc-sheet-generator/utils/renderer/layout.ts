// Layout：Tune → ScoreLayout（纯几何坐标，无 Canvas 绘制）
import type {
  BarlineType,
  ClefType,
  KeySignatureInfo,
  ScoreMeasure,
  ScoreNote,
  Tune,
  Voice,
} from "@/modules/abc-sheet-generator/types";

export interface DrawOptions {
  width: number;
  staffSpace: number;
  darkPaper: boolean;
  showNoteNames: boolean;
  showMeasureNumbers: boolean;
  activeNoteId?: number | null;
  /** 当前选中的音符 id：画方框高亮，区别于播放高亮的圆形 */
  selectedNoteId?: number | null;
  /** 解析错误，drawScore 会在坏小节画红框 */
  issues?: import("@/modules/abc-sheet-generator/types").ParseIssue[];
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
  layout: ScoreLayout;
}

export interface ScoreTheme {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  faint: string;
}

export const THEME_LIGHT: ScoreTheme = {
  paper: "#ffffff",
  ink: "#1a1d21",
  muted: "#8b929c",
  accent: "#e0484f",
  accentSoft: "rgba(224, 72, 79, 0.16)",
  faint: "#d9dde3",
};

export const THEME_DARK: ScoreTheme = {
  paper: "#16181d",
  ink: "#f1f3f5",
  muted: "#98a1ac",
  accent: "#f25962",
  accentSoft: "rgba(242, 89, 98, 0.22)",
  faint: "#333941",
};

export const MUSIC_FONT = `"Noto Music","Bravura Text","Apple Symbols","Segoe UI Symbol",serif`;
export const SYMBOL_FONT = `"Noto Sans Symbols 2","Apple Symbols","Segoe UI Symbol","Noto Music",serif`;
export const SERIF_FONT = `"Times New Roman",Times,"Songti SC","Noto Serif CJK SC",serif`;
// 和弦符号专用：itim-music 子集（仅 ♭ ♯ Δ ° º + 空格）出记号，Itim 正体出字母/数字，
// 都缺的字符（如括号）走 Times 回退。需配合 @font-face（AbcSheetGenerator.scss）与字体预载。
export const CHORD_FONT = `"itim-music","Itim","Times New Roman",Times,serif`;

// 各谱号底线对应的自然音级（treble 底线 E4、bass 底线 G2、alto 底线 F3）
export const CLEF_BOTTOM_DIATONIC: Record<ClefType, number> = { treble: 30, bass: 32, alto: 24 };

// 谱号字形（SMuFL 区块的 Unicode 字符）。
// targetHeight/centerY（谱距单位）：实测字形包围盒后按此缩放定位——
// 包围盒高度铺满 targetHeight、包围盒中心落在 centerY（staffTop 下方 s 的倍数），
// 不受系统字体度量差异影响。fallbackSize/fallbackBaseline 供无测量环境（node 探针）退回。
export const CLEF_GLYPH: Record<ClefType, { glyph: string; targetHeight: number; centerY: number; fallbackSize: number; fallbackBaseline: number }> = {
  treble: { glyph: "\u{1D11E}", targetHeight: 6.4, centerY: 2.0, fallbackSize: 7.0, fallbackBaseline: 5.35 },
  bass: { glyph: "\u{1D122}", targetHeight: 3.8, centerY: 1.9, fallbackSize: 5.7, fallbackBaseline: 4.0 },
  alto: { glyph: "\u{1D121}", targetHeight: 4.4, centerY: 2.0, fallbackSize: 6.3, fallbackBaseline: 4.85 },
};

// 调号中各升降号在五线上的自然音级位置
export const KEY_SIGNATURE_DIATONIC: Record<ClefType, { sharps: number[]; flats: number[] }> = {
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

// 全局画布边距（绝对值像素，不随 staffSpace 缩放）
export const CANVAS_PAD_TOP = 42;
export const CANVAS_PAD_BOTTOM = 42;
export const CANVAS_PAD_LEFT = 48;
export const CANVAS_PAD_RIGHT = 48;

// —— Layout 结果类型 ——

export interface LayoutNote {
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

export interface LyricLayout {
  verse: number;
  syllables: { x: number; text: string; extension: boolean; noteIndex: number }[];
  y: number; // 基线
}

export interface LayoutSystem {
  voiceIndex: number;
  voiceName: string;
  voiceClef: ClefType;
  voiceKeyOverride?: KeySignatureInfo;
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

export interface ScoreLayout {
  s: number;
  width: number;
  height: number;
  titleHeight: number;
  systems: LayoutSystem[];
  hits: NoteHit[];
  offsetX: number;
  offsetY: number;
}

// —— 辅助函数 ——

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

// 歌词统一为一条连续流：连续 w: 行依次接排绑定（parser 已保证 noteIndex 依次递增），
// 渲染时全部合并成一条歌词线——一行谱正好一行歌词，字按音符位置连续排满。
function mergeLyricStream(voice: Voice): Voice["lyrics"][number]["syllables"] {
  return (voice.lyrics ?? []).flatMap((ly) => ly.syllables);
}

// 在一个 system 内为声部的歌词计算绘制位置
// 规则：一行谱一行歌词，把当前 system 覆盖到的 syllables 按 noteIndex 排序拼成一行
function buildLyricLayouts(
  voice: Voice,
  systemNotes: LayoutNote[],
  staffTop: number,
  s: number,
): LyricLayout[] {
  if (!voice.lyrics || voice.lyrics.length === 0) return [];
  const voiceNoteIndexMap = new Map<number, number>();
  for (let i = 0; i < voice.notes.length; i++) {
    voiceNoteIndexMap.set(voice.notes[i].id, i);
  }
  const systemVoiceIndexes = new Set<number>();
  const noteXMap = new Map<number, number>();
  for (const ln of systemNotes) {
    const idx = voiceNoteIndexMap.get(ln.note.id);
    if (idx !== undefined) {
      systemVoiceIndexes.add(idx);
      noteXMap.set(idx, ln.x);
    }
  }

  const layouts: LyricLayout[] = [];
  const merged = mergeLyricStream(voice);
  const syllables = merged
    .filter((syl) => systemVoiceIndexes.has(syl.noteIndex) && noteXMap.has(syl.noteIndex))
    .map((syl) => ({
      x: noteXMap.get(syl.noteIndex)!,
      text: syl.text,
      extension: syl.extension,
      noteIndex: syl.noteIndex,
    }))
    .sort((a, b) => a.noteIndex - b.noteIndex);
  if (syllables.length > 0) {
    layouts.push({
      verse: 1,
      syllables,
      y: staffTop + 4 * s + 3.2 * s,
    });
  }
  return layouts;
}

// —— 核心：layoutSingleVoice ——

export function layoutSingleVoice(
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
    const headerW = clefW + keyW + (isFirst ? timeW : 0) + 0.5 * s;

    const notes: LayoutNote[] = [];
    const barlines: { x: number; type: BarlineType }[] = [];
    const measureStarts: { x: number; index: number }[] = [];
    let cursorX = padX + headerW;

    const scale = forceScale !== undefined
      ? Math.max(0.5, Math.min(1.7, forceScale))
      : (() => {
          const avail = contentW - headerW;
          const natural = line.reduce((sum, m) => sum + measureWidth(m), 0);
          // 两端对齐：整行按比例拉伸撑满内容宽度（与标准记谱一致）；
          // 上限防稀疏行（如末行只剩一个全音符）被拉得离谱
          const s2 = avail / Math.max(1, natural);
          return Math.max(0.5, Math.min(2.6, s2));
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

    // —— 符干方向与符杠几何 ——
    // 参考标准记谱（drawthedots 等）：符杠随音型首尾倾斜、贴紧音符组，
    // 符干长度自适应；旧实现把符杠水平压在组内最远 tip 上，
    // 高音琶音组的符杠会被吊到谱面底下一大截。
    for (const members of groupMembers.values()) {
      const diatonics = members.flatMap((item) => item.note.pitches.map((pitch) => pitch.diatonic));
      const avg = diatonics.reduce((sum, value) => sum + value, 0) / Math.max(1, diatonics.length);
      const up = avg < 34;
      members.forEach((item) => {
        item.stemUp = up;
      });

      const extremeOf = (item: LayoutNote) =>
        up ? Math.min(...item.relYs) : Math.max(...item.relYs);

      // 符杠基线：连接首尾成员的理想符干末端（3.5s），总斜度封顶 2.0s
      const x1 = members[0].x;
      const x2 = members[members.length - 1].x;
      const span = Math.max(0.001, x2 - x1);
      let y1 = extremeOf(members[0]) + (up ? -3.5 * s : 3.5 * s);
      let y2 = extremeOf(members[members.length - 1]) + (up ? -3.5 * s : 3.5 * s);
      const maxSlant = 2.0 * s;
      const slant = y2 - y1;
      if (Math.abs(slant) > maxSlant) {
        y2 = y1 + Math.sign(slant) * maxSlant;
      }

      // 约束（整体平移符杠线）：
      //   ① 每个成员符干长 ≥ 2.6s；② 符杠不穿音符头（净空 ≥ 1.2s）
      let shift = 0;
      for (const item of members) {
        const beamY = y1 + ((y2 - y1) * (item.x - x1)) / span;
        const ext = extremeOf(item);
        if (up) {
          shift = Math.min(shift, ext - 2.6 * s - beamY, ext - 1.2 * s - beamY);
        } else {
          shift = Math.max(shift, ext + 2.6 * s - beamY, ext + 1.2 * s - beamY);
        }
      }
      y1 += shift;
      y2 += shift;

      members.forEach((item) => {
        item.stemEndRel = y1 + ((y2 - y1) * (item.x - x1)) / span;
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
        item.stemUp ? item.stemEndRel - (item.flags > 0 ? 1.9 : 0.6) * s : item.stemEndRel,
      );
      maxRel = Math.max(
        maxRel,
        item.stemUp ? item.stemEndRel : item.stemEndRel + (item.flags > 0 ? 1.9 : 0.6) * s,
      );
      // 和弦符号：基线在音符头上方 1.6s，字号 1.35s → 预留 3.0s
      if (item.note.chordSymbol) minRel = Math.min(minRel, Math.min(...item.relYs) - 3.0 * s);
      if (options.showNoteNames) maxRel = Math.max(maxRel, 4 * s + 1.9 * s);
    }
    // 首行有速度标（♩=…，基线在谱顶上方 5s）——谱面位置不动，速度标相对谱顶净抬高（与和弦线拉开身位）
    const baseTop = lineIndex === 0 && voiceIndex === 0 ? 3.8 * s : 3.0 * s;
    const topExtra = Math.max(baseTop, -minRel + 1.1 * s);
    let bottomExtra = Math.max(2.0 * s, maxRel - 4 * s + 1.1 * s);

    // 预留高度按「歌词线」条数算：歌词统一为一条连续流，只占一条线
    const lyricLineCount = voice.lyrics && voice.lyrics.length > 0 ? 1 : 0;
    if (lyricLineCount > 0) {
      // 首行 5.0s 起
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
        x: item.x - 1.5 * s,
        y: topY - 1.1 * s,
        w: 3.0 * s,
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

// —— 顶层：layoutScore ——

export function layoutScore(tune: Tune, options: DrawOptions): ScoreLayout {
  const s = options.staffSpace;

  // —— 标题区高度 ——
  let titleHeight = 1.2 * s;
  if (tune.title) {
    const composerBase = 6.9 * s;
    const subtitleBase = 11.1 * s;
    const subLineH = 2.5 * s;
    titleHeight = subtitleBase + tune.subtitles.length * subLineH + 3.0 * s;
    if (tune.composer || tune.origin) {
      void composerBase;
    }
  } else if (tune.composer || tune.origin) {
    titleHeight = 6.0 * s;
  }

  const voices = tune.voices.length > 0 ? tune.voices : ([] as Voice[]);

  // —— 预计算全局 forceScale（多声部强制同密度 → 小节线垂直对齐） ——
  const width = Math.max(360, Math.round(options.width));
  const padX = Math.max(2.4 * s, 24);
  const contentW = width - padX * 2;
  const keyW = Math.abs(tune.key.accidentals) * 0.85 * s;
  const clefW = 3.1 * s;
  const timeW = 2.2 * s;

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
