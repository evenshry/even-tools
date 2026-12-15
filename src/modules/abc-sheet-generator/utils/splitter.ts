// splitter.ts —— 把源文本切成 global header + VoiceBlock[]
// 不解析音乐行内容，只做"结构分层"：V: 切声部、w: 归当前块、其他头信息看 seenVoice

/** 原始 source 按 V: 切分后每个声部块的内容 */
export interface VoiceBlock {
  headerLines: { field: string; value: string; lineNo: number }[];
  musicLines: { text: string; lineNo: number }[];
  lyricLines: { text: string; lineNo: number }[];
  voiceName: string;
  voiceShort: string;
}

export interface SplitResult {
  globalHeader: { field: string; value: string; lineNo: number }[];
  blocks: VoiceBlock[];
}

/** 切分 source 为声部块 + 全局头信息 */
export function splitVoiceBlocks(source: string): SplitResult {
  const globalHeader: { field: string; value: string; lineNo: number }[] = [];
  const blocks: VoiceBlock[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");

  let currentBlock: VoiceBlock | null = null;
  let seenVoice = false;

  for (let rawIdx = 0; rawIdx < lines.length; rawIdx++) {
    const lineNo = rawIdx + 1;
    const rawLine = lines[rawIdx];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("%")) continue;

    const headerMatch = /^([A-Za-z]):([\s\S]*)$/.exec(trimmed);

    if (headerMatch) {
      const field = headerMatch[1].toUpperCase();
      const value = headerMatch[2].trim();

      if (field === "V") {
        // 新声部开始——先 flush 当前块
        if (currentBlock) blocks.push(currentBlock);
        seenVoice = true;
        currentBlock = {
          headerLines: [],
          musicLines: [],
          lyricLines: [],
          voiceName: value || String(blocks.length + 1),
          voiceShort: (value || String(blocks.length + 1)).slice(0, 6),
        };
        continue;
      }

      if (field === "W" || field === "w") {
        // 必须归属到一个声部块
        if (!seenVoice) {
          // 全局 w: 也需要一个块来承接，创建默认块
          currentBlock = currentBlock ?? {
            headerLines: [],
            musicLines: [],
            lyricLines: [],
            voiceName: "1",
            voiceShort: "1",
          };
          blocks.push(currentBlock);
          seenVoice = true;
        }
        if (currentBlock) {
          currentBlock.lyricLines.push({ text: value, lineNo });
        }
        continue;
      }

      // 其他头信息：没见过 V: 则进全局，否则进当前块
      if (!seenVoice) {
        globalHeader.push({ field, value, lineNo });
      } else if (currentBlock) {
        currentBlock.headerLines.push({ field, value, lineNo });
      }
      continue;
    }

    // 音乐行
    if (!seenVoice) {
      // 没有任何 V: 声明——整行都是默认声部的内容，创建默认块
      currentBlock = {
        headerLines: [],
        musicLines: [],
        lyricLines: [],
        voiceName: "",
        voiceShort: "",
      };
      seenVoice = true;
      blocks.push(currentBlock);
    } else if (!currentBlock) {
      currentBlock = {
        headerLines: [],
        musicLines: [],
        lyricLines: [],
        voiceName: "",
        voiceShort: "",
      };
      blocks.push(currentBlock);
    }
    currentBlock.musicLines.push({ text: rawLine, lineNo });
  }

  if (currentBlock && !blocks.includes(currentBlock)) blocks.push(currentBlock);

  // 如果完全没 V:，给默认声部填个名字
  if (blocks.length === 1 && !blocks[0].voiceName) {
    blocks[0].voiceName = "1";
    blocks[0].voiceShort = "1";
  }

  return { globalHeader, blocks };
}
