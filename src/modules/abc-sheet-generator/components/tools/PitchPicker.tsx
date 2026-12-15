// PitchPicker — 钢琴卷帘键盘视觉选音（简化：一个八度，支持升/降 + octave 切换）
import React, { useState } from "react";
import { Button, Segmented, Tag } from "antd";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import { clearWholeMeasureRest } from "./shared";
import type { Tune, ScoreCursor, ScoreNote, ScorePitch } from "@/modules/abc-sheet-generator/types";

// C Db D Eb E F F# G Ab A Bb B
const WHITE_KEYS: { step: number; label: string; accidental: number }[] = [
  { step: 0, label: "C", accidental: 0 },
  { step: 2, label: "D", accidental: 0 },
  { step: 4, label: "E", accidental: 0 },
  { step: 5, label: "F", accidental: 0 },
  { step: 7, label: "G", accidental: 0 },
  { step: 9, label: "A", accidental: 0 },
  { step: 11, label: "B", accidental: 0 },
];
const BLACK_KEYS: { step: number; label: string; accidental: number }[] = [
  { step: 1, label: "C♯", accidental: 1 },
  { step: 3, label: "D♯", accidental: 1 },
  { step: 6, label: "F♯", accidental: 1 },
  { step: 8, label: "G♯", accidental: 1 },
  { step: 10, label: "A♯", accidental: 1 },
];

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  scoreCursor?: ScoreCursor | null;
}

