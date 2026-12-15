// NotePicker — 音名 + 升降号 + 时值 → 向当前 measure 插入新音符
import React, { useEffect, useMemo, useState } from "react";
import { Button, Segmented, Space, Tag } from "antd";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import {
  useActiveVoice,
  useActiveMeasures,
  clearWholeMeasureRest,
  appendMeasureToAllVoices,
} from "./shared";
import type { Tune, ScoreCursor, ScoreNote, ScorePitch } from "@/modules/abc-sheet-generator/types";

// ABC 的 7 个自然音名
const NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"];

// 时值预设（以四分音符 duration=1 为基准）
const DURATIONS = [
  { label: "全", value: 4 },
  { label: "二分", value: 2 },
  { label: "四分", value: 1 },
  { label: "八分", value: 0.5 },
  { label: "十六分", value: 0.25 },
];

// 调号升降映射（简化：按 accidentals 数量给每个 step 基础偏移）
function baseAccidentalForKey(step: number, keyAccidentals: number): number {
  if (keyAccidentals === 0) return 0;
  // 简化近似：升号 key 里 C/E/A 升；降号 key 里 B/E/A/D/G 降
  // 但 effectiveAccidental 会被 parser 正确算 — 这里仅给图形化新音符一个合理默认
  if (keyAccidentals > 0) {
    // 大调升号出现在 F C G D A E B 顺序
    const sharpsMap = [5, 0, 4, 1, 5, 2, 6]; // step→是否被升
    return keyAccidentals > sharpsMap[step] ? 1 : 0;
  } else {
    const flatsMap = [3, 0, 4, 1, 5, 2, 6]; // step→是否被降
    return -(-keyAccidentals > flatsMap[step] ? 1 : 0);
  }
}

// 调号 → 主音 + 大调的 octave 基准（简化，让新音落在合理 octave）
function tonicStepForKey(keyAccidentals: number): number {
  // C G D A E B F# (sharp-major) vs F Bb Eb Ab Db Gb
  if (keyAccidentals >= 0) {
    return [0, 4, 1, 5, 2, 6, 3][keyAccidentals] ?? 0;
  }
  return [0, 5, 3, 0, 4, 2, 6][-keyAccidentals] ?? 0;
}

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  /** 谱面点击锚点：同步插入位置到所点小节/音符之后 */
  scoreCursor?: ScoreCursor | null;
  compact?: boolean;
}

