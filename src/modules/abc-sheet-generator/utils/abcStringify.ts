// abcStringify: Tune 模型 → ABC 文本
// 与 abcParser 对称，用于图形化编辑后同步回编辑器文本框

import type { Tune, Voice, VoiceLyric, ScoreNote, ScorePitch, TupletInfo } from "../types";
import { dotFactor } from "./tokenizer";

const STEP_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];

function accidentalToString(acc: number): string {
  // ABC 标准记号：^ 升、_ 降、= 还原。
  // 旧实现输出 # / b，而 tokenizer 只认 ^/_/=，导致显式升降号经 roundtrip 全部丢失。
  if (acc > 0) return "^".repeat(acc);
  if (acc < 0) return "_".repeat(-acc);
  return "";
}

/** 查一个音符所在 tuplet 的 count */
function findTupletCount(note: ScoreNote, tuplets: TupletInfo[]): number {
  if (note.tupletId === null) return 0;
  const t = tuplets.find((x) => x.id === note.tupletId);
  return t ? t.count : 3;
}

/** 把时值（相对 L 的倍数）格式化成 ABC duration token；支持整数、1/q、p/q */
function formatDurationToken(d: number): string {
  if (d === 1) return "";
  const { p, q } = approxFraction(d);
  if (q === 1) return `${p}`;
  if (p === 1) return `/${q}`;
  return `${p}/${q}`;
}

/** 有理数近似：找分母 ≤ 64 的最简分数，避免输出 1.3333333333 这类长小数 */
function approxFraction(d: number): { p: number; q: number } {
  for (let q = 1; q <= 64; q++) {
    const p = d * q;
    if (Math.abs(p - Math.round(p)) < 1e-6) return { p: Math.round(p), q };
  }
  return { p: Math.round(d), q: 1 };
}

/** tempoBeat（全音符单位）→ Q: 字段的分数形式，如 0.25 → "1/4" */
function beatToFraction(beats: number): string {
  const { p, q } = approxFraction(beats);
  return `${p}/${q}`;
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

  // 连线（slur）起始： "("
  if (note.slurStart) token += "(";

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

  // 时值换算：duration 以四分音符为单位（已含附点系数），先除回 dotFactor 得到基础时值，
  // token 相对 L: defaultLength（全音符单位）；附点用 "." 后缀表达，避免附点被计入 token 后二次缩放
  // L:1/4 → defaultLength=0.25（全音符），四分音符 duration=1 → d = 1/(0.25*4) = 1 → 默认不写
  let d = note.duration / dotFactor(note.dots) / (defaultLength * 4);
  // 连音符内的音符：parser 会把 token 再乘 (inTimeOf/count)，因此写 token 时要预先除回去，
  // 让 "(3" 前缀承载缩放语义（标准 ABC 惯例）
  if (note.tupletId !== null) {
    const t = allTuplets.find((x) => x.id === note.tupletId);
    if (t && t.count > 0 && t.inTimeOf > 0) {
      d = d * (t.count / t.inTimeOf);
    }
  }
  token += formatDurationToken(d);

  // 附点
  for (let i = 0; i < note.dots; i++) token += ".";

  // 延音线（tie）
  if (note.tieToNext) token += "-";

  // 连线（slur）结束： ")"
  if (note.slurEnd) token += ")";

  return token;
}

function encodeSinglePitch(p: ScorePitch): string {
  let s = "";
  // 优先用显式记号（explicitAccidental 为 null 时用 effectiveAccidental）
  const acc = p.explicitAccidental !== null ? p.explicitAccidental : p.effectiveAccidental;
  // 显式还原号（用户主动选 ♮）：acc=0 但需要画出 "="，否则调号内的升/降音会被重新套上调号。
  if (acc === 0 && p.explicitAccidental === 0 && p.showAccidental) {
    s += "=";
  } else {
    s += accidentalToString(acc);
  }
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
  const d = note.duration / dotFactor(note.dots) / (defaultLength * 4);
  s += formatDurationToken(d);
  for (let i = 0; i < note.dots; i++) s += ".";
  return s;
}

