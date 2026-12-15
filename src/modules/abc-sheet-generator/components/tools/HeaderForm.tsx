// HeaderForm — 图形化编辑 Tune 头部字段（标题/调号/拍号/速度等）
import React, { useMemo } from "react";
import { Form, Input, InputNumber, Select, Space, Tag } from "antd";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import type { ClefType, KeySignatureInfo, Tune } from "@/modules/abc-sheet-generator/types";

const CLEF_OPTIONS: { label: string; value: ClefType }[] = [
  { label: "高音谱号 (treble)", value: "treble" },
  { label: "低音谱号 (bass)", value: "bass" },
  { label: "中音谱号 (alto)", value: "alto" },
];

// 常用大/小调 KeySignatureInfo（accidentals 决定升降号数）
// tonicStep / tonicAccidental / mode 这些字段 parseAbc 内部不影响渲染，只影响 label 展示
// 导出供 InlineModePanel 等图形化调号选择器复用
export const KEY_PRESETS: { label: string; key: KeySignatureInfo }[] = [
  { label: "C 大调", key: presetKey("C", 0, 0, "major", 0) },
  { label: "G 大调 (1♯)", key: presetKey("G", 4, 0, "major", 1) },
  { label: "D 大调 (2♯)", key: presetKey("D", 1, 0, "major", 2) },
  { label: "A 大调 (3♯)", key: presetKey("A", 5, 0, "major", 3) },
  { label: "E 大调 (4♯)", key: presetKey("E", 2, 0, "major", 4) },
  { label: "B 大调 (5♯)", key: presetKey("B", 6, 0, "major", 5) },
  { label: "F♯ 大调 (6♯)", key: presetKey("F♯", 3, 1, "major", 6) },
  { label: "F 大调 (1♭)", key: presetKey("F", 5, 0, "major", -1) },
  { label: "B♭ 大调 (2♭)", key: presetKey("B♭", 6, -1, "major", -2) },
  { label: "E♭ 大调 (3♭)", key: presetKey("E♭", 2, -1, "major", -3) },
  { label: "A♭ 大调 (4♭)", key: presetKey("A♭", 0, -1, "major", -4) },
  { label: "D 小调", key: presetKey("D", 1, 0, "minor", -1) },
  { label: "A 小调", key: presetKey("A", 5, 0, "minor", 0) },
  { label: "E 小调", key: presetKey("E", 2, 0, "minor", 1) },
];

function presetKey(name: string, tonicStep: number, tonicAccidental: number, mode: string, accidentals: number): KeySignatureInfo {
  return {
    name,
    tonicStep,
    tonicAccidental,
    mode,
    accidentals,
    label: `${name} ${mode === "major" ? "大调" : mode === "minor" ? "小调" : mode}${accidentals !== 0 ? ` · ${accidentals > 0 ? `${accidentals}♯` : `${-accidentals}♭`}` : ""}`,
  };
}

interface Props {
  tune: Tune;
  compact?: boolean;
}

const HeaderForm: React.FC<Props> = ({ tune, compact = false }) => {
  const [form] = Form.useForm();

  const initial = useMemo(
    () => ({
      title: tune.title,
      composer: tune.composer,
      origin: tune.origin,
      tempo: tune.tempo,
      meter: `${tune.meterNumerator}/${tune.meterDenominator}`,
      keyLabel: tune.key.label,
      clef: tune.clef,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const handleChange = (_changed: unknown, values: Record<string, unknown>) => {
    dispatchUpdateTune((draft) => {
      if (typeof values.title === "string") draft.title = values.title;
      if (typeof values.composer === "string") draft.composer = values.composer;
      if (typeof values.origin === "string") draft.origin = values.origin;
      if (typeof values.tempo === "number") draft.tempo = values.tempo;
      if (typeof values.clef === "string") draft.clef = values.clef as ClefType;
      if (typeof values.meter === "string") {
        const m = /^(\d+)\s*\/\s*(\d+)$/.exec(values.meter);
        if (m) {
          draft.meterNumerator = Number(m[1]);
          draft.meterDenominator = Number(m[2]);
          draft.meterLabel = values.meter;
        }
      }
      if (typeof values.keyLabel === "string") {
        const preset = KEY_PRESETS.find((p) => p.label === values.keyLabel);
        if (preset) draft.key = preset.key;
      }
    });
  };

  return (
    <Form
      form={form}
      size="small"
      layout="vertical"
      className={compact ? "abc-sec-form abc-sec-form--compact" : "abc-sec-form"}
      initialValues={initial}
      onValuesChange={handleChange}
    >
      <Form.Item label="标题" name="title">
        <Input placeholder="曲名" />
      </Form.Item>
      <Space style={{ width: "100%" }} size={8} wrap>
        <Form.Item label="作曲家" name="composer" style={{ flex: 1, minWidth: 160 }}>
          <Input placeholder="作者" />
        </Form.Item>
        <Form.Item label="来源" name="origin" style={{ flex: 1, minWidth: 160 }}>
          <Input placeholder="来源/地区" />
        </Form.Item>
      </Space>
      <Space style={{ width: "100%" }} size={8} wrap>
        <Form.Item label="调号" name="keyLabel" style={{ flex: 1, minWidth: 160 }}>
          <Select options={KEY_PRESETS.map((p) => ({ label: p.label, value: p.label }))} showSearch />
        </Form.Item>
        <Form.Item label="谱号" name="clef" style={{ flex: 1, minWidth: 120 }}>
          <Select options={CLEF_OPTIONS} />
        </Form.Item>
      </Space>
      <Space style={{ width: "100%" }} size={8} wrap>
        <Form.Item label="拍号" name="meter" style={{ flex: 1, minWidth: 120 }}>
          <Select
            options={[
              { label: "4/4 (common)", value: "4/4" },
              { label: "2/4", value: "2/4" },
              { label: "3/4", value: "3/4" },
              { label: "6/8", value: "6/8" },
              { label: "none (自由)", value: "none" },
            ]}
          />
        </Form.Item>
        <Form.Item label="速度 (BPM)" name="tempo" style={{ flex: 1, minWidth: 120 }}>
          <InputNumber min={30} max={260} style={{ width: "100%" }} />
        </Form.Item>
      </Space>
      <div style={{ opacity: 0.7, fontSize: 12 }}>
        当前：{tune.key.label} · {tune.meterLabel} · {tune.tempo} BPM
        <Tag style={{ marginLeft: 8, marginRight: 0 }}>{tune.voices.length} 声部</Tag>
      </div>
    </Form>
  );
};

export default HeaderForm;
