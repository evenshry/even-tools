import React, { useRef } from "react";
import { Alert, Button, Card, Descriptions, Input, Select, Space, Tag } from "antd";
import {
  ClearOutlined,
  CloudDownloadOutlined,
  CopyOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import type { Tune } from "@/modules/abc-sheet-generator/types";
import type { ScoreTemplate } from "@/modules/abc-sheet-generator/data/templates";

interface AbcEditorPanelProps {
  value: string;
  tune: Tune;
  templateId: string | undefined;
  templates: ScoreTemplate[];
  onChange: (value: string) => void;
  onTemplateChange: (id: string) => void;
  onImport: (file: File) => void;
  onDownload: () => void;
  onCopy: () => void;
  onClear: () => void;
}

// 把四分音符数换算为“分:秒”
function formatDuration(quarters: number, bpm: number): string {
  if (!Number.isFinite(quarters) || quarters <= 0) return "0:00";
  const seconds = Math.round((quarters * 60) / Math.max(30, bpm));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

const AbcEditorPanel: React.FC<AbcEditorPanelProps> = ({
  value,
  tune,
  templateId,
  templates,
  onChange,
  onTemplateChange,
  onImport,
  onDownload,
  onCopy,
  onClear,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const errors = tune.issues.filter((issue) => issue.severity === "error");
  const warnings = tune.issues.filter((issue) => issue.severity === "warning");
  const noteCount = tune.notes.filter((note) => !note.isRest).length;

  return (
    <Card
      size="small"
      className="abc-panel abc-editor"
      title="ABC 记谱"
      extra={
        <Select
          size="small"
          className="abc-editor__templates"
          placeholder="选择示例曲谱"
          value={templateId}
          onChange={onTemplateChange}
          options={templates.map((template) => ({
            value: template.id,
            label: template.name,
            title: template.description,
          }))}
          popupMatchSelectWidth={false}
        />
      }
    >
      <div className="abc-editor__toolbar">
        <Space size={6} wrap>
          <Button size="small" icon={<UploadOutlined />} onClick={() => fileRef.current?.click()}>
            导入
          </Button>
          <Button size="small" icon={<CloudDownloadOutlined />} onClick={onDownload}>
            下载 .abc
          </Button>
          <Button size="small" icon={<CopyOutlined />} onClick={onCopy}>
            复制
          </Button>
          <Button size="small" danger icon={<ClearOutlined />} onClick={onClear}>
            清空
          </Button>
        </Space>
        <input
          ref={fileRef}
          type="file"
          accept=".abc,.txt,text/plain"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onImport(file);
            event.target.value = "";
          }}
        />
      </div>

      <Input.TextArea
        className="abc-editor__textarea"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        autoSize={{ minRows: 14, maxRows: 26 }}
        placeholder={"X:1\nT:曲名\nL:1/4\nM:4/4\nQ:1/4=100\nK:C\nC D E F | G A B c |]"}
      />

      {errors.length > 0 && (
        <Alert
          className="abc-editor__alert"
          type="error"
          showIcon
          message={`发现 ${errors.length} 处语法问题`}
          description={
            <ul className="abc-editor__issue-list">
              {errors.slice(0, 4).map((issue, index) => (
                <li key={`${issue.line}-${index}`}>
                  第 {issue.line} 行：{issue.message}
                </li>
              ))}
              {errors.length > 4 && <li>其余 {errors.length - 4} 条问题已省略</li>}
            </ul>
          }
        />
      )}
      {errors.length === 0 && warnings.length > 0 && (
        <Alert
          className="abc-editor__alert"
          type="warning"
          showIcon
          message={
            <span>
              {warnings
                .slice(0, 2)
                .map((issue) => `第 ${issue.line} 行：${issue.message}`)
                .join("；")}
              {warnings.length > 2 ? ` 等 ${warnings.length} 条提示` : ""}
            </span>
          }
        />
      )}

      <Descriptions
        className="abc-editor__stats"
        size="small"
        column={2}
        colon={false}
        items={[
          {
            key: "key",
            label: "调号",
            children: <Tag color="red">{tune.key.label}</Tag>,
          },
          {
            key: "meter",
            label: "拍号",
            children: <Tag>{tune.meterLabel}</Tag>,
          },
          {
            key: "tempo",
            label: "速度",
            children: `${tune.tempo} BPM`,
          },
          {
            key: "duration",
            label: "时长",
            children: formatDuration(tune.totalQuarters, tune.tempo),
          },
          {
            key: "measures",
            label: "小节",
            children: `${tune.measures.length} 小节`,
          },
          {
            key: "notes",
            label: "音符",
            children: `${noteCount} 个`,
          },
        ]}
      />
    </Card>
  );
};

export default AbcEditorPanel;
