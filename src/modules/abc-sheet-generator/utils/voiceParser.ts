// voiceParser.ts —— 单个声部块解析
// parseSingleVoice(block, ctx)：把一个 VoiceBlock 解析成 Voice，含内部所有闭包 + parseMusic + parseLyrics
import type {
  BarlineType,
  ClefType,
  KeySignatureInfo,
  LyricSyllable,
  ParseIssue,
  ScoreMeasure,
  ScoreNote,
  ScorePitch,
  TupletInfo,
  Voice,
  VoiceLyric,
} from "@/modules/abc-sheet-generator/types";
import {
  STEP_SEMITONE,
  detectClefInKey,
  keyAccidentalForStep,
  parseKeySignature,
} from "./keySignature";
import type { VoiceBlock } from "./splitter";
import type { ParseContext } from "./headerParser";
import { MAX_ISSUES } from "./headerParser";
import {
  type RawPitchData,
  dotFactor,
  readBarline,
  readDots,
  readDuration,
  readPitch,
  readTuplet,
} from "./tokenizer";

interface PendingTuplet {
  count: number;
  q: number;
  r: number;
  remaining: number;
  id: number;
}

// —— 歌词一字一音 ——
// 用户口径：一个字对应一个音符，无字的音符用 "-" 占位。
// 含 CJK 的 token 按字拆开（"-" 每个占一个无字音符位）；
// 纯 ASCII token（英文音节如 "la-"）保持整体，尾部 "-" 为词内连字。
const CJK_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;
// 歌词标点：句读符号不占音符位，紧跟该句最后一个字（绑定层把它粘到前一个有字音节）
const LYRIC_PUNCT_RE = /[，。、！？；：…—～·“”‘’《》（）【】,.;:!?'"]/;

export { CJK_RE, splitLyricUnits, isLyricPunct, splitTrailingPunct };

/** 判定一个拆分单元是否为纯标点（不占音符位） */
function isLyricPunct(unit: string): boolean {
  if (!unit) return false;
  for (const ch of unit) {
    if (!LYRIC_PUNCT_RE.test(ch)) return false;
  }
  return true;
}

/** 把音节文本拆成「字本体 + 尾部标点」：渲染时字本体居中对齐音符，标点挂在右侧 */
function splitTrailingPunct(text: string): { base: string; punct: string } {
  let end = text.length;
  while (end > 0 && LYRIC_PUNCT_RE.test(text[end - 1])) end--;
  return { base: text.slice(0, end), punct: text.slice(end) };
}

function splitLyricUnits(tok: string): string[] {
  if (!tok) return [];
  if (!CJK_RE.test(tok)) return [tok];
  const units: string[] = [];
  let buf = "";
  for (const ch of tok) {
    // 标点独立成单元（绑定层粘字），不混进 ASCII buf——否则"晶，"会被当成一个音节
    if (ch === "-" || ch === "_" || CJK_RE.test(ch) || LYRIC_PUNCT_RE.test(ch)) {
      if (buf) {
        units.push(buf);
        buf = "";
      }
      units.push(ch);
    } else {
      buf += ch;
    }
  }
  if (buf) units.push(buf);
  return units;
}

/** 解析单个声部块，返回 Voice */
export function parseSingleVoice(
  block: VoiceBlock,
  ctx: ParseContext,
): Voice {
  const issues: ParseIssue[] = [];
  const addIssue = (
    lineNo: number,
    message: string,
    severity: ParseIssue["severity"] = "error",
    column?: number,
    measureIndex?: number | null,
  ) => {
    if (issues.length >= MAX_ISSUES) return;
    const issue: ParseIssue = { line: lineNo, message, severity };
    if (column != null) issue.column = column;
    if (measureIndex != null) issue.measureIndex = measureIndex;
    issues.push(issue);
  };

  // 拷贝全局头上下文，允许声部 override
  let localDefaultLength = ctx.defaultLength;
  let localExplicitLength = ctx.explicitLength;
  let localMeterNumerator = ctx.meterNumerator;
  let localMeterDenominator = ctx.meterDenominator;
  let localMeterIsNone = ctx.meterIsNone;
  let localKey: KeySignatureInfo = ctx.key;
  let localClef: ClefType = ctx.clef;

  // V: 行上的 clef 属性覆盖（优先级低于块内 K: 行的 clef 检测）
  const vClef = block.voiceAttrs?.clef;
  if (vClef === "treble" || vClef === "bass" || vClef === "alto") {
    localClef = vClef;
  }

  let warnedLyrics = false;
  let hasLocalKeyOverride = false;

  // 处理声部头信息 override（K/M/L/Q）
  for (const hl of block.headerLines) {
    switch (hl.field) {
      case "K": {
        localKey = parseKeySignature(hl.value);
        hasLocalKeyOverride = true;
        const detected = detectClefInKey(hl.value);
        if (detected) localClef = detected;
        break;
      }
      case "M": {
        const value = hl.value;
        if (value === "C") {
          localMeterNumerator = 4;
          localMeterDenominator = 4;
          localMeterIsNone = false;
        } else if (value === "C|") {
          localMeterNumerator = 2;
          localMeterDenominator = 2;
          localMeterIsNone = false;
        } else if (/^none$/i.test(value)) {
          localMeterIsNone = true;
        } else {
          const matched = /^(\d+)\s*\/\s*(\d+)$/.exec(value);
          if (matched) {
            localMeterNumerator = Number(matched[1]);
            localMeterDenominator = Number(matched[2]);
          }
        }
        if (!localExplicitLength) {
          const ratio = localMeterNumerator / localMeterDenominator;
          localDefaultLength = ratio >= 0.75 ? 1 / 8 : 1 / 16;
        }
        break;
      }
      case "L": {
        const matched = /^(\d+)\s*\/\s*(\d+)$/.exec(hl.value);
        if (matched) {
          localDefaultLength = Number(matched[1]) / Number(matched[2]);
          localExplicitLength = true;
        }
        break;
      }
      case "Q": {
        addIssue(hl.lineNo, "声部级速度标记（Q:）暂忽略，使用全局速度", "warning");
        break;
      }
      default:
        break;
    }
  }

  // 局部状态
  const notes: ScoreNote[] = [];
  const measures: ScoreMeasure[] = [];
  const tuplets: TupletInfo[] = [];
  let cursor = 0;
  let nextNoteId = 1;
  let nextTupletId = 1;
  let pendingTuplet: PendingTuplet | null = null;
  let pendingTupletNoteIds: number[] = [];
  let pendingSlurStart = false;
  let pendingChordSymbol = "";
  const warnedChars = new Set<string>();

  const measureBeats = (): number =>
    localMeterIsNone ? 4 : (localMeterNumerator * 4) / localMeterDenominator;

  const makeMeasure = (index: number, start: number, startBarline: BarlineType): ScoreMeasure => ({
    index,
    start,
    beats: measureBeats(),
    notes: [],
    startBarline,
    endBarline: "single",
  });

  let current = makeMeasure(0, 0, "single");

  const closeMeasure = (endBarline: BarlineType, nextStartBarline: BarlineType = "single") => {
    if (current.notes.length > 0) {
      current.endBarline = endBarline;
      measures.push(current);
      current = makeMeasure(measures.length, cursor, nextStartBarline);
    } else {
      current.startBarline = nextStartBarline;
    }
  };

  const tupletMultiplier = (): number => (pendingTuplet ? pendingTuplet.q / pendingTuplet.r : 1);

  const registerTupletNote = (note: ScoreNote) => {
    if (!pendingTuplet) return;
    const currentTuplet = pendingTuplet;
    note.tupletId = currentTuplet.id;
    note.tupletIndex = pendingTupletNoteIds.length;
    pendingTupletNoteIds.push(note.id);
    currentTuplet.remaining -= 1;
    if (currentTuplet.remaining <= 0) {
      const record = tuplets.find((item) => item.id === currentTuplet.id);
      if (record) record.noteIds = [...pendingTupletNoteIds];
      pendingTuplet = null;
      pendingTupletNoteIds = [];
    }
  };

  const buildNote = (raws: RawPitchData[], rawDuration: number, dots: number): ScoreNote => {
    let duration = rawDuration;
    if (!Number.isFinite(duration) || duration <= 0) duration = localDefaultLength * 4;
    const pitches: ScorePitch[] = raws.map((raw) => ({
      step: raw.step,
      octave: raw.octave,
      diatonic: raw.octave * 7 + raw.step,
      midi: 0,
      explicitAccidental: raw.explicitAccidental,
      effectiveAccidental: 0,
      showAccidental: false,
    }));
    const note: ScoreNote = {
      id: nextNoteId++,
      isRest: false,
      wholeMeasureRest: false,
      pitches,
      duration,
      dots,
      start: cursor,
      measureIndex: current.index,
      tieToNext: false,
      slurStart: pendingSlurStart,
      slurEnd: false,
      tupletId: null,
      tupletIndex: 0,
      chordSymbol: pendingChordSymbol,
    };
    pendingSlurStart = false;
    pendingChordSymbol = "";
    registerTupletNote(note);
    current.notes.push(note);
    notes.push(note);
    cursor += duration;
    return note;
  };

  const buildRest = (duration: number, dots: number, whole: boolean): ScoreNote => {
    const note: ScoreNote = {
      id: nextNoteId++,
      isRest: true,
      wholeMeasureRest: whole,
      pitches: [],
      duration,
      dots,
      start: cursor,
      measureIndex: current.index,
      tieToNext: false,
      slurStart: false,
      slurEnd: false,
      tupletId: null,
      tupletIndex: 0,
      chordSymbol: "",
    };
    pendingSlurStart = false;
    pendingChordSymbol = "";
    current.notes.push(note);
    notes.push(note);
    cursor += duration;
    return note;
  };

  const parseMusic = (line: string, lineNo: number) => {
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === "%") break;
      if (ch === " " || ch === "\t") {
        i++;
        continue;
      }
      if (ch === "\\") {
        i++;
        continue;
      }

      if (ch === "|" || ch === ":") {
        const bar = readBarline(line, i);
        if (bar) {
          if (bar.type === "repeatStart") closeMeasure("single", "repeatStart");
          else if (bar.type === "repeatBoth") closeMeasure("repeatEnd", "repeatStart");
          else closeMeasure(bar.type, "single");
          i = bar.next;
          continue;
        }
      }

      if (ch === "[") {
        if (line[i + 1] === "|") {
          closeMeasure("double", "single");
          i += 2;
          continue;
        }
        if (/\d/.test(line[i + 1] ?? "")) {
          let j = i + 1;
          while (/[\d.,\-]/.test(line[j] ?? "")) j++;
          addIssue(lineNo, "暂不支持第一/第二结尾标记，已忽略", "warning", i + 1, current.index);
          i = j;
          continue;
        }
        let j = i + 1;
        const raws: RawPitchData[] = [];
        while (j < line.length && line[j] !== "]") {
          if (/\s/.test(line[j])) {
            j++;
            continue;
          }
          const pitch = readPitch(line, j);
          if (!pitch.pitch) {
            j++;
            continue;
          }
          raws.push(pitch.pitch);
          j = pitch.next;
        }
        if (line[j] === "]") j++;
        else addIssue(lineNo, "和弦缺少收尾的 ]", "error", j + 1, current.index);
        const duration = readDuration(line, j);
        j = duration.next;
        const dots = readDots(line, j);
        j = dots.next;
        if (raws.length > 0) {
          buildNote(
            raws,
            duration.mult * localDefaultLength * 4 * dotFactor(dots.dots) * tupletMultiplier(),
            dots.dots,
          );
        }
        i = j;
        continue;
      }

      if (ch === "(") {
        const tuplet = readTuplet(line, i);
        if (tuplet) {
          const record: TupletInfo = {
            id: nextTupletId++,
            count: tuplet.count,
            // 连音符"实际占用"的时值份数是 q（如三连音为 2），缩放系数 = q/r
            inTimeOf: tuplet.q,
            label: String(tuplet.count),
            noteIds: [],
          };
          tuplets.push(record);
          pendingTuplet = {
            count: tuplet.count,
            q: tuplet.q,
            r: tuplet.r,
            remaining: tuplet.count,
            id: record.id,
          };
          pendingTupletNoteIds = [];
          i = tuplet.next;
          continue;
        }
        pendingSlurStart = true;
        i++;
        continue;
      }

      if (ch === ")") {
        const last = notes[notes.length - 1];
        if (last) last.slurEnd = true;
        i++;
        continue;
      }

      if (ch === "-") {
        const last = notes[notes.length - 1];
        if (last) last.tieToNext = true;
        i++;
        continue;
      }

      if (ch === "{") {
        const end = line.indexOf("}", i);
        addIssue(lineNo, "已忽略倚音（grace note）", "warning", i + 1, current.index);
        i = end < 0 ? line.length : end + 1;
        continue;
      }

      if (ch === '"') {
        const end = line.indexOf('"', i + 1);
        if (end > 0) {
          pendingChordSymbol = line
            .slice(i + 1, end)
            .replace(/^[\^_<>@]+/, "")
            .trim();
          i = end + 1;
        } else {
          i++;
        }
        continue;
      }

      if (ch === "!" || ch === "+") {
        const end = line.indexOf(ch, i + 1);
        i = end < 0 ? line.length : end + 1;
        continue;
      }

      if (ch === "~") {
        i++;
        continue;
      }

      if (ch === "z" || ch === "Z" || ch === "x") {
        const whole = ch === "Z";
        let j = i + 1;
        const duration = readDuration(line, j);
        j = duration.next;
        const dots = readDots(line, j);
        j = dots.next;
        const value = whole
          ? Math.max(0.25, measureBeats() - (cursor - current.start))
          : duration.mult * localDefaultLength * 4 * dotFactor(dots.dots) * tupletMultiplier();
        buildRest(value, dots.dots, whole);
        i = j;
        continue;
      }

      // 单音：字母开头，或显式升降号（^ _ =）开头。
      // 旧判定只看 [A-Ga-g]，导致 ^C / _B / =C 的记号字符被当成"无法识别"跳过，
      // 升降号全部丢失（和弦分支因从当前位置直接 readPitch 不受影响）。
      if (/[A-Ga-g^_=]/.test(ch)) {
        const pitch = readPitch(line, i);
        if (!pitch.pitch) {
          i++;
          continue;
        }
        let j = pitch.next;
        const duration = readDuration(line, j);
        j = duration.next;
        const dots = readDots(line, j);
        j = dots.next;
        while (line[j] === ">" || line[j] === "<") j++;
        buildNote(
          [pitch.pitch],
          duration.mult * localDefaultLength * 4 * dotFactor(dots.dots) * tupletMultiplier(),
          dots.dots,
        );
        i = j;
        continue;
      }

      if (!warnedChars.has(ch)) {
        warnedChars.add(ch);
        addIssue(lineNo, `无法识别的字符「${ch}」`, "warning", i + 1, current.index);
      }
      i++;
    }
  };

  // —— 逐行解析声部的音乐 ——
  // 乐句号来自 splitter：行尾 \ 续行连接的音乐行同属一句；小节打上 phraseIdx 供歌词锚定与回写。
  const phraseStartNote = new Map<number, number>(); // 乐句号 → 该句第一个音符的全局下标
  for (const line of block.musicLines) {
    const trimmed = line.text.trim();
    const headerMatch = /^([A-Za-z]):/.exec(trimmed);
    if (headerMatch) {
      addIssue(line.lineNo, `意外的头部字段 ${headerMatch[1]}:（音乐行开头），已忽略`, "warning");
      continue;
    }
    // 行尾 \ 是续行记号（乐句边界信息已由 splitter 记录），不参与音符解析
    const musicText = line.text.replace(/\s*\\\s*$/, "");
    const measureStart = measures.length;
    const noteStart = notes.length;
    parseMusic(musicText, line.lineNo);
    for (let mi = measureStart; mi < measures.length; mi++) {
      measures[mi].phraseIdx = line.phraseIdx;
    }
    if (notes.length > noteStart && !phraseStartNote.has(line.phraseIdx)) {
      phraseStartNote.set(line.phraseIdx, noteStart);
    }
  }

  if (current.notes.length > 0) {
    current.endBarline = "final";
    measures.push(current);
  }
  // 循环外收尾的最后一个小节属于最后一个乐句
  if (measures.length > 0 && measures[measures.length - 1].phraseIdx === undefined) {
    const lastLine = block.musicLines[block.musicLines.length - 1];
    measures[measures.length - 1].phraseIdx = lastLine?.phraseIdx ?? 0;
  }

  if (measures.length === 0) {
    addIssue(block.musicLines[0]?.lineNo ?? 1, "声部没有可渲染的音符", "warning");
  }

  // 二次遍历：按调号与同小节内的临时记号推算实际音高
  for (const measure of measures) {
    const state = new Map<string, number>();
    for (const note of measure.notes) {
      if (note.isRest) continue;
      for (const pitch of note.pitches) {
        const keyValue = keyAccidentalForStep(localKey, pitch.step);
        const stateKey = `${pitch.step}:${pitch.octave}`;
        const base = state.has(stateKey) ? (state.get(stateKey) as number) : keyValue;
        let effective = base;
        let show = false;
        if (pitch.explicitAccidental !== null) {
          effective = pitch.explicitAccidental;
          state.set(stateKey, effective);
          show = true;
        } else if (base !== keyValue) {
          show = true;
        }
        pitch.effectiveAccidental = effective;
        pitch.showAccidental = show;
        pitch.midi = (pitch.octave + 1) * 12 + STEP_SEMITONE[pitch.step] + effective;
      }
    }
  }

  // —— 处理歌词 ——
  const lyrics: VoiceLyric[] = [];
  // 绑定模型：歌词行锚定其上方乐句（splitter 给出的 phraseIdx），从该乐句第一个音符绑起；
  // 同一乐句的连续歌词行在句内依次接排。上方没有乐句/乐句无音符的歌词行整行忽略并告警——
  // 前奏、间奏等纯音乐乐句后面没有歌词行，自然不渲染歌词。
  const phraseCursors = new Map<number, number>(); // 乐句号 → 下一个待绑音符下标（句内接排）
  // 待粘标点：出现在句首/占位符之后、还没有字可跟的标点，暂存到下一个有字音节上
  let pendingPunct = "";
  for (let verseIdx = 0; verseIdx < block.lyricLines.length; verseIdx++) {
    const lyricLine = block.lyricLines[verseIdx];
    const text = lyricLine.text;
    const phrase = lyricLine.phraseIdx;
    const phraseStart = phraseStartNote.get(phrase);
    if (phraseStart === undefined) {
      addIssue(
        lyricLine.lineNo,
        "歌词行上方没有可绑定的乐句（歌词行在音乐之前，或该乐句没有音符），已忽略",
        "warning",
      );
      continue;
    }
    let lyricNoteCursor = phraseCursors.get(phrase) ?? phraseStart;
    const syllables: LyricSyllable[] = [];
    const tokens = text.split(/\s+/).filter((tok) => tok.length > 0);
    // 防御：歌词行误挂的小节线记号（|] :| || 等）不是音节，跳过。
    // 真实歌词不会是纯 |][ : 标点；不跳过会多占一个音符位触发"音节数超过音符数"截断。
    const musicTokens = tokens.filter((tok) => !/^[|:\][\s.]+$/.test(tok));

    const nextNonRestIdx = (fromIdx: number): number => {
      for (let idx = fromIdx; idx < notes.length; idx++) {
        if (!notes[idx].isRest && notes[idx].pitches.length > 0) return idx;
      }
      return -1;
    };

    for (const tok of musicTokens) {
      for (const unit of splitLyricUnits(tok)) {
        // 标点：不占音符位，紧跟该句最后一个字；句首无字可粘则暂存，粘给下一个字
        if (isLyricPunct(unit)) {
          const lastTextSyl = [...syllables].reverse().find((s) => s.text);
          if (lastTextSyl) {
            lastTextSyl.text += unit;
          } else {
            pendingPunct += unit;
          }
          continue;
        }
        const targetIdx = nextNonRestIdx(lyricNoteCursor);
        if (targetIdx < 0) {
          if (!warnedLyrics) {
            addIssue(lyricLine.lineNo, "歌词音节数超过可用音符数，已截断", "warning");
            warnedLyrics = true;
          }
          break;
        }
        if (unit === "-" || unit === "_") {
          // 无字音符占位：绑定一个音符但不显示文字（渲染端画延音横线）
          syllables.push({ text: "", extension: true, noteIndex: targetIdx });
        } else if (CJK_RE.test(unit)) {
          syllables.push({ text: pendingPunct + unit, extension: false, noteIndex: targetIdx });
          pendingPunct = "";
        } else {
          // 纯 ASCII 音节：尾部 "-" 表示词内连字（hyphenation）
          syllables.push({
            text: pendingPunct + unit.replace(/-+$/, ""),
            extension: /-+$/.test(unit),
            noteIndex: targetIdx,
          });
          pendingPunct = "";
        }
        lyricNoteCursor = targetIdx + 1;
        phraseCursors.set(phrase, lyricNoteCursor);
      }
    }

    if (syllables.length > 0) {
      lyrics.push({
        verse: verseIdx + 1,
        syllables,
        raw: text,
        phraseIndex: phrase,
      });
    }
  }

  const voice: Voice = {
    name: block.voiceName,
    shortName: block.voiceShort,
    notes,
    measures,
    tuplets,
    lyrics,
    issues,
    totalQuarters: cursor,
    clef: localClef,
    key: hasLocalKeyOverride ? localKey : undefined,
  };

  return voice;
}
