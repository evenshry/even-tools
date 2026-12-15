// CanvasContextMenu — Canvas / Timeline 右键菜单
// 所有操作只改 measures[].notes（abcStringify / 渲染的权威源），
// UPDATE_TUNE 内部会 roundtrip 重同步 voice.notes，无需手工双写。
import React, { useEffect, useRef, useState } from "react";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import type { ScoreMeasure, ScoreNote, Tune, Voice } from "@/modules/abc-sheet-generator/types";

export interface CanvasContextMenuState {
  clientX: number;
  clientY: number;
  voiceIndex?: number;
  measureIndex?: number;
  hitNoteId?: number;
}

interface Props {
  state: CanvasContextMenuState | null;
  tune: Tune;
  onClose: () => void;
}

/** 在 immer draft 内取全局唯一的新 note id（扫描所有声部、所有数据源） */
function nextNoteIdDraft(draft: Tune): number {
  let mx = 0;
  for (const v of draft.voices) {
    for (const n of v.notes) mx = Math.max(mx, n.id);
    for (const m of v.measures) for (const n of m.notes) mx = Math.max(mx, n.id);
  }
  if (draft.notes) for (const n of draft.notes) mx = Math.max(mx, n.id);
  return mx + 1;
}

/** 构造一个占满整小节的休止符 */
function makeWholeRest(id: number, m: ScoreMeasure, chordSymbol = ""): ScoreNote {
  return {
    id,
    isRest: true,
    wholeMeasureRest: true,
    pitches: [],
    duration: m.beats,
    dots: 0,
    tupletId: null,
    tupletIndex: 0,
    chordSymbol,
    tieToNext: false,
    slurStart: false,
    slurEnd: false,
    start: m.start,
    measureIndex: m.index,
  };
}

/** 重排一个声部：小节 index/start 连续化 + 小节内音符 start 累计 + measureIndex 回写 */
function reflowVoice(v: Voice) {
  let cursor = 0;
  v.measures.forEach((m, i) => {
    m.index = i;
    m.start = cursor;
    cursor += m.beats;
    let inner = m.start;
    for (const n of m.notes) {
      n.measureIndex = i;
      n.start = inner;
      inner += n.duration;
    }
  });
  v.totalQuarters = cursor;
}

const CanvasContextMenu: React.FC<Props> = ({ state, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (!state) return;
    // 避免超出屏幕边缘
    let x = state.clientX;
    let y = state.clientY;
    const menuW = 220;
    const menuH = 280;
    if (x + menuW > window.innerWidth) x = window.innerWidth - menuW - 8;
    if (y + menuH > window.innerHeight) y = window.innerHeight - menuH - 8;
    setPos({ x, y });

    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [state, onClose]);

  if (!state) return null;

  const { voiceIndex: rawVoiceIndex, measureIndex, hitNoteId } = state;
  // voiceIndex 缺省时按 0（单声部/空白处右键）
  const voiceIndex = rawVoiceIndex ?? 0;
  const ctxLabel = hitNoteId
    ? `音符 ID ${hitNoteId}`
    : measureIndex !== undefined
    ? `第 ${measureIndex + 1} 小节`
    : "曲谱";

  // 删除音符 → 用同时值休止符原位替换（保持后面音符 start/对位不变）
  const doDeleteNote = () => {
    if (hitNoteId === undefined) return;
    dispatchUpdateTune((draft) => {
      for (const v of draft.voices) {
        for (const m of v.measures) {
          const idx = m.notes.findIndex((n) => n.id === hitNoteId);
          if (idx >= 0) {
            const orig = m.notes[idx];
            m.notes[idx] = {
              ...orig,
              isRest: true,
              wholeMeasureRest: false,
              pitches: [],
              slurStart: false,
              slurEnd: false,
              tieToNext: false,
            };
          }
        }
      }
    });
    onClose();
  };

  // 清空小节 → 整小节休止符
  const doClearMeasure = () => {
    if (measureIndex === undefined) return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[voiceIndex];
      const m = v?.measures[measureIndex];
      if (!m) return;
      const hadChord = m.notes.find((n) => n.chordSymbol)?.chordSymbol ?? "";
      m.notes = [makeWholeRest(nextNoteIdDraft(draft), m, hadChord)];
      reflowVoice(v);
    });
    onClose();
  };

  // 删除整个小节 → 对所有声部删除（小节是共享时间轴，删一个声部会让对位错位）
  const doDeleteMeasure = () => {
    if (measureIndex === undefined) return;
    dispatchUpdateTune((draft) => {
      for (const v of draft.voices) {
        if (!v.measures[measureIndex]) continue;
        v.measures.splice(measureIndex, 1);
        reflowVoice(v);
      }
    });
    onClose();
  };

  // 在指定声部的小节插入和弦：有音符 → 打在第一个音符上；空小节 → 插整小节休止符承载和弦
  const doInsertChord = (chord: string) => {
    if (measureIndex === undefined) return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[voiceIndex];
      const m = v?.measures[measureIndex];
      if (!m) return;
      if (m.notes.length > 0) {
        for (const n of m.notes) n.chordSymbol = "";
        m.notes[0].chordSymbol = chord;
      } else {
        m.notes = [makeWholeRest(nextNoteIdDraft(draft), m, chord)];
      }
      reflowVoice(v);
    });
    onClose();
  };

  const CHORD_QUICK = ["C", "D", "E", "F", "G", "A", "B", "Cm", "Dm", "Em", "Fm", "Gm", "Am", "C7", "D7", "G7"];

  return (
    <div
      ref={menuRef}
      className="abc-context-menu"
      style={{ position: "fixed", left: pos.x, top: pos.y }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="abc-context-menu__header">
        右键菜单 · {ctxLabel}
      </div>

      {hitNoteId !== undefined && hitNoteId > 0 && (
        <>
          <div className="abc-context-menu__section">音符操作</div>
          <div className="abc-context-menu__item danger" onClick={doDeleteNote}>
            🗑 删除该音符（变为等时值休止符）
          </div>
        </>
      )}

      {measureIndex !== undefined && (
        <>
          <div className="abc-context-menu__section">第 {measureIndex + 1} 小节</div>
          <div className="abc-context-menu__item" onClick={doClearMeasure}>
            🧹 清空小节（整小节休止符）
          </div>
          <div className="abc-context-menu__item danger" onClick={doDeleteMeasure}>
            🗑 删除整个小节（所有声部）
          </div>

          <div className="abc-context-menu__section">插入和弦</div>
          <div className="abc-context-menu__chords">
            {CHORD_QUICK.map((c) => (
              <button key={c} className="abc-context-menu__chord-btn" onClick={() => doInsertChord(c)}>
                {c}
              </button>
            ))}
          </div>
        </>
      )}

      {measureIndex === undefined && (
        <>
          <div className="abc-context-menu__section">整曲操作</div>
          <div className="abc-context-menu__item" onClick={onClose}>
            （点击谱面上的小节再右键）
          </div>
        </>
      )}

      <div className="abc-context-menu__footer">Esc 或点击空白处关闭</div>
    </div>
  );
};

export { nextNoteIdDraft as nextNoteId, makeWholeRest, reflowVoice };
export default CanvasContextMenu;
