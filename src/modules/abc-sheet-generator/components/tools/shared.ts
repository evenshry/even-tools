// 共享 hook：从 tune + activeVoiceIndex 派生当前 voice / 当前 measure + 便捷操作
import { useMemo } from "react";
import { parseAbc } from "../../utils/abcParser";
import type { ScoreMeasure, ScoreNote, Tune, Voice } from "../../types";

/** 清空曲谱后 voices=0，工具组件仍要能安全地渲染并提示「新增小节」 */
const EMPTY_VOICE: Voice = {
  name: "1",
  shortName: "1",
  notes: [],
  measures: [],
  tuplets: [],
  lyrics: [],
  issues: [],
  totalQuarters: 0,
  clef: "treble",
};

export function useActiveVoice(tune: Tune, idx: number): { voice: Voice; allVoices: Voice[] } {
  const allVoices = tune.voices.length > 0 ? tune.voices : [];
  const voice = allVoices[Math.max(0, Math.min(idx, allVoices.length - 1))] ?? EMPTY_VOICE;
  return { voice, allVoices };
}

/** 返回当前 voice 的所有 measure + 按 index 快速查 */
export function useActiveMeasures(voice: Voice): { measures: ScoreMeasure[]; byIndex: Map<number, ScoreMeasure> } {
  return useMemo(() => {
    const byIndex = new Map<number, ScoreMeasure>();
    for (const m of voice.measures) byIndex.set(m.index, m);
    return { measures: voice.measures, byIndex };
  }, [voice]);
}

/** 插入音符前腾空「新增小节」用来占位的整小节休止符（voice.notes 与 measure.notes 同步清） */
export function clearWholeMeasureRest(voice: Voice, m: ScoreMeasure): void {
  if (m.notes.length === 1 && m.notes[0].wholeMeasureRest) {
    const restId = m.notes[0].id;
    m.notes = [];
    voice.notes = voice.notes.filter((n) => n.id !== restId);
  }
}

/**
 * 在所有声部末尾同步追加一个小节（小节是共享时间轴，只对一个声部加会错位）。
 * 空曲谱（voices=0）会先建一个声部，让「清空后仍能继续录入」。
 *
 * 用整小节休止符 zN 承载新小节，而不是空 notes：实测 abcStringify 对空小节只输出 "|"，
 * parser 会把它当成相邻小节的分隔线直接吞掉，roundtrip 后小节凭空消失。
 */
export function appendMeasureToAllVoices(draft: Tune): void {
  let maxId = 0;
  const scan = (n: ScoreNote) => { if (n.id > maxId) maxId = n.id; };
  for (const v of draft.voices) {
    for (const n of v.notes) scan(n);
    for (const m of v.measures) for (const n of m.notes) scan(n);
  }
  for (const n of draft.notes ?? []) scan(n);

  if (draft.voices.length === 0) {
    // 借 parser 造一个结构完整的空声部，避免漏填 Voice 的必填字段
    const seed = parseAbc("X:1\nM:4/4\nL:1/4\nK:C\nz4|\n");
    const voice = seed.voices[0];
    voice.measures = [];
    voice.notes = [];
    voice.lyrics = [];
    voice.totalQuarters = 0;
    draft.voices.push(voice);
  }

  const beats = draft.voices[0]?.measures[0]?.beats ?? draft.meterNumerator ?? 4;
  for (const v of draft.voices) {
    const last = v.measures[v.measures.length - 1];
    const idx = v.measures.length;
    const start = last ? last.start + last.beats : 0;
    const rest: ScoreNote = {
      id: ++maxId,
      isRest: true,
      wholeMeasureRest: true,
      pitches: [],
      duration: beats,
      dots: 0,
      tupletId: null,
      tupletIndex: 0,
      chordSymbol: "",
      tieToNext: false,
      slurStart: false,
      slurEnd: false,
      start,
      measureIndex: idx,
    };
    v.measures.push({
      index: idx,
      start,
      beats,
      notes: [rest],
      startBarline: "single",
      endBarline: "single",
    });
    v.notes.push(rest);
    v.totalQuarters = start + beats;
  }
  const tail = draft.voices[0]?.measures[draft.voices[0].measures.length - 1];
  draft.totalQuarters = tail ? tail.start + tail.beats : beats;
}