const PitchPicker: React.FC<Props> = ({ activeVoiceIndex, scoreCursor }) => {
  const [octave, setOctave] = useState(4);
  const [currentDuration, setCurrentDuration] = useState(1);
  const [pendingOctaveShift, setPendingOctaveShift] = useState(0);

  const stepToNoteName = (midiStep: number): string => {
    const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
    return names[midiStep];
  };

  const playAndInsert = (midi: number, effAcc: number, explicitAcc: number | null) => {
    const step = midi % 12;
    const realOctave = Math.floor(midi / 12) - 1;

    // diatonic: 这里简化 step 用 pitch letter 编号 + octave * 7
    // 先算 step（白键 index 0-6）
    const LETTER_MAP: Record<number, number> = { 0: 0, 1: 0, 2: 1, 3: 1, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5, 11: 6 };
    const letterStep = LETTER_MAP[step];

    const pitch: ScorePitch = {
      step: letterStep,
      octave: realOctave,
      diatonic: realOctave * 7 + letterStep,
      midi,
      explicitAccidental: explicitAcc,
      effectiveAccidental: effAcc,
      showAccidental: explicitAcc != null,
    };

    dispatchUpdateTune((draft) => {
      const v = draft.voices[activeVoiceIndex];
      if (!v || v.measures.length === 0) return;
      // 跟随谱面点击锚点；没点过谱面时维持原来的「末尾插入」
      const measureIdx = Math.max(
        0,
        Math.min(scoreCursor?.measureIndex ?? v.measures.length - 1, v.measures.length - 1),
      );
      const m = v.measures[measureIdx];
      clearWholeMeasureRest(v, m);
      const insertAt = Math.max(
        0,
        Math.min(scoreCursor?.noteIndex ?? m.notes.length, m.notes.length),
      );
      let nextId = 1;
      for (const vv of draft.voices) for (const n of vv.notes) nextId = Math.max(nextId, n.id + 1);
      let start = m.start;
      for (let i = 0; i < insertAt; i++) start += m.notes[i].duration;
      const newNote: ScoreNote = {
        id: nextId,
        isRest: false,
        wholeMeasureRest: false,
        pitches: [pitch],
        duration: currentDuration,
        dots: 0,
        tupletId: null,
        tupletIndex: 0,
        chordSymbol: "",
        tieToNext: false,
        slurStart: false,
        slurEnd: false,
        start,
        measureIndex: m.index,
      };
      m.notes.splice(insertAt, 0, newNote);
      v.notes.push(newNote); // roundtrip 会重排三份数据源，这里只需保证对象进到 draft
    });
  };

  const handleKey = (midi: number, isBlack: boolean) => {
    const effAcc = isBlack ? 1 : 0; // 黑键当作升号
    const explicitAcc = isBlack ? 1 : 0;
    playAndInsert(midi + pendingOctaveShift * 12, effAcc, explicitAcc);
  };

  const renderedOctave = octave + pendingOctaveShift;

  return (
    <div className="abc-tools__pitch">
      <div className="abc-tools__row">
        <span>octave：</span>
        <Segmented
          size="small"
          value={octave}
          options={[
            { label: "C3", value: 3 },
            { label: "C4", value: 4 },
            { label: "C5", value: 5 },
          ]}
          onChange={(v) => setOctave(v as number)}
        />
        <Button size="small" onClick={() => setPendingOctaveShift(-1)}>
          低八度 ↓
        </Button>
        <Button size="small" onClick={() => setPendingOctaveShift(1)}>
          高八度 ↑
        </Button>
        <Button size="small" onClick={() => setPendingOctaveShift(0)}>
          复位
        </Button>
        {pendingOctaveShift !== 0 && <Tag color="blue">偏移 {pendingOctaveShift > 0 ? "+" : ""}{pendingOctaveShift}</Tag>}
      </div>

      <div className="abc-tools__row">
        <span>时值：</span>
        <Segmented
          size="small"
          value={currentDuration}
          options={[
            { label: "四分", value: 1 },
            { label: "八分", value: 0.5 },
            { label: "十六分", value: 0.25 },
          ]}
          onChange={(v) => setCurrentDuration(v as number)}
        />
      </div>

      {/* 钢琴键盘：7 白键 + 5 黑键，黑键绝对定位 */}
      <div
        className="abc-tools__piano"
        style={{
          position: "relative",
          width: 280,
          height: 90,
          userSelect: "none",
        }}
      >
        {WHITE_KEYS.map((k) => {
          const midi = (renderedOctave + 1) * 12 + k.step;
          return (
            <button
              key={k.step}
              className="abc-tools__piano-white"
              style={{
                position: "absolute",
                left: `${(k.step / 12) * 100}%`,
                width: `${100 / 7}%`,
                height: "100%",
                border: "1px solid #555",
                borderTop: "none",
                borderRadius: "0 0 4px 4px",
                background: "#fff",
                cursor: "pointer",
                fontSize: 11,
                paddingTop: 5,
              }}
              onClick={() => handleKey(midi, false)}
            >
              {stepToNoteName(midi % 12)}
            </button>
          );
        })}
        {BLACK_KEYS.map((k) => {
          const midi = (renderedOctave + 1) * 12 + k.step;
          const whiteKeysSeen = WHITE_KEYS.filter((w) => w.step < k.step).length;
          const leftPct = (whiteKeysSeen / 7) * 100 - 7; // 相对当前白键往前偏移一点
          return (
            <button
              key={k.step}
              className="abc-tools__piano-black"
              style={{
                position: "absolute",
                left: `${leftPct}%`,
                width: `${14 / 7}%`,
                height: "60%",
                border: "none",
                borderRadius: "0 0 3px 3px",
                background: "#222",
                color: "#fff",
                cursor: "pointer",
                fontSize: 9,
                zIndex: 2,
              }}
              onClick={() => handleKey(midi, true)}
            />
          );
        })}
      </div>
      <div style={{ fontSize: 11, opacity: 0.6, marginTop: 4 }}>
        点击琴键 → 向谱面所点位置（未点则末尾）加一个音符
      </div>
      <div style={{ fontSize: 11, opacity: 0.5 }}>
        ⓘ 简化实现：黑键自动带升号；如需还原或降号请用 NotePicker
      </div>
    </div>
  );
};

export default PitchPicker;
