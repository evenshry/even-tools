// TimelineModePanel — Timeline 三栏布局（专业模式 C 方案）
// 左 Palette（工具） + 中 Timeline（小节网格） + 右 Inspector（属性）
// 所有修改走 measures[].notes 权威源，UPDATE_TUNE 内部 roundtrip 重同步 voice.notes
import React, { useState } from "react";
import { App, Button } from "antd";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import { nextNoteId, makeWholeRest, reflowVoice } from "@/modules/abc-sheet-generator/components/CanvasContextMenu";
import { appendMeasureToAllVoices, clearWholeMeasureRest } from "./tools/shared";
import type { Tune, ScoreNote, ScorePitch } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  /** 试听音符（点击 Inspector 的试听按钮） */
  onPreviewNotes?: (midis: number[]) => void;
}

type SelectedTarget =
  | { type: "measure"; voiceIndex: number; measureIndex: number }
  | { type: "note"; voiceIndex: number; measureIndex: number; noteId: number }
  | null;

const NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
const STEP_SEMITONE = [0, 2, 4, 5, 7, 9, 11];
const DURATIONS = [
  { label: "1/16", value: 0.25 },
  { label: "1/8", value: 0.5 },
  { label: "1/4", value: 1 },
  { label: "1/2", value: 2 },
  { label: "1", value: 4 },
];

const CHORD_ROOTS = ["C", "D", "E", "F", "G", "A", "B"];
const CHORD_TYPES = ["", "m", "7", "maj7", "m7"];

