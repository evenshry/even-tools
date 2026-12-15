// splitter.ts —— 把源文本切成 global header + VoiceBlock[]
// 不解析音乐行内容，只做"结构分层"：V: 切声部、w: 归当前块、其他头信息看 seenVoice
// 支持同一声部的 V: 续声明（ABC 允许多次 V:1 交错书写多个声部）

/** 原始 source 按 V: 切分后每个声部块的内容 */
export interface VoiceBlock {
  headerLines: { field: string; value: string; lineNo: number }[];
  /** 音乐行；phraseIdx = 所属乐句号（行尾 \ 续行连接的音乐行属同一乐句） */
  musicLines: { text: string; lineNo: number; phraseIdx: number }[];
  /**
   * 歌词行（连续行绑定同一乐句，句内依次接排）；旧写法 w+: 与 w: 同义。
   * phraseIdx = 锚定的乐句号：歌词紧跟其上方乐句——上方乐句没有歌词行则整句不渲染歌词。
   * -1 表示歌词行前面还没有音乐（解析端忽略并告警）。
   */
  lyricLines: { text: string; lineNo: number; phraseIdx: number }[];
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

  // —— 乐句切分（状态跟随声部块：V: 交错声明时切块，各自独立跟踪）——
  // 乐句 = 行尾 \ （ABC 续行符）连接的连续音乐行；没有 \ 的音乐行结束当前乐句。
  // w: 行锚定其上方最近的乐句（含因 \ 尚未闭合的悬置乐句）。
  const phraseState = new Map<VoiceBlock, { idx: number; open: boolean }>();
  const stateOf = (b: VoiceBlock): { idx: number; open: boolean } => {
    let s = phraseState.get(b);
    if (!s) {
      s = { idx: 0, open: false };
      phraseState.set(b, s);
    }
    return s;
  };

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

    // 歌词行：w: 与旧写法 w+: 同义——连续歌词行依次接排绑定，不再区分续接记号
    const headerMatch = /^([A-Za-z])(\+?):([\s\S]*)$/.exec(trimmed);

    if (headerMatch) {
      const field = headerMatch[1].toUpperCase();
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
        // 必须归属到一个声部块；锚定其上方最近的乐句
        const block = ensureDefaultBlock();
        const st = stateOf(block);
        const target = st.open ? st.idx : st.idx - 1;
        block.lyricLines.push({ text: value, lineNo, phraseIdx: target });
        // w: 行闭合它锚定的乐句：歌词本身就是乐句的收尾（"…| \ w: …"写法里
        // 乐句永远等不到无 \ 的音乐行来闭合），下一音乐行另起一句。
        // 连续多行 w: 不受影响：闭合后 target = idx - 1 仍指同一乐句。
        if (target >= 0) {
          st.open = false;
          st.idx = target + 1;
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

    // 音乐行：归入当前乐句；行尾无 \ 则乐句闭合，下一音乐行另起一句
    const block = ensureDefaultBlock();
    const st = stateOf(block);
    block.musicLines.push({ text: rawLine, lineNo, phraseIdx: st.idx });
    if (trimmed.endsWith("\\")) {
      st.open = true;
    } else {
      st.open = false;
      st.idx += 1;
    }
  }

  return { globalHeader, blocks };
}
