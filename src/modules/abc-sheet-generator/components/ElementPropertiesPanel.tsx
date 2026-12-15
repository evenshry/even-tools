// ElementPropertiesPanel —— 可视化模式右上固定属性面板
// 左键点谱面音符 → 选中 → 面板显示该音符属性，可改音高/时值/附点/和弦/连线/休止，
// 并提供上下左右方向导航按钮，在谱面上移动选中元素。
import React from "react";
import { Button, Checkbox, Divider, InputNumber, Select, Space, Tag, Tooltip } from "antd";
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  CloseOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import type { ScoreNote, SelectedNote, Tune } from "@/modules/abc-sheet-generator/types";
import {
  deleteSelectedNote,
  getNoteAt,
  makePitch,
  moveSelection,
  patchNote,
} from "@/modules/abc-sheet-generator/utils/selectionNav";

interface Props {
  tune: Tune;
  selected: SelectedNote;
  onSelect: (sel: SelectedNote | null) => void;
  onClose: () => void;
}

const STEP_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
const DURATION_OPTIONS = [
  { label: "全音符", value: 4 },
  { label: "二分", value: 2 },
  { label: "四分", value: 1 },
  { label: "八分", value: 0.5 },
  { label: "十六分", value: 0.25 },
  { label: "三十二分", value: 0.125 },
];
const ACC_OPTIONS = [
  { label: "♮", value: 0 },
  { label: "♯", value: 1 },
  { label: "𝄪", value: 2 },
  { label: "♭", value: -1 },
  { label: "𝄫", value: -2 },
];

