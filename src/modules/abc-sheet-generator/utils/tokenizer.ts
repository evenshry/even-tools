// tokenizer.ts —— ABC 记谱法词法分析器
// 纯函数，从字符流中读取各种 ABC token（音高/时值/附点/小节线/连音符）
import type { BarlineType } from "@/modules/abc-sheet-generator/types";

export interface RawPitchData {
  step: number;
  octave: number;
  explicitAccidental: number | null;
}

const LETTER_STEP: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

export function dotFactor(dots: number): number {
  return 2 - Math.pow(0.5, dots);
}

/** 读升降号：^=sharp _=flat ==natural，最多 2 级 */
export function readAccidental(
  line: string,
  start: number,
): { accidental: number | null; next: number } {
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

/** 读音高：accidental + letter + octave marks */
export function readPitch(line: string, start: number): { pitch: RawPitchData | null; next: number } {
  const acc = readAccidental(line, start);
  let i = acc.next;
  const letter = line[i];
  if (!letter) return { pitch: null, next: start };
  const upper = letter.toUpperCase();
  const step = LETTER_STEP[upper];
  if (step === undefined) return { pitch: null, next: start };
  // 大写 = 中音 C4，小写 = 高音 c5；逗号降八度，撇升八度
  let octave = letter === upper ? 4 : 5;
  i++;
  while (i < line.length && (line[i] === "," || line[i] === "'")) {
    if (line[i] === ",") octave--;
    else octave++;
    i++;
  }
  return { pitch: { step, octave, explicitAccidental: acc.accidental }, next: i };
}

/** 读时值倍率：数字或 / 分数形式，相对 L: defaultLength 基准 */
export function readDuration(line: string, start: number): { mult: number; next: number } {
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

/** 读附点：连续的 '.' */
export function readDots(line: string, start: number): { dots: number; next: number } {
  let i = start;
  let dots = 0;
  while (line[i] === ".") {
    dots++;
    i++;
  }
  return { dots, next: i };
}

/** 读小节线：| || |] |] | |: :| :|: :: |[| */
export function readBarline(line: string, start: number): { type: BarlineType; next: number } | null {
  // 先匹配三字符形式，避免 "|]|" 被 "|]" 抢先截断成 final
  const three = line.slice(start, start + 3);
  if (three === ":|:") return { type: "repeatBoth", next: start + 3 };
  if (three === "|]|") return { type: "repeatEnd", next: start + 3 };
  if (three === "|[|") return { type: "repeatStart", next: start + 3 };
  const two = line.slice(start, start + 2);
  if (two === "|:") return { type: "repeatStart", next: start + 2 };
  if (two === "||") return { type: "double", next: start + 2 };
  if (two === "|]") return { type: "final", next: start + 2 };
  if (two === ":|") return { type: "repeatEnd", next: start + 2 };
  if (two === "::") return { type: "repeatBoth", next: start + 2 };
  if (line[start] === "|") return { type: "single", next: start + 1 };
  if (line[start] === ":") return { type: "single", next: start + 1 };
  return null;
}

/** 读连音符：(3 或 (3:2 或 (3:2:3，q/r 表示实际时值/表面时值 */
export function readTuplet(
  line: string,
  start: number,
): { count: number; q: number; r: number; next: number } | null {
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
