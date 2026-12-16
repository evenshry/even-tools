// 临时探针：验证「五岁的小星星」模板的运行时字符串与乐句锚定结构
import { describe, expect, it } from "vitest";
import { parseAbc } from "../utils/abcParser";
import { abcStringify } from "../utils/abcStringify";
import { scoreTemplates } from "../data/templates";

const tpl = scoreTemplates.find((t) => t.id === "five-year-star")!;

describe("模板：五岁的小星星", () => {
  it("运行时字符串保留行尾 \\ 续行符（未被模板字符串吃掉）", () => {
    const lines = tpl.abc.split("\n");
    const continued = lines.filter((l) => l.endsWith("\\"));
    // 用户谱例里 17 处行尾 \
    expect(continued.length).toBe(17);
  });

  it("w: 行没有被拼接进音乐行（续行转义未误伤结构）", () => {
    const lines = tpl.abc.split("\n");
    const musicGlued = lines.filter((l) => l.includes("| w:") || /\|\s+w:/.test(l));
    expect(musicGlued).toEqual([]);
    expect(lines.filter((l) => l.startsWith("w:")).length).toBe(15);
  });

  it("解析为 17 个乐句；前奏/间奏 2 个乐句无歌词", () => {
    const tune = parseAbc(tpl.abc);
    expect(tune.issues.filter((i) => i.severity === "error")).toEqual([]);
    const voice = tune.voices[0];
    const phraseIdxs = [...new Set(voice.measures.map((m) => m.phraseIdx))].sort(
      (a, b) => (a ?? 0) - (b ?? 0),
    );
    expect(phraseIdxs.length).toBe(17);
    // 歌词只挂在 15 个乐句上；无词乐句 = 前奏(idx 0) + 间奏(idx 7)
    const lyricPhrases = new Set(voice.lyrics.map((l) => l.phraseIndex));
    expect(lyricPhrases.has(0)).toBe(false);
    expect(lyricPhrases.has(7)).toBe(false);
    expect(lyricPhrases.size).toBe(15);
  });

  it("尾奏 17 音节对齐 17 音符（11 啦 + 宝贝生日快乐，感叹号粘第 11 个啦）", () => {
    const tune = parseAbc(tpl.abc);
    const voice = tune.voices[0];
    const outro = voice.lyrics.find((l) => l.phraseIndex === 16)!;
    expect(outro.syllables.length).toBe(17);
    expect(outro.syllables.filter((s) => s.text.startsWith("啦")).length).toBe(11);
    expect(outro.syllables[10].text).toBe("啦！");
    expect(outro.syllables[16].text).toBe("乐。");
  });

  it("roundtrip 幂等", () => {
    const first = abcStringify(parseAbc(tpl.abc));
    const second = abcStringify(parseAbc(first));
    expect(second).toBe(first);
  });
});
