// 歌词一字一音口径专项测试（用户口径：一个字对应一个音符，无字音符用 - 占位）
import { describe, expect, it } from "vitest";
import { parseAbc } from "../utils/abcParser";
import { abcStringify } from "../utils/abcStringify";
import { layoutScore } from "../utils/renderer/layout";
import { scoreTemplates } from "../data/templates";

const SRC = [
  "X:1",
  "T:一字一音",
  "M:4/4",
  "L:1/4",
  "Q:1/4=100",
  "K:C",
  "V:1",
  '"C"C C z G | A A G2 |]',
  "w: 一闪-闪烁挂",
  "w: 一闪-闪烁挂",
].join("\n");

describe("歌词一字一音解析", () => {
  it("无空格中文串逐字拆分，- 占无字音符位（跳过休止符）", () => {
    const tune = parseAbc(SRC);
    const voice = tune.voices[0];
    expect(voice.lyrics.length).toBe(2);
    const syllables = voice.lyrics[0].syllables;
    // 一 闪 -(占位) 闪 烁 挂 = 6 个音节，对应 6 个非休止音符
    expect(syllables.map((s) => s.text)).toEqual(["一", "闪", "", "闪", "烁", "挂"]);
    expect(syllables[2].extension).toBe(true);
    // noteIndex 跳过休止符：z 在 notes[2]，第 3 个音节绑 notes[3]（G）
    expect(syllables.map((s) => s.noteIndex)).toEqual([0, 1, 3, 4, 5, 6]);
  });

  it("每个 verse 独立从第一个音符绑定", () => {
    const tune = parseAbc(SRC);
    const [v1, v2] = tune.voices[0].lyrics;
    expect(v1.syllables.map((s) => s.noteIndex)).toEqual(v2.syllables.map((s) => s.noteIndex));
  });

  it("音节数超过音符数 → 截断并产生 warning", () => {
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪一闪亮晶晶满天都是小星星");
    const tune = parseAbc(src);
    expect(tune.voices[0].lyrics[0].syllables.length).toBe(6);
    expect(tune.issues.some((i) => i.message.includes("已截断"))).toBe(true);
  });

  it("layout：每个音节的 x 与其绑定音符的 x 严格相等（两渲染端同源）", () => {
    const tune = parseAbc(SRC);
    const voice = tune.voices[0];
    const layout = layoutScore(tune, {
      width: 880,
      staffSpace: 14,
      darkPaper: false,
      showNoteNames: false,
      showMeasureNumbers: false,
    });
    const firstSystem = layout.systems[0];
    const noteXById = new Map(firstSystem.notes.map((ln) => [ln.note.id, ln.x]));
    for (const lyric of firstSystem.lyrics) {
      for (const syl of lyric.syllables) {
        const boundNote = voice.notes[syl.noteIndex];
        expect(noteXById.has(boundNote.id)).toBe(true);
        expect(syl.x).toBe(noteXById.get(boundNote.id));
      }
    }
  });

  it("stringify roundtrip：占位符与音节语义稳定", () => {
    const first = abcStringify(parseAbc(SRC));
    const second = abcStringify(parseAbc(first));
    expect(second).toBe(first);
    const reparsed = parseAbc(first);
    expect(reparsed.voices[0].lyrics[0].syllables.map((s) => s.text)).toEqual([
      "一", "闪", "", "闪", "烁", "挂",
    ]);
    // w: 行里无字占位输出为独立 "-"
    expect(first).toContain("w:一 闪 - 闪 烁 挂");
  });

  it("纯 ASCII 音节整体绑定，尾部 - 为词内连字", () => {
    const src = SRC.replace("w: 一闪-闪烁挂", "w: la- la").replace(
      "w: 一闪-闪烁挂",
      "w: la- la",
    );
    const tune = parseAbc(src);
    const syls = tune.voices[0].lyrics[0].syllables;
    expect(syls.map((s) => [s.text, s.extension])).toEqual([
      ["la", true],
      ["la", false],
    ]);
    const first = abcStringify(tune);
    expect(abcStringify(parseAbc(first))).toBe(first);
  });

  it("w+: 续接铺满：三段词依次绑定 42 个音符（小星星模板）", () => {
    const twinkle = scoreTemplates.find((t) => t.id === "twinkle")!.abc;
    const tune = parseAbc(twinkle);
    const voice = tune.voices[0];
    const nonRest = voice.notes.filter((n) => !n.isRest);
    expect(nonRest.length).toBe(42);
    const [v1, v2, v3] = voice.lyrics;
    // v1: w: 从第一个音符绑定，14 字对前 14 音
    expect(v1.continued).toBeUndefined();
    expect(v1.syllables).toHaveLength(14);
    expect(v1.syllables[0].noteIndex).toBe(0);
    // v2: w+: 接在 v1 最后一个音符之后
    expect(v2.continued).toBe(true);
    expect(v2.syllables).toHaveLength(14);
    expect(v2.syllables[0].noteIndex).toBe(14);
    // v3: 续接到最后，末字落在全曲最后一个音符上
    expect(v3.syllables).toHaveLength(14);
    expect(v3.syllables[0].noteIndex).toBe(28);
    expect(v3.syllables[13].noteIndex).toBe(41);
    // roundtrip：w+: 标记稳定保留
    const once = abcStringify(tune);
    expect(once).toContain("w+:");
    expect(abcStringify(parseAbc(once))).toBe(once);
    // 渲染：末字坐标与末音符坐标一致（落在第二排）
    const layout = layoutScore(tune, {
      width: 880,
      staffSpace: 14,
      darkPaper: false,
      showNoteNames: false,
      showMeasureNumbers: false,
    });
    const lastNoteId = nonRest[41].id;
    const sysOfLastSyl = layout.systems.find((sys) =>
      sys.lyrics.some((ly) => ly.syllables.some((syl) => syl.noteIndex === 41)),
    );
    const sysOfLastNote = layout.systems.find((sys) =>
      sys.notes.some((ln) => ln.note.id === lastNoteId),
    );
    expect(sysOfLastSyl).toBeDefined();
    expect(sysOfLastSyl).toBe(sysOfLastNote);
    const sylInLayout = sysOfLastSyl!.lyrics
      .flatMap((ly) => ly.syllables)
      .find((syl) => syl.noteIndex === 41)!;
    expect(sylInLayout.x).toBe(
      sysOfLastNote!.notes.find((ln) => ln.note.id === lastNoteId)!.x,
    );
    // 续接行合并成同一条歌词线：每排谱正好一行歌词（21 音节铺满一排）
    expect(layout.systems[0].lyrics).toHaveLength(1);
    expect(layout.systems[0].lyrics[0].syllables).toHaveLength(21);
    expect(layout.systems[1].lyrics).toHaveLength(1);
    expect(layout.systems[1].lyrics[0].syllables).toHaveLength(21);
  });

  it("全部模板：无截断警告、歌词单元数不超音符数、roundtrip 幂等", () => {
    for (const t of scoreTemplates) {
      const tune = parseAbc(t.abc);
      const warns = tune.issues ?? [];
      expect(`${t.id}:${warns.map((w) => w.message).join("|")}`).toBe(`${t.id}:`);
      // 每个 verse 的音节数不得超过该声部的非休止音符数
      const noteCount = tune.voices[0].notes.filter((n) => !n.isRest).length;
      for (const ly of tune.voices[0].lyrics ?? []) {
        expect(ly.syllables.length).toBeLessThanOrEqual(noteCount);
        expect(ly.syllables.length).toBeGreaterThan(0);
      }
      // roundtrip 幂等
      const once = abcStringify(tune);
      expect(abcStringify(parseAbc(once))).toBe(once);
    }
  });

  it("歌词行误挂小节线记号（|] :|）被跳过，不占音符位", () => {
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪-闪烁挂 |]");
    const tune = parseAbc(src);
    const syls = tune.voices[0].lyrics[0].syllables;
    // "|" 被过滤：仍是 6 个音节，不会多占一位触发截断
    expect(syls.map((s) => s.text)).toEqual(["一", "闪", "", "闪", "烁", "挂"]);
  });
});
