import React from "react";
import { Card, Segmented, Slider, Switch, Tooltip } from "antd";
import { InfoCircleOutlined } from "@ant-design/icons";
import type { RenderSettings } from "@/modules/abc-sheet-generator/types";

interface RenderSettingsPanelProps {
  settings: RenderSettings;
  onChange: (next: RenderSettings) => void;
}

// 渲染设置面板：控制谱面密度、标注与导出质量
const RenderSettingsPanel: React.FC<RenderSettingsPanelProps> = ({ settings, onChange }) => {
  const patch = (partial: Partial<RenderSettings>) => onChange({ ...settings, ...partial });

  return (
    <Card size="small" className="abc-panel abc-settings" title="渲染设置">
      <div className="abc-settings__row">
        <span className="abc-settings__label">
          谱面疏密
          <Tooltip title="控制五线之间的距离，数值越大谱面越舒展">
            <InfoCircleOutlined className="abc-settings__hint" />
          </Tooltip>
        </span>
        <Slider
          min={7}
          max={18}
          step={1}
          value={settings.staffSpace}
          onChange={(value) => patch({ staffSpace: value })}
          tooltip={{ formatter: (value) => `${value}px` }}
        />
      </div>

      <div className="abc-settings__row">
        <span className="abc-settings__label">
          谱面宽度
          <Tooltip title="曲谱的逻辑宽度，导出图片时按该宽度渲染">
            <InfoCircleOutlined className="abc-settings__hint" />
          </Tooltip>
        </span>
        <Slider
          min={640}
          max={1400}
          step={20}
          value={settings.pageWidth}
          onChange={(value) => patch({ pageWidth: value })}
          tooltip={{ formatter: (value) => `${value}px` }}
        />
      </div>

      <div className="abc-settings__switch">
        <span>显示音名</span>
        <Switch checked={settings.showNoteNames} onChange={(checked) => patch({ showNoteNames: checked })} />
      </div>
      <div className="abc-settings__switch">
        <span>显示小节号</span>
        <Switch
          checked={settings.showMeasureNumbers}
          onChange={(checked) => patch({ showMeasureNumbers: checked })}
        />
      </div>
      <div className="abc-settings__switch">
        <span>深色谱面</span>
        <Switch checked={settings.darkPaper} onChange={(checked) => patch({ darkPaper: checked })} />
      </div>

      <div className="abc-settings__export">
        <span className="abc-settings__label">导出倍率</span>
        <Segmented
          size="small"
          value={String(settings.exportScale)}
          options={[
            { label: "1x", value: "1" },
            { label: "2x", value: "2" },
            { label: "3x", value: "3" },
          ]}
          onChange={(value) => patch({ exportScale: Number(value) })}
        />
      </div>
    </Card>
  );
};

export default RenderSettingsPanel;
