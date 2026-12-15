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
  /** 绑定的乐句号：歌词行锚定其上方乐句（用 \ 续行连接的音乐行组），乐句内接排绑定 */
  phraseIndex?: number;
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
  /** 所属乐句号（源文本中用 \ 续行连接的音乐行组）；歌词按乐句锚定 */
  phraseIdx?: number;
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

/**
 * 谱面点击定位：从 ScoreCanvas 一路传到浮动工具的插入锚点。
 * 只传 clientX/Y 只能把工具窗口挪过去，插入位置仍停在末尾 —— 必须把音乐位置一起传下来。
 */
export interface ScoreCursor {
  voiceIndex: number;
  measureIndex: number;
  /** 命中的音符 id；-1 表示点在空白处 */
  noteId: number;
  /** 插入点在该小节的第几个音符之后（点音符=音符后，点空白=小节末） */
  noteIndex: number;
  /** 递增序号：同一位置重复点击也要让工具重新认领定位 */
  seq: number;
}

/**
 * 当前选中的音符（属性面板 / 方向键导航 / 选中高亮共用）。
 * noteId 是主键（渲染器按 id 高亮），位置三元组用于方向键导航与面板定位。
 * tune 每次 UPDATE_TUNE 都会 roundtrip，插入/删除音符后 id 会重排，
 * 所以 AbcSheetGenerator 在 tune 变化时校验 id：仍在则按新位置刷新三元组，不在则清空选中。
 */
export interface SelectedNote {
  noteId: number;
  voiceIndex: number;
  measureIndex: number;
  /** 该音符在小节 notes 数组内的下标 */
  noteIndex: number;
}
