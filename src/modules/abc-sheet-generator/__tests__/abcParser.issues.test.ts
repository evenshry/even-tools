import { describe, it, expect } from "vitest";
import { parseAbc } from "../utils/abcParser";

describe("parseAbc — issues 丰富字段", () => {
  it("和弦缺收尾 → error + column + measureIndex + voiceIndex", () => {
    // 故意写个没 ] 的和弦（末尾只有 |，没 ]）
    const src = "X:1\nK:C\nC [E G A B |";
    const tune = parseAbc(src);
    const bad = tune.issues.find((i) => i.message.includes("和弦"));
    expect(bad).toBeTruthy();
    expect(bad!.severity).toBe("error");
    // column 应该在缺失的 ] 附近
    expect(bad!.column).toBeGreaterThan(0);
    expect(bad!.voiceIndex).toBe(0);
    expect(bad!.measureIndex).toBe(0);
  });

  it("无法识别的字符 → warning + column + voiceIndex + measureIndex", () => {
    const src = "X:1\nK:C\nC D ξ E |";
    const tune = parseAbc(src);
    const bad = tune.issues.find((i) => i.message.includes("无法识别"));
    expect(bad).toBeTruthy();
    expect(bad!.column).toBeGreaterThan(0);
    expect(bad!.voiceIndex).toBe(0);
    expect(bad!.measureIndex).toBe(0);
  });

  it("多声部各带 issue → voiceIndex 正确区分", () => {
    const src = [
      "X:1",
      "K:C",
      "V:1",
      "C ξ E |", // voice 0 issue at column 3
      "V:2",
      "D [F A |", // voice 1 issue (和弦缺])
    ].join("\n");
    const tune = parseAbc(src);
    const charIssue = tune.issues.find((i) => i.message.includes("无法识别"));
    const chordIssue = tune.issues.find((i) => i.message.includes("和弦"));
    expect(charIssue?.voiceIndex).toBe(0);
    expect(chordIssue?.voiceIndex).toBe(1);
  });

  it("正常模板 → 零 error（仅 warning 可能）", () => {
    // 最小合法 ABC
    const src = "X:1\nT:Test\nK:C\nC D E F | G A B c |";
    const tune = parseAbc(src);
    const errors = tune.issues.filter((i) => i.severity === "error");
    expect(errors).toHaveLength(0);
    expect(tune.voices.length).toBeGreaterThan(0);
  });
});
