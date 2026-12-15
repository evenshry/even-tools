// EditorToolsPanelV2: 操作模式主面板
// 单容器 + 2 列堆叠 + 紧凑 Section，无冗余 Card 边框
import React, { useMemo, useState } from "react";
import { Segmented, Select, Space, Tag } from "antd";
import HeaderForm from "./tools/HeaderForm";
import ChordPalette from "./tools/ChordPalette";
import NotePicker from "./tools/NotePicker";
import PitchPicker from "./tools/PitchPicker";
import LyricInput from "./tools/LyricInput";
import { scoreTemplates } from "@/modules/abc-sheet-generator/data/templates";
import type { Tune } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  templateId: string | undefined;
  onTemplateChange: (id: string) => void;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
}

const EditorToolsPanelV2: React.FC<Props> = ({
  tune,
  templateId,
  onTemplateChange,
  activeVoiceIndex,
  onActiveVoiceChange,
}) => {
  const [noteInputMode, setNoteInputMode] = useState<"pitch" | "note">("pitch");

  const templateOptions = useMemo(
    () => scoreTemplates.map((t) => ({ label: t.name, value: t.id })),
    [],
  );

  const voices = tune.voices;

  return (
    <div className="abc-tools">
      {/* —— 顶栏：模板 + 声部 + 统计 —— */}
      <div className="abc-tools__bar">
        <Space size={6} wrap>
          <span className="abc-tools__label">模板</span>
          <Select
            size="small"
            style={{ width: 140 }}
            value={templateId}
            options={templateOptions}
            onChange={(v) => onTemplateChange(v as string)}
          />
          {voices.length > 1 && (
            <>
              <span className="abc-tools__label">声部</span>
              <Segmented
                size="small"
                value={activeVoiceIndex}
                options={voices.map((v, i) => ({
                  label: v.name || `S${i + 1}`,
                  value: i,
                }))}
                onChange={(v) => onActiveVoiceChange(v as number)}
              />
            </>
          )}
        </Space>
        <Space size={6}>
          <Tag style={{ margin: 0 }}>♪ {tune.notes.filter((n) => !n.isRest).length}</Tag>
          <Tag style={{ margin: 0 }}>‖ {tune.measures.length}</Tag>
        </Space>
      </div>

      {/* —— 2 列布局 —— */}
      <div className="abc-tools__grid">
        {/* LEFT: 曲头 + 和弦 */}
        <div className="abc-tools__col">
          <div className="abc-sec">
            <div className="abc-sec__title">🎼 曲头信息</div>
            <HeaderForm tune={tune} compact />
          </div>
          <div className="abc-sec">
            <div className="abc-sec__title">
              🎵 和弦标记
              {voices.length > 1 && (
                <span className="abc-sec__hint">（作用于当前声部）</span>
              )}
            </div>
            <ChordPalette
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
              compact
            />
          </div>
        </div>

        {/* RIGHT: 音符 + 歌词 */}
        <div className="abc-tools__col">
          <div className="abc-sec">
            <div className="abc-sec__title">
              🎹 音符输入
              <Segmented
                size="small"
                value={noteInputMode}
                onChange={(v) => setNoteInputMode(v as "pitch" | "note")}
                options={[
                  { label: "钢琴", value: "pitch" },
                  { label: "音名", value: "note" },
                ]}
                className="abc-sec__switch"
              />
            </div>
            {noteInputMode === "pitch" ? (
              <PitchPicker
                tune={tune}
                activeVoiceIndex={activeVoiceIndex}
                onActiveVoiceChange={onActiveVoiceChange}
              />
            ) : (
              <NotePicker
                tune={tune}
                activeVoiceIndex={activeVoiceIndex}
                onActiveVoiceChange={onActiveVoiceChange}
                compact
              />
            )}
          </div>
          <div className="abc-sec">
            <div className="abc-sec__title">📝 歌词</div>
            <LyricInput
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
              compact
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default EditorToolsPanelV2;
