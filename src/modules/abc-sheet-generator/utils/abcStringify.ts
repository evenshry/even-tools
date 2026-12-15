// abcStringify: Tune 模型 → ABC 文本
// 与 abcParser 对称，用于图形化编辑后同步回编辑器文本框

import type { Tune, Voice, ScoreNote, ScorePitch, TupletInfo } from "../types";

const STEP_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];

function accidentalToString(acc: number): string {
  if (acc > 0) return "#".repeat(acc);
  if (acc < 0) return "b".repeat(-acc);
  return "";
}

/** 查一个音符所在 tuplet 的 count */
function findTupletCount(note: ScoreNote, tuplets: TupletInfo[]): number {
  if (note.tupletId === null) return 0;
  const t = tuplets.find((x) => x.id === note.tupletId);
  return t ? t.count : 3;
}

/** 把一个 ScoreNote 编码成 ABC token 字符串 */
function encodeNote(
  note: ScoreNote,
  defaultLength: number,
  allTuplets: TupletInfo[],
): string {
  if (note.isRest) {
    return encodeRest(note, defaultLength);
  }

  let token = "";

  // 三连音前缀：只有 tuplet 内第一个音（tupletIndex === 0）加 "(3" 前缀
  if (note.tupletId !== null && note.tupletIndex === 0) {
    const cnt = findTupletCount(note, allTuplets);
    token += `(${cnt}`;
  }

  // 文字和弦："C" 前缀
  if (note.chordSymbol) {
    token += `"${note.chordSymbol}" `;
  }

  // 多音和弦：方括号
  const isChord = note.pitches.length > 1;
  if (isChord) token += "[";

  for (const pitch of note.pitches) {
    token += encodeSinglePitch(pitch);
  }

  if (isChord) token += "]";

  // 时值换算：duration 以四分音符为单位，ABC duration 字符串是相对 L: defaultLength 的倍数
  const d = note.duration / defaultLength;
  if (d === 1) {
    // 默认时值不写
  } else if (d < 1) {
    token += `/${Math.max(1, Math.round(1 / d))}`;
  } else if (Number.isInteger(d)) {
    token += `${d}`;
  } else {
    token += `${d}`;
  }

  // 附点
  for (let i = 0; i < note.dots; i++) token += ".";

  // 延音线 / 连音线（首音和尾音标记）
  if (note.tieToNext) token += "-";

  return token;
}

function encodeSinglePitch(p: ScorePitch): string {
  let s = "";
  // 优先用显式记号（explicitAccidental 为 null 时用 effectiveAccidental）
  const acc = p.explicitAccidental !== null ? p.explicitAccidental : p.effectiveAccidental;
  s += accidentalToString(acc);
  s += STEP_LETTERS[p.step];
  // 八度：C4 = 中央 C = ABC 中音 c，C5 = c'，C3 = C,
  if (p.octave >= 5) {
    s += "'".repeat(p.octave - 4);
  } else if (p.octave <= 3) {
    s += ",".repeat(4 - p.octave);
  }
  return s;
}

function encodeRest(note: ScoreNote, defaultLength: number): string {
  let s = "z";
  const d = note.duration / defaultLength;
  if (d !== 1) {
    if (d < 1) s += `/${Math.max(1, Math.round(1 / d))}`;
    else if (Number.isInteger(d)) s += `${d}`;
    else s += `${d}`;
  }
  for (let i = 0; i < note.dots; i++) s += ".";
  return s;
}

/** 把 BarlineType 编码成 ABC 字符串 */
function barlineToString(type: string): string {
  switch (type) {
    case "single": return "|";
    case "double": return "||";
    case "final": return "|]";
    case "repeatStart": return "|[|";
    case "repeatEnd": return "|]|";
    case "repeatBoth": return "||";
    default: return "|";
  }
}

