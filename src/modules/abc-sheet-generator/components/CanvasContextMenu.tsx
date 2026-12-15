// CanvasContextMenu — Canvas / Timeline 右键菜单
import React, { useEffect, useRef, useState } from "react";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import type { Tune } from "@/modules/abc-sheet-generator/types";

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

const CanvasContextMenu: React.FC<Props> = ({ state, tune: _tune, onClose }) => {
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

  const { voiceIndex, measureIndex, hitNoteId } = state;
  const ctxLabel = hitNoteId
    ? `音符 ID ${hitNoteId}`
    : measureIndex !== undefined
    ? `第 ${measureIndex + 1} 小节`
    : "曲谱";

  const doDeleteMeasure = () => {
    if (voiceIndex === undefined || measureIndex === undefined) return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[voiceIndex];
      // 删掉本小节的 notes 和 measures 条目
      v.notes = v.notes.filter((n) => n.measureIndex !== measureIndex);
      // 重排后续 measureIndex / start
      v.notes.forEach((n) => {
        if (n.measureIndex > measureIndex) n.measureIndex -= 1;
      });
      if (v.measures[measureIndex]) v.measures.splice(measureIndex, 1);
      v.measures.forEach((m, i) => { m.index = i; });
    });
    onClose();
  };

  const doClearMeasure = () => {
    if (voiceIndex === undefined || measureIndex === undefined) return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[voiceIndex];
      v.notes = v.notes.filter((n) => n.measureIndex !== measureIndex);
    });
    onClose();
  };

  const doDeleteNote = () => {
    if (hitNoteId === undefined) return;
    dispatchUpdateTune((draft) => {
      for (const v of draft.voices) {
        v.notes = v.notes.filter((n) => n.id !== hitNoteId);
      }
    });
    onClose();
  };

  const doInsertChord = (chord: string) => {
    if (voiceIndex === undefined || measureIndex === undefined) return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[voiceIndex];
      // 找到本小节第一个 note 塞 chordSymbol
      const first = v.notes.find((n) => n.measureIndex === measureIndex);
      if (first) first.chordSymbol = chord;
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
            🗑 删除该音符
          </div>
        </>
      )}

      {measureIndex !== undefined && (
        <>
          <div className="abc-context-menu__section">第 {measureIndex + 1} 小节</div>
          <div className="abc-context-menu__item" onClick={doClearMeasure}>
            🧹 清空小节内音符
          </div>
          <div className="abc-context-menu__item danger" onClick={doDeleteMeasure}>
            🗑 删除整个小节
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

export default CanvasContextMenu;
