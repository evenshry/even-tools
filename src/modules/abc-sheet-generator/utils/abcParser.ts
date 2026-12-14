// ABC 记谱法解析器：把文本转换为可绘制的曲谱数据（多声部 + 歌词）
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
  Tune,
  Voice,
  VoiceLyric,
} from "@/modules/abc-sheet-generator/types";
import {
  STEP_SEMITONE,
  detectClefInKey,
  keyAccidentalForStep,
  parseKeySignature,
} from "@/modules/abc-sheet-generator/utils/keySignature";

const MAX_ISSUES = 30;

interface RawPitchData {
  step: number;
  octave: number;
  explicitAccidental: number | null;
}

interface PendingTuplet {
  count: number;
  q: number;
  r: number;
  remaining: number;
  id: number;
}

// 声部块：切分原始 source 后每一块的内容
interface VoiceBlock {
  headerLines: { field: string; value: string; lineNo: number }[];
  musicLines: { text: string; lineNo: number }[];
  lyricLines: { text: string; lineNo: number }[];
  voiceName: string;
  voiceShort: string;
}

// 传给 parseSingleVoice 的共享上下文（全局头信息）
interface ParseContext {
  defaultLength: number;
  explicitLength: boolean;
  meterNumerator: number;
  meterDenominator: number;
  meterIsNone: boolean;
  meterLabel: string;
  tempo: number;
  tempoBeat: number;
  key: KeySignatureInfo;
  clef: ClefType;
}

const LETTER_STEP: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

function dotFactor(dots: number): number {
  return 2 - Math.pow(0.5, dots);
}

function readAccidental(line: string, start: number): { accidental: number | null; next: number } {
  let i = start;
  if (line[i] === "=") return { accidental: 0, next: i + 1 };
  let value = 0;
  let found = false;
  while (line[i] === "^") {
    value += 1;
    found = true;
    i++;
  }
  while (line[i] === "_") {
    value -= 1;
    found = true;
    i++;
  }
  if (!found) return { accidental: null, next: start };
  return { accidental: Math.max(-2, Math.min(2, value)), next: i };
}

function readPitch(line: string, start: number): { pitch: RawPitchData | null; next: number } {
  const acc = readAccidental(line, start);
  let i = acc.next;
  const letter = line[i];
  if (!letter) return { pitch: null, next: start };
  const upper = letter.toUpperCase();
  const step = LETTER_STEP[upper];
  if (step === undefined) return { pitch: null, next: start };
  let octave = letter === upper ? 4 : 5;
  i++;
  while (i < line.length && (line[i] === "," || line[i] === "'")) {
    if (line[i] === ",") octave--;
    else octave++;
    i++;
  }
  return { pitch: { step, octave, explicitAccidental: acc.accidental }, next: i };
}

function readDuration(line: string, start: number): { mult: number; next: number } {
  let i = start;
  if (line[i] === "/") {
    i++;
    let den = "";
    while (/\d/.test(line[i] ?? "")) {
      den += line[i];
      i++;
    }
    if (den) return { mult: 1 / Number(den), next: i };
    let count = 1;
    while (line[i] === "/") {
      count++;
      i++;
    }
    return { mult: 1 / Math.pow(2, count), next: i };
  }
  if (!/\d/.test(line[i] ?? "")) return { mult: 1, next: start };
  let numStr = "";
  while (/\d/.test(line[i] ?? "")) {
    numStr += line[i];
    i++;
  }
  let num = Number(numStr);
  if (line[i] === "/") {
    i++;
    let denStr = "";
    while (/\d/.test(line[i] ?? "")) {
      denStr += line[i];
      i++;
    }
    num = denStr ? num / Number(denStr) : num / 2;
  }
  return { mult: num, next: i };
}

function readDots(line: string, start: number): { dots: number; next: number } {
  let i = start;
  let dots = 0;
  while (line[i] === ".") {
    dots++;
    i++;
  }
  return { dots, next: i };
}