const ElementPropertiesPanel: React.FC<Props> = ({ tune, selected, onSelect, onClose }) => {
  const note: ScoreNote | null = getNoteAt(tune, selected);
  if (!note) return null;

  const loc = `声部 ${selected.voiceIndex + 1} · 第 ${selected.measureIndex + 1} 小节 · 第 ${selected.noteIndex + 1} 音`;
  const pitch = note.pitches[0];
  const hasPitch = !note.isRest && !!pitch;

  const nav = (dir: "left" | "right" | "up" | "down") => {
    const next = moveSelection(tune, selected, dir);
    if (next) onSelect(next);
  };

  const setPitch = (which: number, next: { step?: number; octave?: number; acc?: number }) => {
    if (note.isRest || !note.pitches.length) return;
    const pitches = note.pitches.map((p, i) => {
      if (i !== which) return p;
      const chosenAcc = next.acc ?? (p.explicitAccidental ?? p.effectiveAccidental);
      return makePitch(
        next.step ?? p.step,
        next.octave ?? p.octave,
        chosenAcc,
        next.acc === 0, // 用户主动选了 ♮ → 写 "="，否则调号内的升/降音还原不了
      );
    });
    patchNote(selected, { pitches });
  };

  const addPitch = () => {
    if (note.isRest) return;
    const last = note.pitches[note.pitches.length - 1];
    const nextPitch = last
      ? makePitch(Math.min(6, last.step + 2), last.octave, 0)
      : makePitch(0, 4, 0);
    patchNote(selected, { pitches: [...note.pitches, nextPitch] });
  };

  const removePitch = () => {
    if (note.pitches.length <= 1) return;
    patchNote(selected, { pitches: note.pitches.slice(0, -1) });
  };

  const toggleRest = (checked: boolean) => {
    if (checked) {
      patchNote(selected, { isRest: true });
    } else {
      // 取消休止：整小节休止符和小休止符都还原成一个 C4 四分音符
      patchNote(selected, {
        isRest: false,
        pitches: [makePitch(0, 4, 0)],
        duration: note.wholeMeasureRest ? 1 : note.duration,
      });
    }
  };

  return (
    <div className="abc-element-props" onMouseDown={(e) => e.stopPropagation()}>
      <div className="abc-element-props__head">
        <span className="abc-element-props__title">元素属性</span>
        <Tooltip title="关闭">
          <Button type="text" size="small" icon={<CloseOutlined />} onClick={onClose} />
        </Tooltip>
      </div>

      <div className="abc-element-props__loc">{loc}</div>

      {/* 方向导航：在谱面上移动选中元素 */}
      <div className="abc-element-props__nav">
        <span className="abc-element-props__label">光标</span>
        <Space size={2}>
          <Tooltip title="上一个音符（←）">
            <Button size="small" icon={<ArrowLeftOutlined />} onClick={() => nav("left")} />
          </Tooltip>
          <Tooltip title="上一个声部（↑）">
            <Button size="small" icon={<ArrowUpOutlined />} onClick={() => nav("up")} />
          </Tooltip>
          <Tooltip title="下一个声部（↓）">
            <Button size="small" icon={<ArrowDownOutlined />} onClick={() => nav("down")} />
          </Tooltip>
          <Tooltip title="下一个音符（→）">
            <Button size="small" icon={<ArrowRightOutlined />} onClick={() => nav("right")} />
          </Tooltip>
        </Space>
        <span className="abc-element-props__hint">←→ 音符 · ↑↓ 声部</span>
      </div>

      <Divider style={{ margin: "8px 0" }} />

      <div className="abc-element-props__row">
        <span className="abc-element-props__label">类型</span>
        <Checkbox checked={note.isRest} onChange={(e) => toggleRest(e.target.checked)}>
          休止符
        </Checkbox>
        {note.wholeMeasureRest && <Tag color="orange">整小节</Tag>}
        {!note.isRest && note.pitches.length > 1 && <Tag color="blue">和弦 {note.pitches.length}</Tag>}
      </div>

      <div className="abc-element-props__row">
        <span className="abc-element-props__label">时值</span>
        <Select
          size="small"
          style={{ width: 110 }}
          value={note.duration}
          options={DURATION_OPTIONS}
          onChange={(v) => patchNote(selected, { duration: v })}
        />
        <span className="abc-element-props__label">附点</span>
        <InputNumber
          size="small"
          min={0}
          max={2}
          style={{ width: 52 }}
          value={note.dots}
          onChange={(v) => patchNote(selected, { dots: v ?? 0 })}
        />
      </div>

      {hasPitch && (
        <>
          <div className="abc-element-props__section">音高</div>
          {note.pitches.map((p, i) => (
            <div className="abc-element-props__pitch" key={i}>
              <Select
                size="small"
                style={{ width: 58 }}
                value={p.step}
                options={STEP_NAMES.map((n, idx) => ({ label: n, value: idx }))}
                onChange={(v) => setPitch(i, { step: v })}
              />
              <Select
                size="small"
                style={{ width: 60 }}
                value={p.explicitAccidental ?? p.effectiveAccidental}
                options={ACC_OPTIONS}
                onChange={(v) => setPitch(i, { acc: v })}
              />
              <InputNumber
                size="small"
                min={1}
                max={7}
                style={{ width: 56 }}
                value={p.octave}
                onChange={(v) => setPitch(i, { octave: v ?? 4 })}
              />
              <Tag style={{ margin: 0 }}>♩{p.midi}</Tag>
            </div>
          ))}
          <div className="abc-element-props__row">
            <Button size="small" onClick={addPitch} disabled={note.pitches.length >= 4}>
              + 加和弦音
            </Button>
            <Button size="small" onClick={removePitch} disabled={note.pitches.length <= 1}>
              − 移除
            </Button>
          </div>
        </>
      )}

      <Divider style={{ margin: "8px 0" }} />

      <div className="abc-element-props__row">
        <span className="abc-element-props__label">和弦名</span>
        <ChordNameInput value={note.chordSymbol} onChange={(v) => patchNote(selected, { chordSymbol: v })} />
      </div>

      <div className="abc-element-props__row">
        <Checkbox checked={note.tieToNext} onChange={(e) => patchNote(selected, { tieToNext: e.target.checked })}>
          延音线 tie
        </Checkbox>
      </div>
      <div className="abc-element-props__row">
        <Checkbox checked={note.slurStart} onChange={(e) => patchNote(selected, { slurStart: e.target.checked })}>
          连线起
        </Checkbox>
        <Checkbox checked={note.slurEnd} onChange={(e) => patchNote(selected, { slurEnd: e.target.checked })}>
          连线止
        </Checkbox>
      </div>

      <div className="abc-element-props__row abc-element-props__danger">
        <Button size="small" danger icon={<DeleteOutlined />} onClick={() => deleteSelectedNote(tune, selected)}>
          删除为休止符
        </Button>
      </div>
    </div>
  );
};

/** 和弦名用受控 input（antd Input 在此按需引入，避免整包图标冗余） */
const ChordNameInput: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  return (
    <input
      className="abc-element-props__input"
      value={draft}
      placeholder="如 Am / G7"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onChange(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
};

export default ElementPropertiesPanel;
