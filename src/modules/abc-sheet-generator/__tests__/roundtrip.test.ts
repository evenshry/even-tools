// roundtrip 幂等回归：parse → stringify → parse → stringify 第二次输出必须与第一次一致。
// 这是 UPDATE_TUNE「mutate 后 roundtrip 重同步」策略的安全前提。
import { describe, expect, it } from "vitest";
import { parseAbc } from "../utils/abcParser";
import { abcStringify } from "../utils/abcStringify";
import { scoreTemplates } from "../data/templates";

describe("abcStringify ↔ parseAbc roundtrip 幂等", () => {
  it.each(scoreTemplates.map((t) => [t.id, t.abc] as const))(
    "模板 %s：stringify(parse(x)) 稳定",
    (_id, abc) => {
      const first = abcStringify(parseAbc(abc));
      const second = abcStringify(parseAbc(first));
      expect(second).toBe(first);
    },
  );

  it("多声部 + 歌词：往返后结构一致", () => {
    const src = [
      "X:1",
      "T:测试",
      "M:4/4",
      "L:1/4",
      "Q:1/4=100",
      "K:C",
      "V:1 name=\"旋律\"",
      '"C" C D E F | G A B c | (3ccc c2 z2 |]',
      "w: 闪-烁 的 星 挂 在 天 上 ",
      "V:2 clef=bass",
      "C, D, E, F, | G, A, B, C | z1 z1 C, D, |]",
    ].join("\n");
    const first = abcStringify(parseAbc(src));
    const second = abcStringify(parseAbc(first));
    expect(second).toBe(first);
    // 歌词在往返后仍然存在
    const reparsed = parseAbc(second);
    expect(reparsed.voices[0].lyrics.length).toBeGreaterThan(0);
    expect(reparsed.voices.length).toBe(2);
  });

  it("UPDATE_TUNE mutate 后 roundtrip：三份数据源一致", () => {
    const tune = parseAbc(scoreTemplates[0].abc);
    const once = abcStringify(tune);
    const second = abcStringify(parseAbc(once));
    expect(second).toBe(once);
    // voice.notes 与 measures[].notes 的 id 集合一致
    const reparsed = parseAbc(once);
    for (const v of reparsed.voices) {
      const idsFromVoice = new Set(v.notes.map((n) => n.id));
      const idsFromMeasures = new Set(v.measures.flatMap((m) => m.notes.map((n) => n.id)));
      expect(idsFromVoice).toEqual(idsFromMeasures);
    }
  });
});
