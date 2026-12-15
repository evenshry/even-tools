import { describe, it, expect } from "vitest";
import {
  dotFactor,
  readAccidental,
  readPitch,
  readDuration,
  readDots,
  readBarline,
  readTuplet,
} from "../utils/tokenizer";

describe("tokenizer: dotFactor", () => {
  it("无附点 = 1.0", () => expect(dotFactor(0)).toBe(1));
  it("1 附点 = 1.5", () => expect(dotFactor(1)).toBeCloseTo(1.5));
  it("2 附点 = 1.75", () => expect(dotFactor(2)).toBeCloseTo(1.75));
  it("3 附点 = 1.875", () => expect(dotFactor(3)).toBeCloseTo(1.875));
});

describe("tokenizer: readAccidental", () => {
  it("没有升降号 → null", () => {
    expect(readAccidental("C", 0)).toEqual({ accidental: null, next: 0 });
  });
  it("一个升号 → +1", () => {
    expect(readAccidental("^C", 0)).toEqual({ accidental: 1, next: 1 });
  });
  it("两个升号 → +2（封顶）", () => {
    expect(readAccidental("^^C", 0)).toEqual({ accidental: 2, next: 2 });
  });
  it("三个升号 → +2（封顶）", () => {
    expect(readAccidental("^^^C", 0)).toEqual({ accidental: 2, next: 3 });
  });
  it("一个降号 → -1", () => {
    expect(readAccidental("_C", 0)).toEqual({ accidental: -1, next: 1 });
  });
  it("两个降号 → -2", () => {
    expect(readAccidental("__C", 0)).toEqual({ accidental: -2, next: 2 });
  });
  it("三个降号 → -2（封底）", () => {
    expect(readAccidental("___C", 0)).toEqual({ accidental: -2, next: 3 });
  });
  it("自然号 → 0", () => {
    expect(readAccidental("=C", 0)).toEqual({ accidental: 0, next: 1 });
  });
  it("升+降 → 按顺序累加", () => {
    expect(readAccidental("^_C", 0)).toEqual({ accidental: 0, next: 2 });
  });
});

describe("tokenizer: readPitch", () => {
  it("C4（中央 C）→ step=0, octave=4", () => {
    expect(readPitch("C4", 0)).toEqual({
      pitch: { step: 0, octave: 4, explicitAccidental: null },
      next: 1,
    });
  });
  it("c（小写 = 高音）→ octave=5", () => {
    expect(readPitch("c", 0)).toEqual({
      pitch: { step: 0, octave: 5, explicitAccidental: null },
      next: 1,
    });
  });
  it("G,（逗号降八度）→ octave=3", () => {
    expect(readPitch("G,", 0)).toEqual({
      pitch: { step: 4, octave: 3, explicitAccidental: null },
      next: 2,
    });
  });
  it("d''（两个撇升八度）→ octave=7", () => {
    expect(readPitch("d''", 0)).toEqual({
      pitch: { step: 1, octave: 7, explicitAccidental: null },
      next: 3,
    });
  });
  it("^F#（升 F sharp）", () => {
    expect(readPitch("^F", 0)).toEqual({
      pitch: { step: 3, octave: 4, explicitAccidental: 1 },
      next: 2,
    });
  });
  it("无效字符 → null", () => {
    expect(readPitch("?", 0).pitch).toBeNull();
  });
});

describe("tokenizer: readDuration", () => {
  it("无前缀 → 1（默认）", () => {
    expect(readDuration("C", 0)).toEqual({ mult: 1, next: 0 });
  });
  it("2 → 2 倍时值", () => {
    expect(readDuration("2", 0)).toEqual({ mult: 2, next: 1 });
  });
  it("/ → 1/2", () => {
    expect(readDuration("/", 0)).toEqual({ mult: 0.5, next: 1 });
  });
  it("// → 1/4", () => {
    expect(readDuration("//", 0)).toEqual({ mult: 0.25, next: 2 });
  });
  it("3/4 → 0.75", () => {
    expect(readDuration("3/4", 0)).toEqual({ mult: 0.75, next: 3 });
  });
  it("2/ → 1.0", () => {
    expect(readDuration("2/", 0)).toEqual({ mult: 1, next: 2 });
  });
});

describe("tokenizer: readDots", () => {
  it("无附点", () => expect(readDots("C", 0)).toEqual({ dots: 0, next: 0 }));
  it("1 个附点", () => expect(readDots("..", 0)).toEqual({ dots: 2, next: 2 }));
});

describe("tokenizer: readBarline", () => {
  it("| → single", () => expect(readBarline("|", 0)?.type).toBe("single"));
  it("|| → double", () => expect(readBarline("||", 0)?.type).toBe("double"));
  it("|] → final", () => expect(readBarline("|]", 0)?.type).toBe("final"));
  it("|: → repeatStart", () => expect(readBarline("|:", 0)?.type).toBe("repeatStart"));
  it(":| → repeatEnd", () => expect(readBarline(":|", 0)?.type).toBe("repeatEnd"));
  it(":|: → repeatBoth", () => expect(readBarline(":|:", 0)?.type).toBe("repeatBoth"));
  it("无效 → null", () => expect(readBarline("C", 0)).toBeNull());
});

describe("tokenizer: readTuplet", () => {
  it("(3 → 三连音 默认 2:3", () => {
    expect(readTuplet("(3C", 0)).toEqual({ count: 3, q: 2, r: 3, next: 2 });
  });
  it("(2 → 二连音", () => {
    expect(readTuplet("(2C", 0)).toEqual({ count: 2, q: 3, r: 2, next: 2 });
  });
  it("(3:2:2 → 显式 q=r=2", () => {
    expect(readTuplet("(3:2:2C", 0)).toEqual({ count: 3, q: 2, r: 2, next: 6 });
  });
  it("非连音前缀 → null", () => {
    expect(readTuplet("C", 0)).toBeNull();
  });
});
