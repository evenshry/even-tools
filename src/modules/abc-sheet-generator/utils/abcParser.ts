// abcParser.ts —— ABC 记谱法解析器主入口
// 只负责 orchestrate：split → parseHeader → parseVoices → id offset → flatten → Tune 顶层
// 具体解析逻辑已拆到：splitter.ts / headerParser.ts / voiceParser.ts / tokenizer.ts

import type {
  ParseIssue,
  ScoreMeasure,
  ScoreNote,
  TupletInfo,
  Tune,
  Voice,
} from "@/modules/abc-sheet-generator/types";
import { splitVoiceBlocks } from "./splitter";
import { parseGlobalHeader } from "./headerParser";
import { parseSingleVoice } from "./voiceParser";

export type { RawPitchData } from "./tokenizer";
export type { VoiceBlock } from "./splitter";
export type { ParseContext, TuneHeader } from "./headerParser";
export { MAX_ISSUES } from "./headerParser";

/** 主入口：ABC 源文本 → Tune 数据结构 */
export function parseAbc(source: string): Tune {
  // 1. 切分声部
  const { globalHeader, blocks } = splitVoiceBlocks(source);

  // 2. 解析全局头信息 → TuneHeader + ParseContext + 预存 issues
  const { header, ctx, issues: globalIssues } = parseGlobalHeader(globalHeader);
  const issues: ParseIssue[] = [...globalIssues];

  // 3. 逐块解析声部
  const voices: Voice[] = [];
  for (let vIdx = 0; vIdx < blocks.length; vIdx++) {
    const block = blocks[vIdx];
    const v = parseSingleVoice(block, ctx);
    voices.push(v);
    // 注入 voiceIndex，让后续渲染层能精确定位坏小节
    for (const issue of v.issues) {
      issue.voiceIndex = vIdx;
    }
    issues.push(...v.issues);
  }

  // 4. 给每个声部的 id 加全局偏移，确保 flatten 后不冲突
  {
    let noteIdOffset = 0;
    let tupletIdOffset = 0;
    for (const voice of voices) {
      const idMap = new Map<number, number>();
      for (const note of voice.notes) {
        const oldId = note.id;
        const newId = oldId + noteIdOffset;
        idMap.set(oldId, newId);
        note.id = newId;
      }
      for (const tuplet of voice.tuplets) {
        tuplet.id += tupletIdOffset;
        tuplet.noteIds = tuplet.noteIds.map((nid) => idMap.get(nid) ?? nid);
      }
      noteIdOffset = voices.reduce(
        (max, v) => Math.max(max, ...v.notes.map((n) => n.id), 0),
        0,
      );
      tupletIdOffset = voices.reduce(
        (max, v) => Math.max(max, ...v.tuplets.map((t) => t.id), 0),
        0,
      );
    }
  }

  // 5. 汇总到 Tune 顶层（兼容旧 API）
  const allNotes: ScoreNote[] = voices.flatMap((v) => v.notes);
  const allMeasures: ScoreMeasure[] = voices.flatMap((v) => v.measures);
  const allTuplets: TupletInfo[] = voices.flatMap((v) => v.tuplets);
  const totalQuarters = Math.max(...voices.map((v) => v.totalQuarters), 0);

  return {
    title: header.title,
    subtitles: header.subtitles,
    composer: header.composer,
    origin: header.origin,
    meterNumerator: header.meterNumerator,
    meterDenominator: header.meterDenominator,
    meterLabel: header.meterLabel,
    defaultLength: header.defaultLength,
    tempo: header.tempo,
    tempoBeat: header.tempoBeat,
    key: header.key,
    clef: header.clef,
    issues,
    voices,
    measures: allMeasures,
    notes: allNotes,
    tuplets: allTuplets,
    totalQuarters,
  };
}
