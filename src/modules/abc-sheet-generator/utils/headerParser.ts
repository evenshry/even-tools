// headerParser.ts —— 全局 ABC 头信息解析
// 把 splitVoiceBlocks 产出的 globalHeader 解析成 Tune 头字段 + 传给各声部的 ParseContext
import type {
  ClefType,
  KeySignatureInfo,
  ParseIssue,
} from "@/modules/abc-sheet-generator/types";
import { detectClefInKey, parseKeySignature } from "./keySignature";

/** 全局头信息解析结果 */
export interface TuneHeader {
  title: string;
  subtitles: string[];
  composer: string;
  origin: string;
  meterNumerator: number;
  meterDenominator: number;
  meterLabel: string;
  meterIsNone: boolean;
  defaultLength: number;
  explicitLength: boolean;
  tempo: number;
  tempoBeat: number;
  key: KeySignatureInfo;
  clef: ClefType;
}

/** 传给 parseSingleVoice 的共享上下文（全局头信息快照） */
export interface ParseContext {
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

export const MAX_ISSUES = 30;

function makeIssue(
  line: number,
  message: string,
  severity: ParseIssue["severity"] = "error",
  column?: number,
): ParseIssue {
  const issue: ParseIssue = { line, message, severity };
  if (column != null) issue.column = column;
  return issue;
}

/** 处理 Q: 速度标记，解析 "1/4=120" 或纯 BPM "120" 两种格式 */
function parseTempo(
  value: string,
  lineNo: number,
  issues: ParseIssue[],
): { tempo: number; tempoBeat: number } {
  const matched = /(\d+)\s*\/\s*(\d+)\s*=\s*(\d+)/.exec(value);
  if (matched) {
    return {
      tempoBeat: Number(matched[1]) / Number(matched[2]),
      tempo: Number(matched[3]),
    };
  }
  const bpm = /(\d+)/.exec(value);
  if (bpm) {
    return { tempo: Number(bpm[1]), tempoBeat: 0.25 };
  }
  issues.push(makeIssue(lineNo, `无法识别的速度标记「${value}」`, "warning"));
  return { tempo: 120, tempoBeat: 0.25 };
}

/** 给定拍号计算默认音符时值：4/4 用 1/8，2/4 用 1/16 */
function meterDefaultLength(meterNumerator: number, meterDenominator: number): number {
  return meterNumerator / meterDenominator >= 0.75 ? 1 / 8 : 1 / 16;
}

/** 主入口：解析 globalHeader 数组 → TuneHeader + ParseContext + issues */
export function parseGlobalHeader(
  globalHeader: { field: string; value: string; lineNo: number }[],
): { header: TuneHeader; ctx: ParseContext; issues: ParseIssue[] } {
  const issues: ParseIssue[] = [];
  const addIssue = (line: number, msg: string, severity: ParseIssue["severity"] = "error") => {
    if (issues.length >= MAX_ISSUES) return;
    issues.push(makeIssue(line, msg, severity));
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
  let key: KeySignatureInfo = parseKeySignature("C");
  let clef: ClefType = "treble";
  let hasX = false;
  let hasK = false;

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
            addIssue(h.lineNo, `无法识别的拍号「${value}」`, "warning");
          }
        }
        if (!explicitLength)
          defaultLength = meterDefaultLength(meterNumerator, meterDenominator);
        break;
      }
      case "L": {
        const matched = /^(\d+)\s*\/\s*(\d+)$/.exec(h.value);
        if (matched) {
          defaultLength = Number(matched[1]) / Number(matched[2]);
          explicitLength = true;
        } else {
          addIssue(h.lineNo, `无法识别的默认音符时值「${h.value}」`, "warning");
        }
        break;
      }
      case "Q": {
        const t = parseTempo(h.value, h.lineNo, issues);
        tempo = t.tempo;
        tempoBeat = t.tempoBeat;
        break;
      }
      case "K":
        key = parseKeySignature(h.value);
        clef = detectClefInKey(h.value) ?? clef;
        hasK = true;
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
        addIssue(h.lineNo, `未知的头部字段 ${h.field}:，已忽略`, "warning");
    }
  }

  if (!hasK) addIssue(1, "缺少 K: 调号，已按 C 大调解析", "warning");
  if (!hasX) addIssue(1, "缺少 X: 序号行（ABC 规范要求首行）", "warning");

  const header: TuneHeader = {
    title,
    subtitles,
    composer,
    origin,
    meterNumerator,
    meterDenominator,
    meterLabel,
    meterIsNone,
    defaultLength,
    explicitLength,
    tempo,
    tempoBeat,
    key,
    clef,
  };

  const ctx: ParseContext = { ...header };

  return { header, ctx, issues };
}
