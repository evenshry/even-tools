import { describe, it, expect } from "vitest";
import { parseGlobalHeader } from "../utils/headerParser";

describe("parseGlobalHeader", () => {
  it("最小有效头（只有 X 和 K）", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "K", value: "C", lineNo: 2 },
    ];
    const { header, ctx, issues } = parseGlobalHeader(gh);
    expect(header.key.name).toBe("C");
    expect(header.meterLabel).toBe("4/4"); // 默认
    expect(header.clef).toBe("treble"); // 默认
    expect(header.tempo).toBe(120); // 默认
    expect(ctx).toBeDefined();
    expect(issues).toHaveLength(0);
  });

  it("标题 + 副标题", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "T", value: "小星星", lineNo: 2 },
      { field: "T", value: "A second line", lineNo: 3 },
      { field: "K", value: "C", lineNo: 4 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.title).toBe("小星星");
    expect(header.subtitles).toEqual(["A second line"]);
  });

  it("作者 + 来源", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "C", value: "莫扎特", lineNo: 2 },
      { field: "O", value: "奥地利", lineNo: 3 },
      { field: "K", value: "C", lineNo: 4 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.composer).toBe("莫扎特");
    expect(header.origin).toBe("奥地利");
  });

  it("拍号 C（common time）", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "M", value: "C", lineNo: 2 },
      { field: "K", value: "C", lineNo: 3 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.meterNumerator).toBe(4);
    expect(header.meterDenominator).toBe(4);
    expect(header.meterLabel).toBe("C");
  });

  it("拍号 C|（cut time）", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "M", value: "C|", lineNo: 2 },
      { field: "K", value: "C", lineNo: 3 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.meterNumerator).toBe(2);
    expect(header.meterDenominator).toBe(2);
    expect(header.meterLabel).toBe("C|");
  });

  it("拍号 none", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "M", value: "none", lineNo: 2 },
      { field: "K", value: "C", lineNo: 3 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.meterIsNone).toBe(true);
    expect(header.meterLabel.toLowerCase()).toBe("none");
  });

  it("3/4 拍", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "M", value: "3/4", lineNo: 2 },
      { field: "K", value: "C", lineNo: 3 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.meterNumerator).toBe(3);
    expect(header.meterDenominator).toBe(4);
  });

  it("L: 覆盖默认时值", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "L", value: "1/4", lineNo: 2 },
      { field: "M", value: "4/4", lineNo: 3 },
      { field: "K", value: "C", lineNo: 4 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.defaultLength).toBe(0.25);
    expect(header.explicitLength).toBe(true);
  });

  it("速度 Q: 1/4=120", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "Q", value: "1/4=120", lineNo: 2 },
      { field: "K", value: "C", lineNo: 3 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.tempo).toBe(120);
    expect(header.tempoBeat).toBe(0.25);
  });

  it("速度 Q: 60（纯 BPM）", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "Q", value: "60", lineNo: 2 },
      { field: "K", value: "C", lineNo: 3 },
    ];
    const { header, issues } = parseGlobalHeader(gh);
    expect(header.tempo).toBe(60);
    // 纯数字不算 warning
    expect(issues.filter((i) => i.severity === "warning")).toHaveLength(0);
  });

  it("K: D 大调 → 2 个升号，treble", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "K", value: "D", lineNo: 2 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.key.name).toBe("D");
    expect(header.key.accidentals).toBe(2);
    expect(header.clef).toBe("treble");
  });

  it("K: F# dorian → dorian 模式", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "K", value: "F# dorian", lineNo: 2 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.key.mode).toBe("dorian");
  });

  it("K: C clef=bass → bass clef", () => {
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "K", value: "C clef=bass", lineNo: 2 },
    ];
    const { header } = parseGlobalHeader(gh);
    expect(header.clef).toBe("bass");
  });

  it("缺 K: → warning", () => {
    const gh = [{ field: "X", value: "1", lineNo: 1 }];
    const { issues } = parseGlobalHeader(gh);
    expect(issues.some((i) => i.message.includes("缺少 K:"))).toBe(true);
  });

  it("缺 X: → warning", () => {
    const gh = [{ field: "K", value: "C", lineNo: 1 }];
    const { issues } = parseGlobalHeader(gh);
    expect(issues.some((i) => i.message.includes("缺少 X:"))).toBe(true);
  });

  it("未知头字段 → warning", () => {
    // P 不在 switch case 里，会走 default
    const gh = [
      { field: "X", value: "1", lineNo: 1 },
      { field: "K", value: "C", lineNo: 2 },
      { field: "P", value: "foo", lineNo: 3 },
    ];
    const { issues } = parseGlobalHeader(gh);
    expect(issues.some((i) => i.message.includes("P:"))).toBe(true);
  });
});
