// 曲谱生成器类型定义

export type ClefType = "treble" | "bass" | "alto";

/** 一个声部的歌词片段，音节与音符按 1:1 或 1:N 对齐 */
export interface LyricSyllable {
  text: string; // 音节文字（可能为空字符串）
  extension: boolean; // 是否是连音延长记号 "-" 或 "_"
  noteIndex: number; // 对应 voice.notes 里的下标（按 start 位置匹配）
}

export interface VoiceLyric {
  verse: number; // 第几句歌词（w: 出现的先后顺序）
  syllables: LyricSyllable[];
  raw: string; // 原始行（调试用）
}

export interface Voice {
  name: string; // V: 字段的名称（如 "1"、"soprano"）
  shortName: string; // 简写，用于谱面左侧标注
  notes: ScoreNote[];
  measures: ScoreMeasure[];
  tuplets: TupletInfo[];
  lyrics: VoiceLyric[];
  issues: ParseIssue[];
  totalQuarters: number;
  clef?: ClefType; // 声部可单独声明谱号
  key?: KeySignatureInfo; // 声部可单独声明调号（未 override 时为 undefined，表示用全局）
}

export type BarlineType =
  | "single"
  | "double"
  | "final"
  | "repeatStart"
  | "repeatEnd"
  | "repeatBoth";

export interface KeySignatureInfo {
  name: string; // 原始写法，如 D、Dm、Bb
  tonicStep: number; // 主音级数：0=C … 6=B
  tonicAccidental: number; // 主音升降：-1 / 0 / 1
  mode: string; // major / minor / dorian …
  accidentals: number; // 正数为升号数量，负数为降号数量
  label: string; // 展示文案，如 “D 大调 · 2♯”
}

export interface ScorePitch {
  step: number; // 音级：0=C … 6=B
  octave: number; // C4 为中央 C
  diatonic: number; // octave * 7 + step，用于五线谱纵向定位
  midi: number; // 实际发声音高（已叠加调号与临时记号）
  explicitAccidental: number | null; // 谱面显式写出的升降号（含还原号）
  effectiveAccidental: number; // 生效的半音偏移
  showAccidental: boolean; // 是否需要绘制临时记号
}

export interface TupletInfo {
  id: number;
  count: number; // 连音符数量，如三连音为 3
  inTimeOf: number; // 实际占用的时值份数
  label: string;
  noteIds: number[];
}

export interface ScoreNote {
  id: number;
  isRest: boolean;
  wholeMeasureRest: boolean;
  pitches: ScorePitch[];
  duration: number; // 以四分音符为单位
  dots: number;
  start: number; // 起始位置（四分音符为单位）
  measureIndex: number;
  tieToNext: boolean;
  slurStart: boolean;
  slurEnd: boolean;
  tupletId: number | null;
  tupletIndex: number; // 在 tuplet 内的下标（0 = 第一个音，编码时加 (3 前缀）
  chordSymbol: string;
}

export interface ScoreMeasure {
  index: number;
  start: number;
  beats: number;
  notes: ScoreNote[];
  startBarline: BarlineType;
  endBarline: BarlineType;
}

export interface ParseIssue {
  line: number;
  /** 1-based column in the source line, 解析器能定位到字节列时会填充 */
  column?: number;
  /** 关联的声部 index（abcParser 合并时注入） */
  voiceIndex?: number;
  /** 关联的声部内 measure index（解析器不确定时为 null） */
  measureIndex?: number | null;
  message: string;
  severity: "error" | "warning";
}

export interface Tune {
  // —— 全局头信息（所有声部共享）——
  title: string;
  subtitles: string[];
  composer: string;
  origin: string;
  meterNumerator: number;
  meterDenominator: number;
  meterLabel: string;
  defaultLength: number;
  tempo: number;
  tempoBeat: number;
  key: KeySignatureInfo;
  clef: ClefType;
  issues: ParseIssue[];
  // —— 声部列表（至少一个）——
  voices: Voice[];
  // —— 便捷字段：主声部（兼容旧 API，voices[0] 的快照）——
  measures: ScoreMeasure[];
  notes: ScoreNote[];
  tuplets: TupletInfo[];
  totalQuarters: number;
}

// 渲染设置
export interface RenderSettings {
  staffSpace: number; // 五线谱线间距（像素）
  pageWidth: number; // 谱面逻辑宽度
  showNoteNames: boolean;
  showMeasureNumbers: boolean;
  darkPaper: boolean;
  exportScale: number;
}
