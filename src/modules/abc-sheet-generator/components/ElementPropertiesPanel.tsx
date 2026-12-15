// ElementPropertiesPanel —— 可视化模式右上固定编辑面板（统一入口）
// 四个分区：音符 / 和弦 / 歌词 / 钢琴（原浮动工具）+ 属性（选中元素的属性编辑与方向导航）。
// 左键点谱面音符 → 选中并自动切到「属性」；插入类分区用 scoreCursor 定位到所点位置。
import React, { useEffect, useState } from "react";
import { Button, Checkbox, Divider, InputNumber, Select, Space, Tabs, Tag, Tooltip } from "antd";
import {
  ArrowDownOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  CloseOutlined,
  DeleteOutlined,
} from "@ant-design/icons";
import type { ScoreCursor, ScoreNote, SelectedNote, Tune } from "@/modules/abc-sheet-generator/types";
import {
  deleteSelectedNote,
  getNoteAt,
  makePitch,
  moveSelection,
  patchNote,
} from "@/modules/abc-sheet-generator/utils/selectionNav";
import NotePicker from "@/modules/abc-sheet-generator/components/tools/NotePicker";
import ChordPalette from "@/modules/abc-sheet-generator/components/tools/ChordPalette";
import LyricInput from "@/modules/abc-sheet-generator/components/tools/LyricInput";
import PitchPicker from "@/modules/abc-sheet-generator/components/tools/PitchPicker";

interface Props {
  tune: Tune;
  selected: SelectedNote | null;
  onSelect: (sel: SelectedNote | null) => void;
  onClose: () => void;
  scoreCursor: ScoreCursor | null;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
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

const ElementPropertiesPanel: React.FC<Props> = ({
  tune,
  selected,
  onSelect,
  onClose,
  scoreCursor,
  activeVoiceIndex,
  onActiveVoiceChange,
}) => {
  const [tab, setTab] = useState("props");
  const note: ScoreNote | null = selected ? getNoteAt(tune, selected) : null;

  // 左键点谱面选中音符 → 自动切回「属性」分区，省得用户手动找。
  // 只在 noteId 变化时触发；方向键导航导致的 noteId 变化也正好刷新显示。
  const noteKey = selected ? `${selected.voiceIndex}-${selected.measureIndex}-${selected.noteIndex}` : "";
  useEffect(() => {
    if (noteKey) setTab("props");
  }, [noteKey]);

  const loc = note && selected
    ? `声部 ${selected.voiceIndex + 1} · 第 ${selected.measureIndex + 1} 小节 · 第 ${selected.noteIndex + 1} 音`
    : "";
  const pitch = note?.pitches[0];
  const hasPitch = !!note && !note.isRest && !!pitch;

  const nav = (dir: "left" | "right" | "up" | "down") => {
    if (!selected) return;
    const next = moveSelection(tune, selected, dir);
    if (next) onSelect(next);
  };

  const setPitch = (which: number, next: { step?: number; octave?: number; acc?: number }) => {
    if (!selected || !note || note.isRest || !note.pitches.length) return;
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
    if (!selected || !note || note.isRest) return;
    const last = note.pitches[note.pitches.length - 1];
    const nextPitch = last
      ? makePitch(Math.min(6, last.step + 2), last.octave, 0)
      : makePitch(0, 4, 0);
    patchNote(selected, { pitches: [...note.pitches, nextPitch] });
  };

  const removePitch = () => {
    if (!selected || !note || note.pitches.length <= 1) return;
    patchNote(selected, { pitches: note.pitches.slice(0, -1) });
  };

  const toggleRest = (checked: boolean) => {
    if (!selected || !note) return;
    if (checked) {
      patchNote(selected, { isRest: true });
    } else {
      patchNote(selected, {
        isRest: false,
        pitches: [makePitch(0, 4, 0)],
        duration: note.wholeMeasureRest ? 1 : note.duration,
      });
    }
  };

  const propsTab = (
    <div className="abc-element-props__body">
      {!note || !selected ? (
        <div className="abc-element-props__empty">
          左键点击谱面上的音符以选中并编辑其属性。
          <br />
          也可用上方分区插入新音符 / 和弦 / 歌词。
        </div>
      ) : (
        <>
          <div className="abc-element-props__loc">{loc}</div>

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
              onChange={(v) => selected && patchNote(selected, { duration: v })}
            />
            <span className="abc-element-props__label">附点</span>
            <InputNumber
              size="small"
              min={0}
              max={2}
              style={{ width: 52 }}
              value={note.dots}
              onChange={(v) => selected && patchNote(selected, { dots: v ?? 0 })}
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
        </>
      )}
    </div>
  );

  return (
    <div className="abc-element-props" onMouseDown={(e) => e.stopPropagation()}>
      <div className="abc-element-props__head">
        <span className="abc-element-props__title">元素属性</span>
        <Tooltip title="关闭">
          <Button type="text" size="small" icon={<CloseOutlined />} onClick={onClose} />
        </Tooltip>
      </div>

      <Tabs
        size="small"
        activeKey={tab}
        onChange={setTab}
        className="abc-element-props__tabs"
        items={[
          { key: "note", label: "🎹 音符", children: (
            <NotePicker
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
              scoreCursor={scoreCursor}
              compact
            />
          ) },
          { key: "chord", label: "🎵 和弦", children: (
            <ChordPalette
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
              scoreCursor={scoreCursor}
              compact
            />
          ) },
          { key: "lyric", label: "📝 歌词", children: (
            <LyricInput
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
              compact
            />
          ) },
          { key: "piano", label: "🎼 钢琴", children: (
            <PitchPicker
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
              scoreCursor={scoreCursor}
            />
          ) },
          { key: "props", label: "⚙ 属性", children: propsTab },
        ]}
      />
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
