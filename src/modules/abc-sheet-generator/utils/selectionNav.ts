// selectionNav：选中音符的属性修改与方向键导航（纯逻辑，便于测试）
// 所有修改只动 measures[].notes —— UPDATE_TUNE 会 stringify → parse roundtrip，
// 把 voice.notes / tune.notes 重新同步为 parser 权威输出。
import type { ScoreNote, ScorePitch, SelectedNote, Tune } from "../types";
import { dispatchUpdateTune } from "../store/tuneStore";

const STEP_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

/** 由 step/octave/显式升降号构造合法 ScorePitch（口径与 NotePicker 一致） */
export function makePitch(
  step: number,
  octave: number,
  explicitAccidental: number,
  /** true=用户显式选了 "♮"，要输出 "=" 才能在调号内还原；false=普通自然音，不写记号 */
  explicitNatural = false,
): ScorePitch {
  const eff = explicitAccidental;
  return {
    step,
    octave,
    diatonic: octave * 7 + step,
    midi: 12 * (octave + 1) + STEP_SEMITONES[step] + eff,
    explicitAccidental,
    effectiveAccidental: eff,
    showAccidental: explicitAccidental !== 0 || explicitNatural,
  };
}

/** 按位置三元组取 note（只读） */
export function getNoteAt(tune: Tune, sel: SelectedNote): ScoreNote | null {
  return tune.voices[sel.voiceIndex]?.measures[sel.measureIndex]?.notes[sel.noteIndex] ?? null;
}

/** 按 noteId 全局查找位置（roundtrip 后 id 重排时重新定位用） */
export function locateById(tune: Tune, noteId: number): SelectedNote | null {
  for (let v = 0; v < tune.voices.length; v++) {
    const voice = tune.voices[v];
    for (let m = 0; m < voice.measures.length; m++) {
      const idx = voice.measures[m].notes.findIndex((n) => n.id === noteId);
      if (idx >= 0) return { noteId, voiceIndex: v, measureIndex: m, noteIndex: idx };
    }
  }
  return null;
}

/** 展平某声部的所有音符为带位置的序列（按小节顺序） */
export function flattenVoice(tune: Tune, voiceIndex: number): SelectedNote[] {
  const voice = tune.voices[voiceIndex];
  if (!voice) return [];
  const out: SelectedNote[] = [];
  voice.measures.forEach((m, mi) => {
    m.notes.forEach((n, ni) => out.push({ noteId: n.id, voiceIndex, measureIndex: mi, noteIndex: ni }));
  });
  return out;
}

/**
 * 方向导航：left/right 在声部内前后移动，up/down 跨声部保持小节/音符位置。
 * 返回新的选中；到边界时停在原位（返回 null 表示无移动）。
 */
export function moveSelection(tune: Tune, sel: SelectedNote, dir: "left" | "right" | "up" | "down"): SelectedNote | null {
  if (dir === "left" || dir === "right") {
    const list = flattenVoice(tune, sel.voiceIndex);
    const cur = list.findIndex((x) => x.noteId === sel.noteId);
    if (cur < 0) return list.length > 0 ? list[0] : null;
    const next = dir === "left" ? cur - 1 : cur + 1;
    if (next < 0 || next >= list.length) return null;
    return list[next];
  }

  // up/down：跨声部，保持 measureIndex，noteIndex 尽量对齐
  const targetV = sel.voiceIndex + (dir === "up" ? -1 : 1);
  if (targetV < 0 || targetV >= tune.voices.length) return null;
  const targetMeasures = tune.voices[targetV].measures;
  if (targetMeasures.length === 0) return null;
  const mi = Math.min(sel.measureIndex, targetMeasures.length - 1);
  const targetNotes = targetMeasures[mi].notes;
  if (targetNotes.length === 0) {
    // 目标小节空 → 找该声部最近的有音符小节
    for (let d = 1; d < targetMeasures.length; d++) {
      for (const cand of [mi - d, mi + d]) {
        if (cand >= 0 && cand < targetMeasures.length && targetMeasures[cand].notes.length > 0) {
          const ni = Math.min(sel.noteIndex, targetMeasures[cand].notes.length - 1);
          return { noteId: targetMeasures[cand].notes[ni].id, voiceIndex: targetV, measureIndex: cand, noteIndex: ni };
        }
      }
    }
    return null;
  }
  const ni = Math.min(sel.noteIndex, targetNotes.length - 1);
  return { noteId: targetNotes[ni].id, voiceIndex: targetV, measureIndex: mi, noteIndex: ni };
}

export type NotePatch = Partial<
  Pick<ScoreNote, "duration" | "dots" | "chordSymbol" | "tieToNext" | "slurStart" | "slurEnd" | "tupletId" | "tupletIndex">
> & { pitches?: ScorePitch[]; isRest?: boolean };

/** 应用属性修改：按位置写回 draft.voices[v].measures[m].notes[n] */
export function patchNote(sel: SelectedNote, patch: NotePatch) {
  dispatchUpdateTune((draft) => {
    const n = draft.voices[sel.voiceIndex]?.measures[sel.measureIndex]?.notes[sel.noteIndex];
    if (!n) return;
    if (patch.pitches) n.pitches = patch.pitches;
    if (patch.isRest !== undefined) {
      n.isRest = patch.isRest;
      if (patch.isRest) {
        n.wholeMeasureRest = false;
        n.pitches = [];
        n.tieToNext = false;
        n.slurStart = false;
        n.slurEnd = false;
      }
    }
    if (patch.duration !== undefined) n.duration = patch.duration;
    if (patch.dots !== undefined) n.dots = patch.dots;
    if (patch.chordSymbol !== undefined) n.chordSymbol = patch.chordSymbol;
    if (patch.tieToNext !== undefined) n.tieToNext = patch.tieToNext;
    if (patch.slurStart !== undefined) n.slurStart = patch.slurStart;
    if (patch.slurEnd !== undefined) n.slurEnd = patch.slurEnd;
    if (patch.tupletId !== undefined) n.tupletId = patch.tupletId;
    if (patch.tupletIndex !== undefined) n.tupletIndex = patch.tupletIndex;
  });
}

/** 以等时值休止符替换当前音符（保持对位），并返回替换后的位置（id 由 roundtrip 重排，需重新定位） */
export function deleteSelectedNote(tune: Tune, sel: SelectedNote) {
  const note = getNoteAt(tune, sel);
  if (!note) return;
  const rest: ScoreNote = {
    ...note,
    isRest: true,
    wholeMeasureRest: false,
    pitches: [],
    chordSymbol: "",
    tieToNext: false,
    slurStart: false,
    slurEnd: false,
  };
  dispatchUpdateTune((draft) => {
    draft.voices[sel.voiceIndex].measures[sel.measureIndex].notes[sel.noteIndex] = rest;
  });
}
