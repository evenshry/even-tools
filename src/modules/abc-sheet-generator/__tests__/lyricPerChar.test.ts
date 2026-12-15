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
  '"C"C C z G | A A G2 | C C z G | A A G2 |]',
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

  it("连续歌词行依次接排绑定：第二行接在第一行末尾之后", () => {
    const tune = parseAbc(SRC);
    const [v1, v2] = tune.voices[0].lyrics;
    // v1 对前 7 个非休止音符（noteIndex [0,1,3,4,5,6]）
    expect(v1.syllables.map((s) => s.noteIndex)).toEqual([0, 1, 3, 4, 5, 6]);
    // v2 接排：从第 8 个音符（noteIndex 7）继续，跳过第二个 z（noteIndex 9）
    expect(v2.syllables.map((s) => s.noteIndex)).toEqual([7, 8, 10, 11, 12, 13]);
  });

  it("音节数超过音符数 → 截断并产生 warning", () => {
    // 15 个字 > 12 个非休止音符 → 第 13 个字触发截断
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪一闪亮晶晶满天都是小星星呀");
    const tune = parseAbc(src);
    expect(tune.voices[0].lyrics[0].syllables.length).toBe(12);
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

  it("w+: 是 w: 的别名：续接行为一致（兼容旧写法）", () => {
    const src = SRC.replace("w: 一闪-闪烁挂\nw: 一闪-闪烁挂", "w: 一闪-闪烁挂\nw+: 一闪-闪烁挂");
    const plain = parseAbc(SRC);
    const aliased = parseAbc(src);
    expect(aliased.voices[0].lyrics[1].syllables.map((s) => s.noteIndex)).toEqual(
      plain.voices[0].lyrics[1].syllables.map((s) => s.noteIndex),
    );
    // stringify 归一化为 w:
    const once = abcStringify(aliased);
    expect(once).not.toContain("w+:");
  });

  it("连续 w: 铺满全曲：三段词依次绑定 42 个音符（小星星模板）", () => {
    const twinkle = scoreTemplates.find((t) => t.id === "twinkle")!.abc;
    const tune = parseAbc(twinkle);
    const voice = tune.voices[0];
    const nonRest = voice.notes.filter((n) => !n.isRest);
    expect(nonRest.length).toBe(42);
    const [v1, v2, v3] = voice.lyrics;
    // v1: 从第一个音符绑定，14 字对前 14 音
    expect(v1.syllables).toHaveLength(14);
    expect(v1.syllables[0].noteIndex).toBe(0);
    // v2: 接在 v1 最后一个音符之后
    expect(v2.syllables).toHaveLength(14);
    expect(v2.syllables[0].noteIndex).toBe(14);
    // v3: 接到最后，末字落在全曲最后一个音符上
    expect(v3.syllables).toHaveLength(14);
    expect(v3.syllables[0].noteIndex).toBe(28);
    expect(v3.syllables[13].noteIndex).toBe(41);
    // roundtrip：全部输出为 w:，且幂等
    const once = abcStringify(tune);
    expect(once).not.toContain("w+:");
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

  it("标点紧跟句末字、不占音符位：句末标点粘到前一个字", () => {
    // 6 个非休止音符；6 个字 + 2 个标点 → 仍是 6 个音节，标点粘在字上
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪-闪烁挂，。");
    const tune = parseAbc(src);
    const syls = tune.voices[0].lyrics[0].syllables;
    expect(syls.map((s) => s.text)).toEqual(["一", "闪", "", "闪", "烁", "挂，。"]);
    expect(syls.map((s) => s.noteIndex)).toEqual([0, 1, 3, 4, 5, 6]);
    // roundtrip：标点随音节文本稳定保留
    const first = abcStringify(tune);
    const reparsed = parseAbc(first);
    expect(reparsed.voices[0].lyrics[0].syllables.map((s) => s.text)).toEqual(
      syls.map((s) => s.text),
    );
    expect(abcStringify(reparsed)).toBe(first);
  });

  it("标点独立成 token 也粘字：『闪烁 ，挂』不吞音符位", () => {
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪-闪烁 ，挂");
    const tune = parseAbc(src);
    const syls = tune.voices[0].lyrics[0].syllables;
    // 独立 token "，" 粘给前面最近的有字音节（烁），不占位：仍 6 音节 6 音符
    expect(syls.map((s) => s.text)).toEqual(["一", "闪", "", "闪", "烁，", "挂"]);
    expect(syls).toHaveLength(6);
  });

  it("标点在句首/占位符后：暂存粘给下一个有字音节", () => {
    // 标点紧跟在占位符 "-" 之后：粘回最近的有字音节
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪-，闪烁挂");
    const tune = parseAbc(src);
    const syls = tune.voices[0].lyrics[0].syllables;
    expect(syls.map((s) => s.text)).toEqual(["一", "闪，", "", "闪", "烁", "挂"]);
    // 行首标点：暂存后粘给第一个字（前缀）
    const src2 = SRC.replace("w: 一闪-闪烁挂", "w: ，一闪-闪烁挂");
    const tune2 = parseAbc(src2);
    expect(tune2.voices[0].lyrics[0].syllables[0].text).toBe("，一");
  });

  it("渲染层：尾标点拆出、字本体居中（layout 音节 x 与音符 x 严格相等）", () => {
    const src = SRC.replace("w: 一闪-闪烁挂", "w: 一闪-闪烁挂，").replace(
      "w: 一闪-闪烁挂\nw: 一闪-闪烁挂",
      "w: 一闪-闪烁挂，",
    );
    const tune = parseAbc(src);
    const layout = layoutScore(tune, {
      width: 880,
      staffSpace: 14,
      darkPaper: false,
      showNoteNames: false,
      showMeasureNumbers: false,
    });
    const voice = tune.voices[0];
    let checked = 0;
    for (const sys of layout.systems) {
      const noteXById = new Map(sys.notes.map((ln) => [ln.note.id, ln.x]));
      for (const lyric of sys.lyrics) {
        for (const syl of lyric.syllables) {
          const boundNote = voice.notes[syl.noteIndex];
          expect(syl.x).toBe(noteXById.get(boundNote.id));
          checked++;
        }
      }
    }
    // replace 只替换第一处：第二行歌词仍是 6 音节 → 两排共 12 个
    expect(checked).toBe(12);
  });

  it("歌词锚定上方乐句：前奏乐句无歌词行则整句不渲染歌词", () => {
    // 乐句0 = 前奏（4 音，无歌词行）；乐句1 = 主歌（4 音，跟一行词）
    const src = [
      "X:1",
      "T:乐句锚定",
      "M:4/4",
      "L:1/4",
      "K:C",
      "C D E F |",
      "G A B c |",
      "w: 主 歌 四 字",
    ].join("\n");
    const tune = parseAbc(src);
    const voice = tune.voices[0];
    // 前 4 个音符（前奏）没有任何音节：第一个音节落在乐句1的第一个音符（noteIndex 4）
    expect(voice.lyrics).toHaveLength(1);
    expect(voice.lyrics[0].phraseIndex).toBe(1);
    expect(voice.lyrics[0].syllables.map((s) => s.noteIndex)).toEqual([4, 5, 6, 7]);
    expect(voice.lyrics[0].syllables[0].text).toBe("主");
    // 无警告（前奏不吞字、也不产生截断）
    expect(tune.issues).toHaveLength(0);
  });

  it("\\ 续行连接的音乐行属同一乐句：连续 w: 行在句内接排", () => {
    const src = [
      "X:1",
      "T:续行乐句",
      "M:4/4",
      "L:1/4",
      "K:C",
      "C D E F | \\",
      "G A B c |",
      "w: 上 半 句 词",
      "w: 下 半 句 词",
    ].join("\n");
    const tune = parseAbc(src);
    const [v1, v2] = tune.voices[0].lyrics;
    expect(v1.syllables.map((s) => s.noteIndex)).toEqual([0, 1, 2, 3]);
    // 第二行接在乐句内第 5 个音符继续
    expect(v2.syllables.map((s) => s.noteIndex)).toEqual([4, 5, 6, 7]);
    expect(v1.phraseIndex).toBe(0);
    expect(v2.phraseIndex).toBe(0);
  });

  it("歌词行在音乐之前 → 忽略并告警", () => {
    const src = [
      "X:1",
      "T:词在前",
      "M:4/4",
      "L:1/4",
      "K:C",
      "w: 先 写 的 词",
      "C D E F |",
    ].join("\n");
    const tune = parseAbc(src);
    expect(tune.voices[0].lyrics).toHaveLength(0);
    expect(tune.issues.some((i) => i.message.includes("没有可绑定的乐句"))).toBe(true);
  });

  it("行尾续行符 \\ 不产生解析警告", () => {
    const src = SRC.replace('"C"C C z G | A A G2 | C C z G | A A G2 |]', '"C"C C z G | A A G2 | \\');
    const tune = parseAbc(src);
    expect(tune.issues.filter((i) => i.message.includes("无法识别"))).toHaveLength(0);
  });

  it("乐句模型 roundtrip：每个乐句的歌词行紧跟自己的乐句输出", () => {
    const src = [
      "X:1",
      "T:乐句回写",
      "M:4/4",
      "L:1/4",
      "K:C",
      "C C C C |",
      "w: 第 一 句",
      "D D D D |",
      "E E E E |",
      "w: 第 二 句",
    ].join("\n");
    const once = abcStringify(parseAbc(src));
    // 乐句1（第二个音乐行）无歌词行 → 单独成行；歌词行跟在各自乐句后面
    const lines = once.split("\n");
    expect(lines).toContain("w:第 一 句");
    expect(lines).toContain("w:第 二 句");
    const idxFirst = lines.indexOf("C C C C |");
    expect(lines[idxFirst + 1]).toBe("w:第 一 句");
    const idxSecond = lines.indexOf("D D D D |");
    // 该乐句无歌词：下一行直接是第三乐句的谱
    expect(lines[idxSecond + 1]).toBe("E E E E |");
    // 幂等
    expect(abcStringify(parseAbc(once))).toBe(once);
    // 回写后再解析：绑定位置不变
    const reparsed = parseAbc(once);
    expect(reparsed.voices[0].lyrics[0].syllables[0].noteIndex).toBe(0);
    expect(reparsed.voices[0].lyrics[1].syllables[0].noteIndex).toBe(8);
  });
});
