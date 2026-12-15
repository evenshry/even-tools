import { describe, it, expect } from "vitest";
import { splitVoiceBlocks } from "../utils/splitter";

describe("splitVoiceBlocks", () => {
  it("纯默认声部（无 V: 声明）→ 一个 block", () => {
    const src = "X:1\nK:C\nM:4/4\nC D E F |\nG A B c |";
    const { globalHeader, blocks } = splitVoiceBlocks(src);
    expect(globalHeader).toHaveLength(3); // X, K, M
    expect(blocks).toHaveLength(1);
    expect(blocks[0].voiceName).toBe("1");
    expect(blocks[0].musicLines).toHaveLength(2); // 两行 source
  });

  it("多声部 → 各 V: 切成独立 block（voiceName 取干净名）", () => {
    const src = "X:1\nK:C\nV:1 主旋律\nC D E\nV:2 低音\nz z G,";
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].voiceName).toBe("主旋律");
    expect(blocks[0].musicLines).toHaveLength(1);
    expect(blocks[1].voiceName).toBe("低音");
    expect(blocks[1].musicLines).toHaveLength(1);
  });

  it("V: 续声明 → 同一声部合并为一个 block", () => {
    const src = "X:1\nK:C\nV:1 主旋律\nC D E\nV:2 低音\nz z G,\nV:1\nG A B\nV:2\nC, D, E,\n";
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].voiceName).toBe("主旋律");
    expect(blocks[0].musicLines).toHaveLength(2);
    expect(blocks[1].voiceName).toBe("低音");
    expect(blocks[1].musicLines).toHaveLength(2);
  });

  it("V: 行 name= 属性与 clef= 属性解析", () => {
    const src = 'X:1\nK:C\nV:1 name="主旋律" clef=treble\nC D E\nV:2 name="低音" clef=bass\nz z G,';
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].voiceName).toBe("主旋律");
    expect(blocks[0].voiceAttrs.clef).toBe("treble");
    expect(blocks[1].voiceAttrs.clef).toBe("bass");
  });

  it("注释行被忽略", () => {
    const src = "X:1\n% 这是注释\nK:C\nC D E";
    const { globalHeader, blocks } = splitVoiceBlocks(src);
    expect(globalHeader.map((h) => h.field)).toEqual(["X", "K"]);
    expect(blocks).toHaveLength(1);
  });

  it("声部头 override（块内 K/M/L）进 block.headerLines", () => {
    const src = "X:1\nK:C\nV:1\nK:D\nM:3/4\nC D E";
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks[0].headerLines.map((h) => h.field)).toEqual(["K", "M"]);
    expect(blocks[0].musicLines).toHaveLength(1);
  });

  it("全局 w:（没见过 V:）自动创建默认 block 承接", () => {
    const src = "X:1\nC D E\nw:Do Re Mi";
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].lyricLines).toHaveLength(1);
    expect(blocks[0].lyricLines[0].text).toBe("Do Re Mi");
  });

  it("声部内 w: 归属当前 block", () => {
    const src = "X:1\nV:1\nC D E\nw:Do Re Mi\nV:2\nG A B\nw:Sol La Si";
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks[0].lyricLines).toHaveLength(1);
    expect(blocks[1].lyricLines).toHaveLength(1);
    expect(blocks[0].lyricLines[0].text).toBe("Do Re Mi");
    expect(blocks[1].lyricLines[0].text).toBe("Sol La Si");
  });

  it("空文件 → 空 blocks", () => {
    const { blocks } = splitVoiceBlocks("");
    expect(blocks).toHaveLength(0);
  });

  it("只有头信息没音乐 → blocks 空", () => {
    const src = "X:1\nT:Test\nK:C";
    const { blocks } = splitVoiceBlocks(src);
    expect(blocks).toHaveLength(0);
  });
});
