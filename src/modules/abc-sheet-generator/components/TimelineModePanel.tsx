// TimelineModePanel — Timeline 三栏布局（专业模式 C 方案）
// 左 Palette（工具） + 中 Timeline（小节网格） + 右 Inspector（属性）
import React, { useState } from "react";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import type { Tune, ScorePitch } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
}

type SelectedTarget =
  | { type: "measure"; voiceIndex: number; measureIndex: number }
  | { type: "note"; voiceIndex: number; measureIndex: number; noteIndex: number }
  | null;

const NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
const DURATIONS = [
  { label: "1/16", value: 0.25 },
  { label: "1/8", value: 0.5 },
  { label: "1/4", value: 1 },
  { label: "1/2", value: 2 },
  { label: "1", value: 4 },
];

const CHORD_ROOTS = ["C", "D", "E", "F", "G", "A", "B"];
const CHORD_TYPES = ["", "m", "7", "maj7", "m7"];

const TimelineModePanel: React.FC<Props> = ({ tune, activeVoiceIndex, onActiveVoiceChange }) => {
  const [selected, setSelected] = useState<SelectedTarget>(null);
  const [activeDuration, setActiveDuration] = useState(1);

  const selectedVoice = selected ? tune.voices[selected.voiceIndex] : null;
  const selectedMeasure =
    selected && selectedVoice ? selectedVoice.measures[selected.measureIndex] : null;

  const insertNoteToMeasure = (noteName: string) => {
    if (!selected || selected.type !== "measure") return;
    const NOTE_STEP: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
    dispatchUpdateTune((draft) => {
      const voice = draft.voices[selected.voiceIndex];
      const notesInMeasure = voice.notes.filter((n) => n.measureIndex === selected.measureIndex);
      const lastStart = notesInMeasure.reduce((acc, n) => Math.max(acc, n.start), 0);
      const isLower = noteName.toLowerCase() === noteName;
      const upper = isLower ? noteName.toUpperCase() : noteName;
      const step = NOTE_STEP[upper] ?? 0;
      const octave = isLower ? 5 : 4;
      const newId = (voice.notes[voice.notes.length - 1]?.id ?? 0) + 1;
      const pitch: ScorePitch = {
        step,
        octave,
        diatonic: octave * 7 + step,
        midi: (octave + 1) * 12 + [0, 2, 4, 5, 7, 9, 11][step],
        explicitAccidental: null,
        effectiveAccidental: 0,
        showAccidental: false,
      };
      voice.notes.push({
        id: newId,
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
        start: lastStart,
        measureIndex: selected.measureIndex,
      });
    });
  };

  const insertChordToMeasure = (chord: string) => {
    if (!selected || selected.type !== "measure") return;
    dispatchUpdateTune((draft) => {
      const voice = draft.voices[selected.voiceIndex];
      // 找到当前 measure 末尾的音符，在那里加 chordSymbol
      const notesInMeasure = voice.notes.filter((n) => n.measureIndex === selected.measureIndex);
      if (notesInMeasure.length > 0) {
        notesInMeasure[0].chordSymbol = chord;
      } else {
        // 没音符，塞一个 dummy chord note（rest + chordSymbol）
        const newId = (voice.notes[voice.notes.length - 1]?.id ?? 0) + 1;
        voice.notes.push({
          id: newId,
          isRest: true,
          wholeMeasureRest: false,
          pitches: [],
          duration: 0,
          dots: 0,
          tupletId: null,
          tupletIndex: 0,
          chordSymbol: chord,
          tieToNext: false,
          slurStart: false,
          slurEnd: false,
          start: 0,
          measureIndex: selected.measureIndex,
        });
      }
    });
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
                onClick={() => onActiveVoiceChange(i)}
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
            {tune.title} · K:{tune.key.label} · M:{tune.meterLabel} · Q:{tune.tempo}
          </span>
        </div>

        <div className="abc-timeline__scroll">
          {tune.voices.map((voice, vIdx) => (
            <div key={vIdx} className="abc-tl-track">
              <div className="abc-tl-track-title">
                <span className="abc-tl-track-v">{voice.name || `声部 ${vIdx + 1}`}</span>
                <span className="abc-tl-track-info">
                  {voice.notes.filter((n) => !n.isRest).length} 音符 · {voice.measures.length} 小节
                </span>
              </div>
              <div className="abc-tl-measures">
                {voice.measures.map((_m, mIdx) => {
                  const isSelected =
                    selected?.type === "measure" &&
                    selected.voiceIndex === vIdx &&
                    selected.measureIndex === mIdx;
                  const chordSym =
                    voice.notes.find((n) => n.measureIndex === mIdx && n.chordSymbol)?.chordSymbol ?? "";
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
                        {voice.notes
                          .filter((n) => n.measureIndex === mIdx)
                          .map((n, nIdx) => {
                            const isNoteSel =
                              selected?.type === "note" &&
                              selected.voiceIndex === vIdx &&
                              selected.measureIndex === mIdx &&
                              selected.noteIndex === nIdx;
                            const label = n.isRest ? "z" : (n.pitches[0]?.step ?? "?");
                            return (
                              <span
                                key={n.id}
                                className={`abc-tl-note${isNoteSel ? " selected" : ""}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelected({
                                    type: "note",
                                    voiceIndex: vIdx,
                                    measureIndex: mIdx,
                                    noteIndex: nIdx,
                                  });
                                }}
                              >
                                {label}
                              </span>
                            );
                          })}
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
          {selected?.type === "note" &&
            `Inspector · 音符 ${selected.noteIndex + 1}（第 ${selected.measureIndex + 1} 小节）`}
          {!selected && "Inspector"}
        </div>
        <div className="abc-tl-ins-body">
          {selected?.type === "measure" && selectedMeasure && (
            <>
              <div className="abc-tl-ins-sec">和弦标记</div>
              <div className="abc-tl-ins-field">
                <label>设置本小节和弦</label>
                <select
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    dispatchUpdateTune((draft) => {
                      const v = draft.voices[selected.voiceIndex];
                      const first = v.notes.find((n) => n.measureIndex === selected.measureIndex);
                      if (first) first.chordSymbol = val;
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
              <div className="abc-tl-ins-sec">本小节音符 ({tune.voices[selected.voiceIndex].notes.filter((n) => n.measureIndex === selected.measureIndex).length})</div>
              <div className="abc-tl-note-list">
                {tune.voices[selected.voiceIndex].notes
                  .filter((n) => n.measureIndex === selected.measureIndex)
                  .map((n, idx) => (
                    <div key={n.id} className="abc-tl-note-item">
                      <span className="abc-tl-note-idx">{idx + 1}</span>
                      <span className="abc-tl-note-name">
                        {n.isRest ? "z" : (n.pitches[0]?.step ?? "?")}
                      </span>
                      <span className="abc-tl-note-dur">{n.duration}</span>
                      <div className="abc-tl-note-chk">
                        <label>
                          tie
                          <input
                            type="checkbox"
                            checked={!!n.tieToNext}
                            onChange={() => {
                              dispatchUpdateTune((draft) => {
                                const v = draft.voices[selected.voiceIndex];
                                const note = v.notes.find((nn) => nn.id === n.id);
                                if (note) note.tieToNext = !note.tieToNext;
                              });
                            }}
                          />
                        </label>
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
