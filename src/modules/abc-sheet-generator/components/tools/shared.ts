// 共享 hook：从 tune + activeVoiceIndex 派生当前 voice / 当前 measure + 便捷操作
import { useMemo } from "react";
import type { ScoreMeasure, Tune, Voice } from "../../types";

export function useActiveVoice(tune: Tune, idx: number): { voice: Voice; allVoices: Voice[] } {
  const allVoices = tune.voices.length > 0 ? tune.voices : [];
  const voice = allVoices[Math.max(0, Math.min(idx, allVoices.length - 1))] ?? tune.voices[0];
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