function readBarline(line: string, start: number): { type: BarlineType; next: number } | null {
  const two = line.slice(start, start + 2);
  if (two === "|:") return { type: "repeatStart", next: start + 2 };
  if (two === "||") return { type: "double", next: start + 2 };
  if (two === "|]") return { type: "final", next: start + 2 };
  if (two === ":|") {
    const three = line.slice(start, start + 3);
    if (three === ":|:") return { type: "repeatBoth", next: start + 3 };
    return { type: "repeatEnd", next: start + 2 };
  }
  if (two === "::") return { type: "repeatBoth", next: start + 2 };
  if (line[start] === "|") return { type: "single", next: start + 1 };
  if (line[start] === ":") return { type: "single", next: start + 1 };
  return null;
}

function readTuplet(line: string, start: number): { count: number; q: number; r: number; next: number } | null {
  let i = start + 1;
  if (!/\d/.test(line[i] ?? "")) return null;
  let countStr = "";
  while (/\d/.test(line[i] ?? "")) {
    countStr += line[i];
    i++;
  }
  const count = Number(countStr);
  let q = 0;
  let r = 0;
  if (line[i] === ":") {
    i++;
    let qStr = "";
    let rStr = "";
    while (/\d/.test(line[i] ?? "")) {
      qStr += line[i];
      i++;
    }
    if (line[i] === ":") {
      i++;
      while (/\d/.test(line[i] ?? "")) {
        rStr += line[i];
        i++;
      }
    }
    q = Number(qStr) || 0;
    r = Number(rStr) || 0;
  }
  if (!q || !r) {
    if (count === 2) [q, r] = [3, 2];
    else if (count === 4) [q, r] = [3, 4];
    else if (count === 6) [q, r] = [2, 6];
    else if (count === 8) [q, r] = [3, 8];
    else [q, r] = [2, count || 3];
  }
  return { count, q, r, next: i };
}

// 切分 source 为声部块 + 全局头信息
function splitVoiceBlocks(source: string): {
  globalHeader: { field: string; value: string; lineNo: number }[];
  blocks: VoiceBlock[];
} {
  const globalHeader: { field: string; value: string; lineNo: number }[] = [];
  const blocks: VoiceBlock[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");

  let currentBlock: VoiceBlock | null = null;
  let seenVoice = false;

  for (let rawIdx = 0; rawIdx < lines.length; rawIdx++) {
    const lineNo = rawIdx + 1;
    const rawLine = lines[rawIdx];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("%")) continue;

    const headerMatch = /^([A-Za-z]):([\s\S]*)$/.exec(trimmed);

    if (headerMatch) {
      const field = headerMatch[1].toUpperCase();
      const value = headerMatch[2].trim();

      if (field === "V") {
        // 新声部开始——先 flush 当前块
        if (currentBlock) blocks.push(currentBlock);
        seenVoice = true;
        currentBlock = {
          headerLines: [],
          musicLines: [],
          lyricLines: [],
          voiceName: value || String(blocks.length + 1),
          voiceShort: (value || String(blocks.length + 1)).slice(0, 6),
        };
        continue;
      }

      if (field === "W" || field === "w") {
        // 必须归属到一个声部块
        if (!seenVoice) {
          // 全局 w: 也需要一个块来承接，创建默认块
          currentBlock = currentBlock ?? {
            headerLines: [],
            musicLines: [],
            lyricLines: [],
            voiceName: "1",
            voiceShort: "1",
          };
          blocks.push(currentBlock);
          seenVoice = true;
        }
        if (currentBlock) {
          currentBlock.lyricLines.push({ text: value, lineNo });
        }
        continue;
      }

      // 其他头信息：没见过 V: 则进全局，否则进当前块
      if (!seenVoice) {
        globalHeader.push({ field, value, lineNo });
      } else if (currentBlock) {
        currentBlock.headerLines.push({ field, value, lineNo });
      }
      continue;
    }

    // 音乐行
    if (!seenVoice) {
      // 没有任何 V: 声明——整行都是默认声部的内容，创建默认块
      currentBlock = {
        headerLines: [],
        musicLines: [],
        lyricLines: [],
        voiceName: "",
        voiceShort: "",
      };
      seenVoice = true;
      blocks.push(currentBlock);
    } else if (!currentBlock) {
      // 理论上不会发生，safety
      currentBlock = {
        headerLines: [],
        musicLines: [],
        lyricLines: [],
        voiceName: "",
        voiceShort: "",
      };
      blocks.push(currentBlock);
    }
    currentBlock.musicLines.push({ text: rawLine, lineNo });
  }

  if (currentBlock && !blocks.includes(currentBlock)) blocks.push(currentBlock);

  // 如果完全没 V:，给默认声部填个名字
  if (blocks.length === 1 && !blocks[0].voiceName) {
    blocks[0].voiceName = "1";
    blocks[0].voiceShort = "1";
  }

  return { globalHeader, blocks };
}