/** 给一个声部按小节分行，每行 targetBeats 拍 */
function voiceToMusicLines(
  voice: Voice,
  defaultLength: number,
  targetBeats: number,
  allTuplets: TupletInfo[],
): string[] {
  const lines: string[] = [];
  let currentTokens: string[] = [];
  let currentBeats = 0;

  for (const m of voice.measures) {
    const measureTokens: string[] = [];
    for (const note of m.notes) {
      measureTokens.push(encodeNote(note, defaultLength, allTuplets));
    }

    currentTokens.push(...measureTokens);
    currentBeats += m.beats;

    const shouldBreak =
      m.endBarline === "final" ||
      m.endBarline === "double" ||
      (currentBeats >= targetBeats && m.endBarline !== "single" && currentTokens.length > 0);

    if (shouldBreak) {
      currentTokens.push(barlineToString(m.endBarline));
      lines.push(currentTokens.join(" "));
      currentTokens = [];
      currentBeats = 0;
    } else {
      currentTokens.push("|");
    }
  }

  if (currentTokens.length > 0) {
    lines.push(currentTokens.join(" "));
  }

  return lines;
}

/** 编码歌词：w: 音节行，每个 verse 一行 */
function voiceToLyricLines(voice: Voice): string[] {
  const lines: string[] = [];
  for (const ly of voice.lyrics) {
    const parts: string[] = [];
    for (const syl of ly.syllables) {
      if (syl.extension) {
        // melisma：给上一个音节加 "-" 后缀
        const last = parts.length > 0 ? parts[parts.length - 1] : "";
        parts[parts.length - 1] = last + "-";
      } else {
        parts.push(syl.text);
      }
    }
    if (parts.length > 0) {
      lines.push(`w:${parts.join(" ")}`);
    }
  }
  return lines;
}

/** 主入口：Tune → ABC 文本 */
export function abcStringify(tune: Tune): string {
  const lines: string[] = [];

  // Header
  lines.push("X:1");
  if (tune.title) lines.push(`T:${tune.title}`);
  for (const sub of tune.subtitles) {
    // 跳过已经作为主标题的 subtitle
    if (sub !== tune.title) lines.push(`T:${sub}`);
  }
  if (tune.composer) lines.push(`C:${tune.composer}`);
  if (tune.origin) lines.push(`O:${tune.origin}`);

  // 拍号
  if (!tune.meterLabel.toLowerCase().includes("none")) {
    lines.push(`M:${tune.meterNumerator}/${tune.meterDenominator}`);
  }

  // 默认时值（统一 L:1/4 基准）
  lines.push("L:1/4");

  // 速度
  if (tune.tempoBeat) {
    const beatMap: Record<number, string> = { 0.25: "1/1", 0.5: "1/2", 1: "1/4", 2: "1/8" };
    const beatStr = beatMap[tune.tempoBeat] ?? "1/4";
    lines.push(`Q:${beatStr}=${tune.tempo}`);
  } else {
    lines.push(`Q:1/4=${tune.tempo}`);
  }

  // 调号 + 全局谱号
  let kLine = `K:${tune.key.name}`;
  if (tune.clef && tune.clef !== "treble") {
    kLine += ` clef=${tune.clef}`;
  }
  lines.push(kLine);

  lines.push("");

  // 声部
  const defaultLength = 0.25; // L:1/4 → duration 1.0 (quarter)
  const targetBeats = tune.meterNumerator || 4; // 每行按拍号分行

  for (let i = 0; i < tune.voices.length; i++) {
    const v = tune.voices[i];

    if (tune.voices.length > 1) {
      const vLine = [`V:${v.name || String(i + 1)}`];
      if (v.clef) vLine.push(`clef=${v.clef}`);
      lines.push(vLine.join(" "));
    }

    const musicLines = voiceToMusicLines(v, defaultLength, targetBeats, tune.tuplets);
    const lyricLines = voiceToLyricLines(v);

    // 交替输出：按行索引对应（第 N 行谱配第 N 行歌词）
    const maxLen = Math.max(musicLines.length, lyricLines.length);
    for (let j = 0; j < maxLen; j++) {
      if (musicLines[j]) lines.push(musicLines[j]);
      if (lyricLines[j]) lines.push(lyricLines[j]);
    }

    lines.push("");
  }

  return lines.join("\n").trimEnd();
}
