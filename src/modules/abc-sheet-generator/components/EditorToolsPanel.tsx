// EditorToolsPanel: 图形化编辑工具五件套（折叠子面板）
import React, { useState } from "react";
import { Collapse } from "antd";
import HeaderForm from "./tools/HeaderForm";
import ChordPalette from "./tools/ChordPalette";
import NotePicker from "./tools/NotePicker";
import PitchPicker from "./tools/PitchPicker";
import LyricInput from "./tools/LyricInput";
import type { Tune } from "@/modules/abc-sheet-generator/types";

interface EditorToolsPanelProps {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
}

const EditorToolsPanel: React.FC<EditorToolsPanelProps> = ({
  tune,
  activeVoiceIndex,
  onActiveVoiceChange,
}) => {
  const [activeKeys, setActiveKeys] = useState<string[]>(["header"]);

  const items = [
    {
      key: "header",
      label: "曲头信息",
      children: <HeaderForm tune={tune} />,
    },
    {
      key: "chord",
      label: "和弦标记",
      children: (
        <ChordPalette
          tune={tune}
          activeVoiceIndex={activeVoiceIndex}
          onActiveVoiceChange={onActiveVoiceChange}
        />
      ),
    },
    {
      key: "note",
      label: "音符输入",
      children: (
        <NotePicker
          tune={tune}
          activeVoiceIndex={activeVoiceIndex}
          onActiveVoiceChange={onActiveVoiceChange}
        />
      ),
    },
    {
      key: "pitch",
      label: "钢琴键盘",
      children: (
        <PitchPicker
          tune={tune}
          activeVoiceIndex={activeVoiceIndex}
          onActiveVoiceChange={onActiveVoiceChange}
        />
      ),
    },
    {
      key: "lyric",
      label: "歌词",
      children: (
        <LyricInput
          tune={tune}
          activeVoiceIndex={activeVoiceIndex}
          onActiveVoiceChange={onActiveVoiceChange}
        />
      ),
    },
  ];

  return (
    <Collapse
      className="abc-panel abc-tools"
      size="small"
      activeKey={activeKeys}
      onChange={(keys) => setActiveKeys(keys as string[])}
      items={items}
    />
  );
};

export default EditorToolsPanel;