// 解析单个声部块，返回 Voice
function parseSingleVoice(
  block: VoiceBlock,
  ctx: ParseContext,
): Voice {
  const issues: ParseIssue[] = [];
  const addIssue = (lineNo: number, message: string, severity: ParseIssue["severity"] = "error") => {
    if (issues.length >= MAX_ISSUES) return;
    issues.push({ line: lineNo, message, severity });
  };

  // 拷贝全局头上下文，允许声部 override
  let localDefaultLength = ctx.defaultLength;
  let localExplicitLength = ctx.explicitLength;
  let localMeterNumerator = ctx.meterNumerator;
  let localMeterDenominator = ctx.meterDenominator;
  let localMeterIsNone = ctx.meterIsNone;
  let localKey: KeySignatureInfo = ctx.key;
  let localClef: ClefType = ctx.clef;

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
        // 声部级速度标记暂只记 issue，速度仍以全局为准
        addIssue(hl.lineNo, "声部级速度标记（Q:）暂忽略，使用全局速度", "warning");
        break;
      }
      default:
        // 其他头信息（T/C/O 等）在声部块里忽略，它们只在全局有效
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

  const measureBeats = (): number => (localMeterIsNone ? 4 : (localMeterNumerator * 4) / localMeterDenominator);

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
          addIssue(lineNo, "暂不支持第一/第二结尾标记，已忽略", "warning");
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
        else addIssue(lineNo, "和弦缺少收尾的 ]");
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
            inTimeOf: tuplet.r,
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
        addIssue(lineNo, "已忽略倚音（grace note）", "warning");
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

      if (/[A-Ga-g]/.test(ch)) {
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
        addIssue(lineNo, `无法识别的字符「${ch}」`, "warning");
      }
      i++;
    }
  };

  // —— 逐行解析声部的音乐 ——
  for (const line of block.musicLines) {
    // 防御：如果音乐行意外以头信息开头（理论上 splitVoiceBlocks 已经收走），跳过
    const trimmed = line.text.trim();
    const headerMatch = /^([A-Za-z]):/.exec(trimmed);
    if (headerMatch) {
      addIssue(line.lineNo, `意外的头部字段 ${headerMatch[1]}:（音乐行开头），已忽略`, "warning");
      continue;
    }
    parseMusic(line.text, line.lineNo);
  }

  if (current.notes.length > 0) {
    current.endBarline = "final";
    measures.push(current);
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
  let lyricNoteCursor = 0; // 在所有 verse 之间共享，依次往后绑定
  for (let verseIdx = 0; verseIdx < block.lyricLines.length; verseIdx++) {
    const lyricLine = block.lyricLines[verseIdx];
    const text = lyricLine.text;
    // 按空白和特殊 token 切分音节
    const syllables: LyricSyllable[] = [];
    // 先按空格切词
    const tokens = text.split(/\s+/).filter((tok) => tok.length > 0);

    // 找到第一个非休止符的 note index
    const nextNonRestIdx = (fromIdx: number): number => {
      for (let idx = fromIdx; idx < notes.length; idx++) {
        if (!notes[idx].isRest && notes[idx].pitches.length > 0) return idx;
      }
      return -1;
    };

    for (const tok of tokens) {
      if (tok === "-") {
        // 延长记号，绑定到上一个音节的同一音符
        if (syllables.length > 0) {
          syllables[syllables.length - 1].extension = true;
        }
        continue;
      }
      if (tok === "_") {
        // 延长：表示本音节延续多个音符（melisma）
        if (syllables.length > 0) {
          syllables[syllables.length - 1].extension = true;
        }
        continue;
      }
      // 正常音节
      const targetIdx = nextNonRestIdx(lyricNoteCursor);
      if (targetIdx < 0) {
        // 没有更多音符了，丢弃
        if (!warnedLyrics) {
          addIssue(lyricLine.lineNo, "歌词音节数超过可用音符数，已截断", "warning");
          warnedLyrics = true;
        }
        break;
      }
      syllables.push({
        text: tok.replace(/-/g, "").replace(/_/g, ""),
        extension: tok.endsWith("-") || tok.endsWith("_"),
        noteIndex: targetIdx,
      });
      lyricNoteCursor = targetIdx + 1;
    }

    if (syllables.length > 0) {
      lyrics.push({
        verse: verseIdx + 1,
        syllables,
        raw: text,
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

// 主解析入口
export function parseAbc(source: string): Tune {
  const issues: ParseIssue[] = [];
  const addGlobalIssue = (line: number, message: string, severity: ParseIssue["severity"] = "error") => {
    if (issues.length >= MAX_ISSUES) return;
    issues.push({ line, message, severity });
  };

  let title = "";
  const subtitles: string[] = [];
  let composer = "";
  let origin = "";
  let meterNumerator = 4;
  let meterDenominator = 4;
  let meterLabel = "4/4";
  let meterIsNone = false;
  let explicitLength = false;
  let defaultLength = 1 / 8;
  let tempo = 120;
  let tempoBeat = 0.25;
  let key = parseKeySignature("C");
  let clef: ClefType = "treble";
  let hasX = false;
  let hasK = false;
  let warnedNoKey = false;

  const meterDefaultLength = (): number =>
    meterNumerator / meterDenominator >= 0.75 ? 1 / 8 : 1 / 16;

  const parseTempo = (value: string, lineNo: number) => {
    const matched = /(\d+)\s*\/\s*(\d+)\s*=\s*(\d+)/.exec(value);
    if (matched) {
      tempoBeat = Number(matched[1]) / Number(matched[2]);
      tempo = Number(matched[3]);
      return;
    }
    const bpm = /(\d+)/.exec(value);
    if (bpm) {
      tempo = Number(bpm[1]);
      return;
    }
    addGlobalIssue(lineNo, `无法识别的速度标记「${value}」`, "warning");
  };

  // 1. 切分声部
  const { globalHeader, blocks } = splitVoiceBlocks(source);

  // 2. 处理全局头信息
  for (const h of globalHeader) {
    switch (h.field) {
      case "X":
        hasX = true;
        break;
      case "T":
        if (!title) title = h.value;
        else if (h.value) subtitles.push(h.value);
        break;
      case "C":
        composer = h.value;
        break;
      case "O":
        origin = h.value;
        break;
      case "M": {
        const value = h.value;
        if (value === "C") {
          meterNumerator = 4;
          meterDenominator = 4;
          meterLabel = "C";
        } else if (value === "C|") {
          meterNumerator = 2;
          meterDenominator = 2;
          meterLabel = "C|";
        } else if (/^none$/i.test(value)) {
          meterIsNone = true;
          meterLabel = "none";
        } else {
          const matched = /^(\d+)\s*\/\s*(\d+)$/.exec(value);
          if (matched) {
            meterNumerator = Number(matched[1]);
            meterDenominator = Number(matched[2]);
            meterLabel = `${meterNumerator}/${meterDenominator}`;
          } else {
            addGlobalIssue(h.lineNo, `无法识别的拍号「${value}」`, "warning");
          }
        }
        if (!explicitLength) defaultLength = meterDefaultLength();
        break;
      }
      case "L": {
        const matched = /^(\d+)\s*\/\s*(\d+)$/.exec(h.value);
        if (matched) {
          defaultLength = Number(matched[1]) / Number(matched[2]);
          explicitLength = true;
        } else {
          addGlobalIssue(h.lineNo, `无法识别的默认音符时值「${h.value}」`, "warning");
        }
        break;
      }
      case "Q":
        parseTempo(h.value, h.lineNo);
        break;
      case "K":
        key = parseKeySignature(h.value);
        clef = detectClefInKey(h.value) ?? clef;
        hasK = true;
        break;
      case "w":
      case "W":
        // 全局歌词（没有 V: 的 w:）：暂时忽略，让它归属到第一个声部块
        if (blocks[0]) {
          blocks[0].lyricLines.push({ text: h.value, lineNo: h.lineNo });
        }
        break;
      case "V":
        // 理论上 splitVoiceBlocks 会处理，这里不会出现
        break;
      case "N":
      case "R":
      case "S":
      case "Z":
      case "H":
      case "B":
      case "D":
      case "F":
      case "G":
      case "I":
      case "U":
        break;
      default:
        addGlobalIssue(h.lineNo, `未知的头部字段 ${h.field}:，已忽略`, "warning");
    }
  }

  if (!hasK && !warnedNoKey) {
    warnedNoKey = true;
    addGlobalIssue(1, "缺少 K: 调号，已按 C 大调解析", "warning");
  }

  if (!hasX) addGlobalIssue(1, "缺少 X: 序号行（ABC 规范要求首行）", "warning");

  // 3. 构建共享上下文
  const ctx: ParseContext = {
    defaultLength,
    explicitLength,
    meterNumerator,
    meterDenominator,
    meterIsNone,
    meterLabel,
    tempo,
    tempoBeat,
    key,
    clef,
  };

  // 4. 逐块解析声部
  const voices: Voice[] = [];
  for (const block of blocks) {
    const v = parseSingleVoice(block, ctx);
    voices.push(v);
    issues.push(...v.issues);
  }

  // 4.1 给每个声部的 id 加全局偏移，确保 flatten 后不冲突
  {
    let noteIdOffset = 0;
    let tupletIdOffset = 0;
    for (const voice of voices) {
      // 记录 voice 内部 note id → 全局 id 的映射
      const idMap = new Map<number, number>();
      for (const note of voice.notes) {
        const oldId = note.id;
        const newId = oldId + noteIdOffset;
        idMap.set(oldId, newId);
        note.id = newId;
      }
      // tuplet id + noteIds 重映射
      for (const tuplet of voice.tuplets) {
        tuplet.id += tupletIdOffset;
        tuplet.noteIds = tuplet.noteIds.map((nid) => idMap.get(nid) ?? nid);
      }
      noteIdOffset = voices.reduce(
        (max, v) => Math.max(max, ...v.notes.map((n) => n.id), 0),
        0,
      );
      tupletIdOffset = voices.reduce(
        (max, v) => Math.max(max, ...v.tuplets.map((t) => t.id), 0),
        0,
      );
    }
  }

  // 5. 汇总到 Tune 顶层（兼容旧 API）
  const allNotes: ScoreNote[] = voices.flatMap((v) => v.notes);
  const allMeasures: ScoreMeasure[] = voices.flatMap((v) => v.measures);
  const allTuplets: TupletInfo[] = voices.flatMap((v) => v.tuplets);
  const totalQuarters = Math.max(...voices.map((v) => v.totalQuarters), 0);

  return {
    title,
    subtitles,
    composer,
    origin,
    meterNumerator,
    meterDenominator,
    meterLabel,
    defaultLength,
    tempo,
    tempoBeat,
    key,
    clef,
    issues,
    voices,
    measures: allMeasures,
    notes: allNotes,
    tuplets: allTuplets,
    totalQuarters,
  };
}