const NotePicker: React.FC<Props> = ({ tune, activeVoiceIndex, onActiveVoiceChange, scoreCursor, compact = false }) => {
  const { voice, allVoices } = useActiveVoice(tune, activeVoiceIndex);
  const { measures } = useActiveMeasures(voice);

  const [cursorMeasure, setCursorMeasure] = useState<number>(() => measures.length);
  const [cursorOffset, setCursorOffset] = useState(0);
  const [pendingAcc, setPendingAcc] = useState<number>(0); // -2..2，用户显式加的临时记号
  const [pendingOctave] = useState(4);
  const [currentDuration, setCurrentDuration] = useState<number>(1);

  // 点谱面 → 把插入锚点拉到所点小节的所点音符之后。只在 seq 变化时认领，
  // 用户随后用「上/下一小节」或点当前小节音符手动调整的位置不会被覆盖。
  useEffect(() => {
    if (!scoreCursor) return;
    setCursorMeasure(scoreCursor.measureIndex);
    setCursorOffset(scoreCursor.noteIndex);
  }, [scoreCursor]);

  const options = useMemo(
    () => allVoices.map((v, i) => ({ label: v.name || `声部${i + 1}`, value: i })),
    [allVoices],
  );

  // 确保 cursorMeasure 合法
  const clampedMeasure = Math.max(0, Math.min(cursorMeasure, Math.max(0, measures.length - 1)));

  const insertNote = (letter: string) => {
    const step = NOTE_NAMES.indexOf(letter);
    if (step < 0) return;

    // 确定 octave：新音 > 当前 cursor 所在 measure 的音平均 octave 就保持，否则 +/-1
    const m = voice.measures[clampedMeasure];
    let octave = pendingOctave;
    if (m && m.notes.length > 0) {
      const avg =
        m.notes.reduce(
          (s, n) => s + (n.pitches[0]?.octave ?? pendingOctave),
          0,
        ) / m.notes.length;
      // 新音比平均高 → 相同 octave；更低 → octave -1（让步进落在自然音阶上）
      const tonicStep = tonicStepForKey(tune.key.accidentals);
      const diatonicNew = octave * 7 + step;
      const diatonicAvg = Math.round(avg) * 7 + tonicStep;
      if (diatonicNew < diatonicAvg - 4) octave = Math.round(avg);
      if (diatonicNew > diatonicAvg + 4) octave = Math.round(avg);
    }

    // effectiveAccidental = 显式 override（pendingAcc）或调号基础
    const effAcc = pendingAcc !== 0 ? pendingAcc : baseAccidentalForKey(step, tune.key.accidentals);

    // 简易 midi 估算（octave 4 的 C=60；半音表与调号/解析端一致）
    const midi = 12 * (octave + 1) + [0, 2, 4, 5, 7, 9, 11][step] + effAcc;

    const newPitch: ScorePitch = {
      step,
      octave,
      diatonic: octave * 7 + step,
      midi,
      explicitAccidental: pendingAcc !== 0 ? pendingAcc : null,
      effectiveAccidental: effAcc,
      showAccidental: pendingAcc !== 0,
    };

    dispatchUpdateTune((draft) => {
      const v = draft.voices[activeVoiceIndex];
      if (!v || v.measures.length === 0) return;

      // 没有 measure：空操作
      const measureIdx = Math.max(0, Math.min(clampedMeasure, v.measures.length - 1));
      const m = v.measures[measureIdx];
      clearWholeMeasureRest(v, m); // 新增小节里的 zN 占位符，插入前先腾空

      // 新 note 的 start：按 cursorOffset 在 measure 内的累计
      let start = m.start;
      for (let i = 0; i < Math.min(cursorOffset, m.notes.length); i++) {
        start += m.notes[i].duration;
      }

      const nextId = (v.notes.reduce((mx, n) => Math.max(mx, n.id), 0) || 0) + 1;
      const newNote: ScoreNote = {
        id: nextId,
        isRest: false,
        wholeMeasureRest: false,
        pitches: [newPitch],
        duration: currentDuration,
        dots: 0,
        tupletId: null,
        tupletIndex: 0,
        chordSymbol: "",
        tieToNext: false,
        slurStart: false,
        slurEnd: false,
        start,
        measureIndex: measureIdx,
      };

      // 插入当前 voice.notes 数组 + 当前 measure.notes 数组
      v.notes.splice(getGlobalNoteIndex(v, measureIdx, cursorOffset), 0, newNote);
      m.notes.splice(cursorOffset, 0, newNote);

      // 更新后续 notes 的 start
      let cursor = m.start;
      for (const n of m.notes) {
        n.start = cursor;
        cursor += n.duration;
      }

      // 自动下推 cursor
      setCursorOffset((off) => off + 1);
    });

    // 临时记号只生效一次
    setPendingAcc(0);
  };

  const insertRest = () => {
    dispatchUpdateTune((draft) => {
      const v = draft.voices[activeVoiceIndex];
      if (!v || v.measures.length === 0) return;
      const measureIdx = Math.max(0, Math.min(clampedMeasure, v.measures.length - 1));
      const m = v.measures[measureIdx];
      clearWholeMeasureRest(v, m);
      let start = m.start;
      for (let i = 0; i < Math.min(cursorOffset, m.notes.length); i++) start += m.notes[i].duration;
      const nextId = (v.notes.reduce((mx, n) => Math.max(mx, n.id), 0) || 0) + 1;
      const rest: ScoreNote = {
        id: nextId,
        isRest: true,
        wholeMeasureRest: false,
        pitches: [],
        duration: currentDuration,
        dots: 0,
        tupletId: null,
        tupletIndex: 0,
        chordSymbol: "",
        tieToNext: false,
        slurStart: false,
        slurEnd: false,
        start,
        measureIndex: measureIdx,
      };
      v.notes.splice(getGlobalNoteIndex(v, measureIdx, cursorOffset), 0, rest);
      m.notes.splice(cursorOffset, 0, rest);
      let cursor = m.start;
      for (const n of m.notes) {
        n.start = cursor;
        cursor += n.duration;
      }
    });
    setCursorOffset((off) => off + 1);
  };

  const nextMeasure = () => {
    setCursorOffset(0);
    // 如果当前 measure 有 notes 且 cursorOffset 在末尾 → 跳到下一个
    const m = voice.measures[clampedMeasure];
    if (m && cursorOffset >= m.notes.length && clampedMeasure < voice.measures.length - 1) {
      setCursorMeasure(clampedMeasure + 1);
    } else if (!m || clampedMeasure >= voice.measures.length - 1) {
      // 末尾 → 所有声部同步追加新小节。用 zN 承载：空小节 roundtrip 后会被 parser 吞掉。
      const appendedAt = voice.measures.length;
      dispatchUpdateTune((draft) => appendMeasureToAllVoices(draft));
      setCursorMeasure(appendedAt);
      setCursorOffset(0);
    }
  };

  const currentMeasure = voice.measures[clampedMeasure];
  const globalIndexHint = cursorOffset;

  return (
    <div className="abc-tools__note">
      {!compact && allVoices.length > 1 && (
        <div className="abc-tools__row">
          <span>声部：</span>
          <Segmented
            size="small"
            value={activeVoiceIndex}
            options={options}
            onChange={(v) => {
              onActiveVoiceChange(v as number);
              setCursorOffset(0);
              setCursorMeasure(0);
            }}
          />
        </div>
      )}

      <div className="abc-tools__row">
        <span>位置：</span>
        <Tag>第 {clampedMeasure + 1} 小节</Tag>
        <Tag>第 {globalIndexHint + 1} 音符后</Tag>
        <Button size="small" onClick={nextMeasure}>
          → 下一小节
        </Button>
        <Button
          size="small"
          onClick={() => setCursorMeasure(Math.max(0, clampedMeasure - 1))}
          disabled={clampedMeasure === 0}
        >
          上小节
        </Button>
      </div>

      <div className="abc-tools__row">
        <span>临时记号：</span>
        <Space size={4}>
          <Button size="small" onClick={() => setPendingAcc(-2)}>
            𝄫𝄫
          </Button>
          <Button size="small" onClick={() => setPendingAcc(-1)}>
            ♭
          </Button>
          <Button size="small" onClick={() => setPendingAcc(0)}>
            ♮
          </Button>
          <Button size="small" onClick={() => setPendingAcc(1)}>
            ♯
          </Button>
          <Button size="small" onClick={() => setPendingAcc(2)}>
            𝄪
          </Button>
        </Space>
        {pendingAcc !== 0 && <Tag color="blue">下次插入用 {pendingAcc > 0 ? `♯${pendingAcc}` : `♭${-pendingAcc}`}</Tag>}
      </div>

      <div className="abc-tools__row">
        <span>时值：</span>
        <Segmented
          size="small"
          value={currentDuration}
          options={DURATIONS.map((d) => ({ label: d.label, value: d.value }))}
          onChange={(v) => setCurrentDuration(v as number)}
        />
      </div>

      <div className="abc-tools__note-grid">
        {/* 一行 7 个音名 */}
        {NOTE_NAMES.map((n) => (
          <Button key={n} size="large" block onClick={() => insertNote(n)} className="abc-tools__note-btn">
            {n}
          </Button>
        ))}
      </div>

      <div className="abc-tools__row" style={{ marginTop: 8 }}>
        <Button size="small" onClick={insertRest}>
          插入休止符
        </Button>
        <span style={{ opacity: 0.6, fontSize: 12 }}>
          当前声部 {voice.notes.length} 个音符 / {voice.measures.length} 小节
        </span>
      </div>

      {/* 当前 measure 音符显示 */}
      {currentMeasure && currentMeasure.notes.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, opacity: 0.7 }}>
          当前小节：
          {currentMeasure.notes.map((n, i) => (
            <span key={i} style={{ marginRight: 6, cursor: "pointer" }} onClick={() => setCursorOffset(i)}>
              {n.isRest ? "z" : n.pitches.map((p) => ["C", "D", "E", "F", "G", "A", "B"][p.step]).join("/")}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

// —— 辅助：在 voice.notes 全局数组里定位第 N 个 measure 的第 O 个 note 的全局 index
function getGlobalNoteIndex(voice: Tune["voices"][number], measureIdx: number, offset: number): number {
  let idx = 0;
  for (let i = 0; i < measureIdx; i++) idx += voice.measures[i]?.notes.length ?? 0;
  return idx + offset;
}

export default NotePicker;
