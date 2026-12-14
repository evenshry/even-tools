// 调号 / 音名理论基础工具
import type { ClefType, KeySignatureInfo } from "@/modules/abc-sheet-generator/types";

export const STEP_SEMITONE = [0, 2, 4, 5, 7, 9, 11];
export const STEP_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
// 升号顺序：F C G D A E B
export const SHARP_ORDER_STEPS = [3, 0, 4, 1, 5, 2, 6];
// 降号顺序：B E A D G C F
export const FLAT_ORDER_STEPS = [6, 2, 5, 1, 4, 0, 3];

// 各调式的“关系大调”半音偏移
const MODE_OFFSET: Record<string, number> = {
  major: 0,
  ionian: 0,
  dorian: -2,
  phrygian: -4,
  lydian: -5,
  mixolydian: -7,
  minor: 3,
  aeolian: 3,
  locrian: 1,
};

const MODE_LABEL: Record<string, string> = {
  major: "大调",
  ionian: "伊奥尼亚",
  dorian: "多利亚",
  phrygian: "弗里几亚",
  lydian: "利底亚",
  mixolydian: "混合利底亚",
  minor: "小调",
  aeolian: "爱奥利亚",
  locrian: "洛克里亚",
};

const MODE_ALIASES: Record<string, string> = {
  m: "minor",
  min: "minor",
  minor: "minor",
  aeolian: "minor",
  maj: "major",
  major: "major",
  ionian: "major",
  dorian: "dorian",
  phrygian: "phrygian",
  lydian: "lydian",
  mixolydian: "mixolydian",
  locrian: "locrian",
};

const DEFAULT_KEY: KeySignatureInfo = {
  name: "C",
  tonicStep: 0,
  tonicAccidental: 0,
  mode: "major",
  accidentals: 0,
  label: "C 大调 · 无升降号",
};

// 解析 K: 字段，例如 D、Dm、Bb、F# dorian
export function parseKeySignature(raw: string): KeySignatureInfo {
  const trimmed = raw.trim();
  if (!trimmed || /^none$/i.test(trimmed)) return { ...DEFAULT_KEY };

  const tokens = trimmed.split(/\s+/);
  const core = tokens[0];
  const extra = tokens.slice(1).join(" ").toLowerCase();

  const matched = /^([A-Ga-g])([#b]?)(.*)$/.exec(core);
  if (!matched) return { ...DEFAULT_KEY };

  const letter = matched[1].toUpperCase();
  const tonicStep = STEP_NAMES.indexOf(letter);
  const tonicAccidental = matched[2] === "#" ? 1 : matched[2] === "b" ? -1 : 0;

  const suffix = matched[3].toLowerCase();
  let mode = "major";
  const candidates = [suffix, extra].filter(Boolean);
  outer: for (const item of candidates) {
    for (const [alias, full] of Object.entries(MODE_ALIASES)) {
      const re = new RegExp(`(^|[\\s:])${alias}([\\s:]|$)`);
      if (re.test(item)) {
        mode = full;
        break outer;
      }
    }
  }

  const tonicPc = (STEP_SEMITONE[tonicStep] + tonicAccidental + 12) % 12;
  // offset 为相对关系大调在主音之上的半音数，mode 表里 minor 用 +3
  const majorPc = (tonicPc + (MODE_OFFSET[mode] ?? 0) + 12) % 12;

  const majorCountTable: Record<number, number> = {
    0: 0,
    2: 2,
    4: 4,
    5: -1,
    7: 1,
    9: 3,
    11: 5,
    3: -3,
    8: -4,
    10: -2,
  };

  // 关系大调落在 C#/Db 或 F#/Gb 时，按主音拼写选择升降更少的记法
  const spelling = tonicAccidental !== 0 ? tonicAccidental : 0;
  let accidentals: number;
  if (majorPc === 1) accidentals = spelling < 0 ? -5 : 7;
  else if (majorPc === 6) accidentals = spelling < 0 ? -6 : 6;
  else accidentals = majorCountTable[majorPc] ?? 0;

  const rootName = letter + (tonicAccidental > 0 ? "#" : tonicAccidental < 0 ? "b" : "");
  const accidentalText =
    accidentals === 0 ? "无升降号" : `${Math.abs(accidentals)}${accidentals > 0 ? "♯" : "♭"}`;

  return {
    name: core,
    tonicStep,
    tonicAccidental,
    mode,
    accidentals,
    label: `${rootName} ${MODE_LABEL[mode] ?? "大调"} · ${accidentalText}`,
  };
}

// 查询某个音级在当前调号下的默认升降
export function keyAccidentalForStep(key: KeySignatureInfo, step: number): number {
  if (!key.accidentals) return 0;
  const order = key.accidentals > 0 ? SHARP_ORDER_STEPS : FLAT_ORDER_STEPS;
  const index = order.indexOf(step);
  if (index < 0 || index >= Math.abs(key.accidentals)) return 0;
  return key.accidentals > 0 ? 1 : -1;
}

// 从 K: 字段中读取谱号参数（clef=bass / alto / treble）
export function detectClefInKey(raw: string): ClefType | null {
  const matched = /clef\s*=\s*(treble|bass|alto|tenor)/i.exec(raw);
  if (!matched) return null;
  const value = matched[1].toLowerCase();
  if (value === "tenor") return "alto";
  return value as ClefType;
}

// 生成音名（用于谱面上的音名标注）
export function pitchName(step: number, octave: number, accidental: number): string {
  const suffix = accidental > 0 ? "♯".repeat(accidental) : accidental < 0 ? "♭".repeat(-accidental) : "";
  return `${STEP_NAMES[step]}${suffix}${octave}`;
}

// 频率换算（A4 = 440Hz）
export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