const TimelineModePanel: React.FC<Props> = ({
  tune,
  activeVoiceIndex,
  onActiveVoiceChange,
  onPreviewNotes,
}) => {
  const { message: msg } = App.useApp();
  const [selected, setSelected] = useState<SelectedTarget>(null);
  const [activeDuration, setActiveDuration] = useState(1);

  // 所有声部同步追加小节（共享时间轴）；清空曲谱后也能从这里重新开始录入
  const addMeasure = () => {
    dispatchUpdateTune((draft) => appendMeasureToAllVoices(draft));
    const voiceIdx = Math.min(activeVoiceIndex, Math.max(0, tune.voices.length - 1));
    const measureIdx = tune.voices[voiceIdx]?.measures.length ?? 0;
    setSelected({ type: "measure", voiceIndex: voiceIdx, measureIndex: measureIdx });
    msg.success("已追加一个小节，点音名即可插入");
  };

  const hasAnyMeasure = tune.voices.some((v) => v.measures.length > 0);

  const selectedVoice = selected ? tune.voices[selected.voiceIndex] : null;
  const selectedMeasure =
    selected && selectedVoice ? selectedVoice.measures[selected.measureIndex] : null;

  // 选中的音符（按 id 定位，不受小节内重排影响）
  const selectedNote: ScoreNote | null = (() => {
    if (!selected || selected.type !== "note") return null;
    const v = tune.voices[selected.voiceIndex];
    const m = v?.measures[selected.measureIndex];
    return m?.notes.find((n) => n.id === selected.noteId) ?? null;
  })();

  const insertNoteToMeasure = (noteName: string) => {
    if (!selected || selected.type !== "measure") {
      msg.warning("请先在 Timeline 中点击一个目标小节");
      return;
    }
    const NOTE_STEP: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
    dispatchUpdateTune((draft) => {
      const voice = draft.voices[selected.voiceIndex];
      const m = voice.measures[selected.measureIndex];
      if (!m) return;
      clearWholeMeasureRest(voice, m); // 新增小节的 zN 占位，插入音符时腾空

      // 容量校验：已占用 + 新音符时长不得超过小节拍数
      const used = m.notes.reduce((s, n) => s + n.duration, 0);
      if (used + activeDuration > m.beats + 1e-6) {
        msg.warning(
          `第 ${m.index + 1} 小节剩余 ${(m.beats - used).toFixed(2)} 拍，放不下 ${activeDuration} 拍的音符（时值 ${activeDuration} = 四分音符的 ${activeDuration} 倍）`,
        );
        return;
      }

      const isLower = noteName.toLowerCase() === noteName;
      const upper = isLower ? noteName.toUpperCase() : noteName;
      const step = NOTE_STEP[upper] ?? 0;
      const octave = isLower ? 5 : 4;
      const pitch: ScorePitch = {
        step,
        octave,
        diatonic: octave * 7 + step,
        midi: (octave + 1) * 12 + STEP_SEMITONE[step],
        explicitAccidental: null,
        effectiveAccidental: 0,
        showAccidental: false,
      };
      const newNote: ScoreNote = {
        id: nextNoteId(draft),
        isRest: false,
        wholeMeasureRest: false,
        pitches: [pitch],
        duration: activeDuration,
        dots: 0,
        tupletId: null,
        tupletIndex: 0,
        chordSymbol: "",
        tieToNext: false,
        slurStart: false,
        slurEnd: false,
        start: m.start + used,
        measureIndex: m.index,
      };
      m.notes.push(newNote);
      voice.notes.push(newNote);
      reflowVoice(voice);
    });
  };

  const insertChordToMeasure = (chord: string) => {
    if (!selected || selected.type !== "measure") {
      msg.warning("请先在 Timeline 中点击一个目标小节");
      return;
    }
    dispatchUpdateTune((draft) => {
      const voice = draft.voices[selected.voiceIndex];
      const m = voice.measures[selected.measureIndex];
      if (!m) return;
      if (m.notes.length > 0) {
        for (const n of m.notes) n.chordSymbol = "";
        m.notes[0].chordSymbol = chord;
      } else {
        // 空小节：插入整小节休止符承载和弦（而不是 duration=0 的幽灵音符）
        m.notes = [makeWholeRest(nextNoteId(draft), m, chord)];
      }
      reflowVoice(voice);
    });
  };

  // 音符删除 → 等时值休止符原位替换
  const deleteSelectedNote = () => {
    if (!selectedNote) return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[selected!.voiceIndex];
      for (const m of v.measures) {
        const idx = m.notes.findIndex((n) => n.id === selectedNote.id);
        if (idx >= 0) {
          m.notes[idx] = { ...m.notes[idx], isRest: true, wholeMeasureRest: false, pitches: [], tieToNext: false, slurStart: false, slurEnd: false };
        }
      }
    });
  };

  // 音符时值调整（保持小节内其他音符不动；超容量时给出提示并拒绝）
  const changeSelectedDuration = (duration: number) => {
    if (!selected || selected.type !== "note") return;
    dispatchUpdateTune((draft) => {
      const v = draft.voices[selected.voiceIndex];
      const m = v.measures[selected.measureIndex];
      if (!m) return;
      const note = m.notes.find((n) => n.id === selected.noteId);
      if (!note) return;
      const others = m.notes.reduce((s, n) => (n.id === note.id ? s : s + n.duration), 0);
      if (others + duration > m.beats + 1e-6) {
        msg.warning(`本小节总拍数 ${m.beats}，调整后会是 ${others + duration} 拍，超出容量`);
        return;
      }
      note.duration = duration;
      reflowVoice(v);
    });
  };

  const previewSelectedNote = () => {
    if (!selectedNote || selectedNote.isRest || selectedNote.pitches.length === 0) return;
    onPreviewNotes?.(selectedNote.pitches.map((p) => p.midi));
  };

  return (
    <div className="abc-timeline">
      {/* LEFT PALETTE */}
      <div className="abc-timeline__palette">
        <div className="abc-tl-sec">
          <div className="abc-tl-sec__title">🎹 音符</div>
          <div className="abc-tl-note-grid">
            {NOTE_NAMES.map((n) => (
              <button
                key={n}
                className="abc-tl-note-btn"
                onClick={() => insertNoteToMeasure(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="abc-tl-note-grid" style={{ opacity: 0.55 }}>
            {NOTE_NAMES.map((n) => (
              <button
                key={n.toLowerCase()}
                className="abc-tl-note-btn"
                onClick={() => insertNoteToMeasure(n.toLowerCase())}
              >
                {n.toLowerCase()}
              </button>
            ))}
          </div>
          <div className="abc-tl-dur-row">
            {DURATIONS.map((d) => (
              <button
                key={d.value}
                className={`abc-tl-dur-btn${activeDuration === d.value ? " active" : ""}`}
                onClick={() => setActiveDuration(d.value)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 11, opacity: 0.6, marginTop: 4 }}>
            先点小节，再点音名插入；时值以四分音符为 1
          </div>
        </div>

        <div className="abc-tl-sec">
          <div className="abc-tl-sec__title">🎵 和弦</div>
          {CHORD_ROOTS.map((root) => (
            <div key={root} className="abc-tl-chord-group">
              {CHORD_TYPES.map((t) => (
                <button
                  key={root + t}
                  className="abc-tl-chord-btn"
                  onClick={() => insertChordToMeasure(root + t)}
                >
                  {root}
                  {t}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="abc-tl-sec">
          <div className="abc-tl-sec__title">声部</div>
          <div className="abc-tl-voices">
            {tune.voices.map((v, i) => (
              <div
                key={i}
                className={`abc-tl-voice-row${activeVoiceIndex === i ? " active" : ""}`}
                onClick={() => {
                  onActiveVoiceChange(i);
                  setSelected(null);
                }}
              >
                {v.name || `声部 ${i + 1}`} · {v.clef || "treble"}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CENTER TIMELINE */}
      <div className="abc-timeline__center">
        <div className="abc-timeline__topbar">
          <span className="abc-tl-info">
            {tune.title || "未命名曲谱"} · K:{tune.key.label} · M:{tune.meterLabel} · Q:{tune.tempo}
          </span>
          <Button size="small" type="primary" ghost onClick={addMeasure}>
            ＋ 新增小节
          </Button>
        </div>

        <div className="abc-timeline__scroll">
          {!hasAnyMeasure && (
            <div style={{ textAlign: "center", padding: "48px 16px", opacity: 0.8 }}>
              <div style={{ fontSize: 44, opacity: 0.3, marginBottom: 12 }}>＋</div>
              <div style={{ marginBottom: 12 }}>还没有小节，先加一个小节再录入音符</div>
              <Button size="small" type="primary" onClick={addMeasure}>
                新增一个小节
              </Button>
            </div>
          )}
          {tune.voices.map((voice, vIdx) => (
            <div key={vIdx} className="abc-tl-track">
              <div className="abc-tl-track-title">
                <span className="abc-tl-track-v">{voice.name || `声部 ${vIdx + 1}`}</span>
                <span className="abc-tl-track-info">
                  {voice.notes.filter((n) => !n.isRest).length} 音符 · {voice.measures.length} 小节
                </span>
              </div>
              <div className="abc-tl-measures">
                {voice.measures.map((m, mIdx) => {
                  const isSelected =
                    selected?.type === "measure" &&
                    selected.voiceIndex === vIdx &&
                    selected.measureIndex === mIdx;
                  const chordSym = m.notes.find((n) => n.chordSymbol)?.chordSymbol ?? "";
                  const usedBeats = m.notes.reduce((s, n) => s + n.duration, 0);
                  const overflow = usedBeats > m.beats + 1e-6;
                  return (
                    <div
                      key={mIdx}
                      className={`abc-tl-measure${isSelected ? " selected" : ""}`}
                      onClick={() =>
                        setSelected({ type: "measure", voiceIndex: vIdx, measureIndex: mIdx })
                      }
                    >
                      <span className="abc-tl-m-num">{mIdx + 1}</span>
                      {chordSym && <div className="abc-tl-chord-sym">{chordSym}</div>}
                      <div className="abc-tl-notes-row">
                        {m.notes.map((n) => {
                          const isNoteSel =
                            selected?.type === "note" &&
                            selected.voiceIndex === vIdx &&
                            selected.measureIndex === mIdx &&
                            selected.noteId === n.id;
                          const label = n.isRest
                            ? "z"
                            : n.pitches.map((p) => NOTE_NAMES[p.step] ?? "?").join("/");
                          return (
                            <span
                              key={n.id}
                              className={`abc-tl-note${isNoteSel ? " selected" : ""}${n.isRest ? " is-rest" : ""}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelected({
                                  type: "note",
                                  voiceIndex: vIdx,
                                  measureIndex: mIdx,
                                  noteId: n.id,
                                });
                              }}
                            >
                              {label}
                            </span>
                          );
                        })}
                        {overflow && <span title="本小节音符总时值超过拍数">⚠️</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT INSPECTOR */}
      <div className="abc-timeline__inspector">
        <div className="abc-tl-ins-title">
          {selected?.type === "measure" && `Inspector · 第 ${selected.measureIndex + 1} 小节`}
          {selected?.type === "note" && `Inspector · 音符（第 ${selected.measureIndex + 1} 小节）`}
          {!selected && "Inspector"}
        </div>
        <div className="abc-tl-ins-body">
          {selected?.type === "note" && selectedNote && (
            <>
              <div className="abc-tl-ins-sec">音符属性</div>
              <div className="abc-tl-ins-field">
                <label>音名</label>
                <span>
                  {selectedNote.isRest
                    ? "休止符"
                    : selectedNote.pitches.map((p) => NOTE_NAMES[p.step] ?? "?").join("/")}
                </span>
              </div>
              <div className="abc-tl-ins-field">
                <label>时值（四分=1）</label>
                <select
                  value={DURATIONS.some((d) => d.value === selectedNote.duration) ? selectedNote.duration : ""}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0) changeSelectedDuration(v);
                  }}
                >
                  {!DURATIONS.some((d) => d.value === selectedNote.duration) && (
                    <option value={selectedNote.duration}>{selectedNote.duration}</option>
                  )}
                  {DURATIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="abc-tl-ins-field">
                <label>延音线（tie 到下一音）</label>
                <input
                  type="checkbox"
                  checked={!!selectedNote.tieToNext}
                  onChange={() => {
                    const noteId = selectedNote.id;
                    dispatchUpdateTune((draft) => {
                      const v = draft.voices[selected!.voiceIndex];
                      for (const m of v.measures) {
                        const note = m.notes.find((nn) => nn.id === noteId);
                        if (note) {
                          note.tieToNext = !note.tieToNext;
                          return;
                        }
                      }
                    });
                  }}
                />
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                <button
                  className="abc-tl-chord-btn"
                  onClick={previewSelectedNote}
                  disabled={selectedNote.isRest || selectedNote.pitches.length === 0}
                >
                  🔊 试听
                </button>
                <button className="abc-tl-chord-btn" onClick={deleteSelectedNote}>
                  🗑 删除（变休止符）
                </button>
              </div>
            </>
          )}

          {selected?.type === "measure" && selectedMeasure && (
            <>
              <div className="abc-tl-ins-sec">和弦标记</div>
              <div className="abc-tl-ins-field">
                <label>设置本小节和弦</label>
                <select
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const vIdx = selected.voiceIndex;
                    const mIdx = selected.measureIndex;
                    dispatchUpdateTune((draft) => {
                      const v = draft.voices[vIdx];
                      const m = v.measures[mIdx];
                      if (!m) return;
                      if (m.notes.length > 0) {
                        for (const n of m.notes) n.chordSymbol = "";
                        m.notes[0].chordSymbol = val;
                      } else {
                        m.notes = [makeWholeRest(nextNoteId(draft), m, val)];
                      }
                      reflowVoice(v);
                    });
                  }}
                >
                  <option value="">（选择和弦）</option>
                  {CHORD_ROOTS.flatMap((r) =>
                    CHORD_TYPES.map((t) => (
                      <option key={r + t} value={r + t}>
                        {r}
                        {t}
                      </option>
                    )),
                  )}
                </select>
              </div>
              <div className="abc-tl-ins-sec">
                本小节音符 ({selectedMeasure.notes.length}) · 拍数 {selectedMeasure.beats}
              </div>
              <div className="abc-tl-note-list">
                {selectedMeasure.notes.map((n, idx) => (
                  <div key={n.id} className="abc-tl-note-item">
                    <span className="abc-tl-note-idx">{idx + 1}</span>
                    <span className="abc-tl-note-name">
                      {n.isRest ? "z" : (NOTE_NAMES[n.pitches[0]?.step ?? 0] ?? "?")}
                    </span>
                    <span className="abc-tl-note-dur">{n.duration}</span>
                    <div
                      className="abc-tl-note-chk"
                      style={{ display: "flex", gap: 4 }}
                    >
                      <button
                        className="abc-tl-chord-btn"
                        title="试听该音符"
                        onClick={() => {
                          if (!n.isRest && n.pitches.length > 0) {
                            onPreviewNotes?.(n.pitches.map((p) => p.midi));
                          }
                        }}
                        disabled={n.isRest || n.pitches.length === 0}
                      >
                        🔊
                      </button>
                      <button
                        className="abc-tl-chord-btn"
                        title="删除该音符（变为等时值休止符）"
                        onClick={() => {
                          const noteId = n.id;
                          const vIdx = selected.voiceIndex;
                          dispatchUpdateTune((draft) => {
                            const v = draft.voices[vIdx];
                            for (const m of v.measures) {
                              const idx2 = m.notes.findIndex((nn) => nn.id === noteId);
                              if (idx2 >= 0) {
                                m.notes[idx2] = {
                                  ...m.notes[idx2],
                                  isRest: true,
                                  wholeMeasureRest: false,
                                  pitches: [],
                                  tieToNext: false,
                                  slurStart: false,
                                  slurEnd: false,
                                };
                              }
                            }
                          });
                        }}
                      >
                        🗑
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {!selected && (
            <div className="abc-tl-ins-empty">
              <div style={{ fontSize: 40, opacity: 0.3, marginBottom: 12 }}>⏱</div>
              <div>点击 Timeline 上的小节或音符</div>
              <div style={{ opacity: 0.6, fontSize: 12, marginTop: 6 }}>右侧会显示该对象的属性</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TimelineModePanel;
