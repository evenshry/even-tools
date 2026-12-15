// EditorToolsPanelV2: 平铺版图形化编辑器（操作模式主面板）
// 4 宫格布局：标题/调号 | 和弦 | 音符（合并 NotePicker + PitchPicker） | 歌词
import React, { useMemo, useState } from "react";
import { Card, Col, Row, Segmented, Select, Space, Tag } from "antd";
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
    <div className="abc-panel abc-tools-v2">
      {/* 顶部工具栏：模板 + 声部选择 + 统计 */}
      <div className="abc-tools-v2__top">
        <Space size={8} wrap>
          <span className="abc-tools-v2__label">模板</span>
          <Select
            size="small"
            style={{ width: 160 }}
            value={templateId}
            options={templateOptions}
            onChange={(v) => onTemplateChange(v as string)}
          />
          {voices.length > 1 && (
            <>
              <span className="abc-tools-v2__label">声部</span>
              <Segmented
                size="small"
                value={activeVoiceIndex}
                options={voices.map((v, i) => ({
                  label: v.name || `声部${i + 1}`,
                  value: i,
                }))}
                onChange={(v) => onActiveVoiceChange(v as number)}
              />
            </>
          )}
          <Tag>音符 {tune.notes.filter((n) => !n.isRest).length}</Tag>
          <Tag>小节 {tune.measures.length}</Tag>
        </Space>
      </div>

      {/* 4 宫格 */}
      <Row gutter={[8, 8]}>
        {/* Col 1: 标题/调号 */}
        <Col xs={24} sm={12} xl={6}>
          <Card size="small" title="🎼 曲头" className="abc-tools-v2__card">
            <HeaderForm tune={tune} />
          </Card>
        </Col>

        {/* Col 2: 和弦 */}
        <Col xs={24} sm={12} xl={6}>
          <Card size="small" title="🎵 和弦标记" className="abc-tools-v2__card">
            <ChordPalette
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
            />
          </Card>
        </Col>

        {/* Col 3: 音符输入（Tab 切 pitch 键盘 / note 按钮） */}
        <Col xs={24} sm={12} xl={6}>
          <Card
            size="small"
            title="🎹 音符输入"
            className="abc-tools-v2__card"
            extra={
              <Segmented
                size="small"
                value={noteInputMode}
                onChange={(v) => setNoteInputMode(v as "pitch" | "note")}
                options={[
                  { label: "钢琴", value: "pitch" },
                  { label: "音名+光标", value: "note" },
                ]}
              />
            }
          >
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
              />
            )}
          </Card>
        </Col>

        {/* Col 4: 歌词 */}
        <Col xs={24} sm={12} xl={6}>
          <Card size="small" title="📝 歌词" className="abc-tools-v2__card">
            <LyricInput
              tune={tune}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={onActiveVoiceChange}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default EditorToolsPanelV2;
