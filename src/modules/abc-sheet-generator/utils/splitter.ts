// splitter.ts —— 把源文本切成 global header + VoiceBlock[]
// 不解析音乐行内容，只做"结构分层"：V: 切声部、w: 归当前块、其他头信息看 seenVoice
// 支持同一声部的 V: 续声明（ABC 允许多次 V:1 交错书写多个声部）

/** 原始 source 按 V: 切分后每个声部块的内容 */
export interface VoiceBlock {
  headerLines: { field: string; value: string; lineNo: number }[];
  musicLines: { text: string; lineNo: number }[];
  /** continued: w+: 续接行（接着上一行歌词的音符继续绑定，用于整首歌词逐句铺满） */
  lyricLines: { text: string; lineNo: number; continued?: boolean }[];
  voiceName: string;
  voiceShort: string;
  /** V: 行上的属性（clef=、name= 等），供 voiceParser 做声部级覆盖 */
  voiceAttrs: Record<string, string>;
}

export interface SplitResult {
  globalHeader: { field: string; value: string; lineNo: number }[];
  blocks: VoiceBlock[];
}

/**
 * 解析 V: 行的 value：第一个 token 是声部编号（id），其余是 key=value 属性（支持 name="xxx" 引号形式）。
 * 例如 `1 name="主旋律" clef=bass` → id="1", name="主旋律", attrs={clef:"bass"}
 * 未加引号的额外 token 视为显示名的一部分，如 `V:1 主旋律` → id="1", name="主旋律"
 */
export function parseVoiceLine(value: string): {
  id: string;
  name: string;
  attrs: Record<string, string>;
} {
  const attrs: Record<string, string> = {};
  const tokens = value.match(/"[^"]*"|\S+/g) ?? [];
  let id = "";
  const nameParts: string[] = [];
  let firstName: string | undefined;
  let firstToken = true;
  for (const tok of tokens) {
    const kv = /^([A-Za-z]+)=(.*)$/.exec(tok);
    if (kv) {
      let attrValue = kv[2];
      if (attrValue.startsWith('"') && attrValue.endsWith('"') && attrValue.length >= 2) {
        attrValue = attrValue.slice(1, -1);
      }
      attrs[kv[1].toLowerCase()] = attrValue;
      if (kv[1].toLowerCase() === "name" && firstName === undefined) firstName = attrValue;
    } else if (firstToken) {
      id = tok;
    } else {
      nameParts.push(tok);
    }
    firstToken = false;
  }
  const name = firstName ?? (nameParts.length > 0 ? nameParts.join(" ") : "") ?? "";
  return { id, name, attrs };
}

/** 切分 source 为声部块 + 全局头信息 */
export function splitVoiceBlocks(source: string): SplitResult {
  const globalHeader: { field: string; value: string; lineNo: number }[] = [];
  const blocks: VoiceBlock[] = [];
  // 声部 id → 已创建的块，用于 V: 续声明合并（V:1 ... V:2 ... V:1 属于同一个声部）
  const voiceMap = new Map<string, VoiceBlock>();
  const lines = source.replace(/\r\n?/g, "\n").split("\n");

  let currentBlock: VoiceBlock | null = null;
  let seenVoice = false;

  const createBlock = (voiceName: string, attrs: Record<string, string>, mapKey: string | null): VoiceBlock => {
    const block: VoiceBlock = {
      headerLines: [],
      musicLines: [],
      lyricLines: [],
      voiceName,
      voiceShort: voiceName.slice(0, 6),
      voiceAttrs: { ...attrs },
    };
    if (mapKey) voiceMap.set(mapKey, block);
    blocks.push(block);
    return block;
  };

  // 没有任何 V: 声明时，音乐行/w: 行落到默认块
  const ensureDefaultBlock = (): VoiceBlock => {
    if (!currentBlock) {
      currentBlock = createBlock("1", {}, null);
    }
    return currentBlock;
  };

  for (let rawIdx = 0; rawIdx < lines.length; rawIdx++) {
    const lineNo = rawIdx + 1;
    const rawLine = lines[rawIdx];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("%")) continue;

    // w+: 是续接歌词行（continued）：w: 每行都从头绑定（同旋律多段），w+: 接着上一行继续
    const headerMatch = /^([A-Za-z])(\+?):([\s\S]*)$/.exec(trimmed);

    if (headerMatch) {
      const field = headerMatch[1].toUpperCase();
      const lyricContinued = headerMatch[2] === "+";
      const value = headerMatch[3].trim();

      if (field === "V") {
        const { id, name, attrs } = parseVoiceLine(value);
        const mapKey = id || name;
        const existing = mapKey ? voiceMap.get(mapKey) : undefined;
        if (existing) {
          // 续声明：回到已有块；属性只补缺，显示名可被 name= 更新
          if (attrs.name) {
            existing.voiceName = attrs.name;
            existing.voiceShort = attrs.name.slice(0, 6);
          }
          for (const [k, v] of Object.entries(attrs)) {
            if (v && existing.voiceAttrs[k] === undefined) existing.voiceAttrs[k] = v;
          }
          currentBlock = existing;
        } else {
          const displayName = name || String(blocks.length + 1);
          currentBlock = createBlock(displayName, attrs, mapKey || null);
        }
        seenVoice = true;
        continue;
      }

      if (field === "W") {
        // 必须归属到一个声部块
        ensureDefaultBlock().lyricLines.push({
          text: value,
          lineNo,
          ...(lyricContinued ? { continued: true } : {}),
        });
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
    ensureDefaultBlock().musicLines.push({ text: rawLine, lineNo });
  }

  return { globalHeader, blocks };
}
