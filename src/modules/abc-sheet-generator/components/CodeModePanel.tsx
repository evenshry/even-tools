// CodeModePanel — 代码模式：纯 textarea + 工具栏 + 参考卡 Drawer
import React, { useRef, useState } from "react";
import { Button, Input, Space } from "antd";
import {
  ClearOutlined,
  CloudDownloadOutlined,
  CopyOutlined,
  UploadOutlined,
  BookOutlined,
} from "@ant-design/icons";
import AbcReferenceDrawer from "./AbcReferenceDrawer";
import type { ScoreTemplate } from "@/modules/abc-sheet-generator/data/templates";

interface Props {
  value: string;
  templateId: string | undefined;
  templates: ScoreTemplate[];
  onChange: (value: string) => void;
  onTemplateChange: (id: string) => void;
  onImport: (file: File) => void;
  onDownload: () => void;
  onCopy: () => void;
  onClear: () => void;
  onShare?: () => void;
  textareaRef?: React.MutableRefObject<HTMLTextAreaElement | null>;
}

const CodeModePanel: React.FC<Props> = ({
  value,
  templateId,
  templates,
  onChange,
  onTemplateChange,
  onImport,
  onDownload,
  onCopy,
  onClear,
  onShare,
  textareaRef,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [refOpen, setRefOpen] = useState(false);

  return (
    <div className="abc-code-mode">
      <div className="abc-code-mode__toolbar">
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
          <Button size="small" onClick={onShare} disabled={!onShare}>
            分享链接
          </Button>
          <Button size="small" danger icon={<ClearOutlined />} onClick={onClear}>
            清空
          </Button>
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
        </Space>
        <div className="abc-code-mode__template-line">
          <span className="abc-code-mode__template-label">模板：</span>
          <select
            className="abc-code-mode__template-select"
            value={templateId}
            onChange={(e) => onTemplateChange(e.target.value)}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id} title={t.description}>
                {t.name}
              </option>
            ))}
          </select>
          <Button size="small" icon={<BookOutlined />} onClick={() => setRefOpen(true)}>
            参考卡
          </Button>
        </div>
      </div>

      <Input.TextArea
        ref={(el) => {
          const native = (el as unknown as { nativeElement?: HTMLTextAreaElement })?.nativeElement;
          const ta = native ?? (el as unknown as HTMLTextAreaElement | null) ?? null;
          // 同时写 textareaRef（父组件用于 focusLine）
          if (textareaRef && "current" in textareaRef) {
            (textareaRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = ta;
          }
        }}
        className="abc-code-mode__textarea"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        autoSize={{ minRows: 18, maxRows: 32 }}
        placeholder={"X:1\nT:曲名\nL:1/4\nM:4/4\nQ:1/4=100\nK:C\nC D E F | G A B c |]"}
      />

      <AbcReferenceDrawer open={refOpen} onClose={() => setRefOpen(false)} />
    </div>
  );
};

export default CodeModePanel;