/** 把 BarlineType 编码成 ABC 字符串（与 readBarline 的解析形式一一对应，保证往返一致） */
function barlineToString(type: string): string {
  switch (type) {
    case "single": return "|";
    case "double": return "||";
    case "final": return "|]";
    case "repeatStart": return "|[|";
    case "repeatEnd": return "|]|";
    case "repeatBoth": return ":|:";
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

/** 编码一条歌词行的音节序列（与 voiceParser 一字一音口径严格一致，保证往返稳定）：
 * - 有字无连字 → 独立 token（中文字符本身就是一个 token）
 * - 词内连字（ASCII 尾 "-"，如 "la-"）→ token 自带尾部 "-"
 * - 无字占位（text 为空，用户输入 "-"）→ 独立 "-"
 * - 标点随音节文本输出（不占位语义由解析端粘字规则还原）
 */
function encodeLyricLine(ly: VoiceLyric): string | null {
  const parts: string[] = [];
  for (const syl of ly.syllables) {
    if (!syl.text) {
      parts.push("-");
    } else if (syl.extension) {
      parts.push(`${syl.text}-`);
    } else {
      parts.push(syl.text);
    }
  }
  return parts.length > 0 ? `w:${parts.join(" ")}` : null;
}

/** 有歌词的声部：按乐句分行输出（一行 = 一个乐句），歌词行紧跟自己的乐句。
 * 乐句号来自解析端（行尾 \ 续行连接的音乐行组）；没有歌词行的乐句（前奏/间奏）单独成行、后面不跟歌词。
 */
function voiceToPhraseLines(
  voice: Voice,
  defaultLength: number,
  allTuplets: TupletInfo[],
): string[] | null {
  // 乐句号 → 小节组（保持出现顺序）
  const groups: { phraseIdx: number; measures: typeof voice.measures }[] = [];
  const byIdx = new Map<number, { phraseIdx: number; measures: typeof voice.measures }>();
  for (const m of voice.measures) {
    const p = m.phraseIdx ?? 0;
    let g = byIdx.get(p);
    if (!g) {
      g = { phraseIdx: p, measures: [] };
      byIdx.set(p, g);
      groups.push(g);
    }
    g.measures.push(m);
  }
  if (groups.length === 0) return null;

  // 歌词行按乐句归组；phraseIndex 缺失（手工构造数据）时落到第一个乐句（从头绑定的自然语义）
  const lyricsByPhrase = new Map<number, string[]>();
  for (const ly of voice.lyrics) {
    const text = encodeLyricLine(ly);
    if (!text) continue;
    const p = ly.phraseIndex ?? groups[0].phraseIdx;
    const list = lyricsByPhrase.get(p) ?? [];
    list.push(text);
    lyricsByPhrase.set(p, list);
  }

  const lines: string[] = [];
  for (const g of groups) {
    const tokens: string[] = [];
    g.measures.forEach((m, i) => {
      for (const note of m.notes) {
        tokens.push(encodeNote(note, defaultLength, allTuplets));
      }
      tokens.push(i === g.measures.length - 1 ? barlineToString(m.endBarline) : "|");
    });
    lines.push(tokens.join(" "));
    for (const lyric of lyricsByPhrase.get(g.phraseIdx) ?? []) {
      lines.push(lyric);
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

  // 默认时值：沿用 tune 实际使用的 defaultLength（全音符单位），保证与解析端一致
  const defaultLength = tune.defaultLength > 0 ? tune.defaultLength : 0.25;
  const lq = approxFraction(defaultLength);
  lines.push(`L:1/${lq.q}`);

  // 速度：tempoBeat 为全音符单位（0.25 = 四分音符），直接转分数写回 Q:
  if (tune.tempoBeat) {
    lines.push(`Q:${beatToFraction(tune.tempoBeat)}=${tune.tempo}`);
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
  const targetBeats = tune.meterNumerator || 4; // 每行按拍号分行

  for (let i = 0; i < tune.voices.length; i++) {
    const v = tune.voices[i];

    if (tune.voices.length > 1) {
      const vLine = [`V:${i + 1}`];
      if (v.name && v.name !== String(i + 1)) vLine.push(`name="${v.name}"`);
      // 只在声部谱号与全局不同（override）时输出，避免重复 clef 字段
      if (v.clef && v.clef !== tune.clef) vLine.push(`clef=${v.clef}`);
      lines.push(vLine.join(" "));
    }

    if (v.lyrics.length > 0) {
      // 有歌词：按乐句分行，歌词行紧跟自己的乐句（与解析端乐句锚定语义严格对应）
      const phraseLines = voiceToPhraseLines(v, defaultLength, tune.tuplets);
      if (phraseLines) {
        lines.push(...phraseLines);
      } else {
        const musicLines = voiceToMusicLines(v, defaultLength, targetBeats, tune.tuplets);
        lines.push(...musicLines);
      }
    } else {
      // 无歌词：按拍分行（保持原行为）
      const musicLines = voiceToMusicLines(v, defaultLength, targetBeats, tune.tuplets);
      lines.push(...musicLines);
    }

    lines.push("");
  }

  return lines.join("\n").trimEnd();
}
