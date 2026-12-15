// AbcEditorPanel — 模式路由器（三种模式 + 共享错误 Alert + 统计）
import React, { useRef } from "react";
import { Alert, Card, Segmented } from "antd";
import type { ParseIssue, Tune } from "@/modules/abc-sheet-generator/types";
import type { ScoreTemplate } from "@/modules/abc-sheet-generator/data/templates";
import CodeModePanel from "./CodeModePanel";
import TimelineModePanel from "./TimelineModePanel";
import InlineModePanel from "./InlineModePanel";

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
  onShare?: () => void;
  /** 试听音符（Timeline Inspector 用） */
  onPreviewNotes?: (midis: number[]) => void;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
}

function formatDuration(quarters: number, bpm: number): string {
  if (!Number.isFinite(quarters) || quarters <= 0) return "0:00";
  const seconds = Math.round((quarters * 60) / Math.max(30, bpm));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

type Mode = "inline" | "timeline" | "code";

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
  onShare,
  onPreviewNotes,
  activeVoiceIndex,
  onActiveVoiceChange,
  mode,
  onModeChange,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const errors = tune.issues.filter((issue) => issue.severity === "error");
  const warnings = tune.issues.filter((issue) => issue.severity === "warning");
  const noteCount = tune.notes.filter((note) => !note.isRest).length;

  const focusLine = (lineNo: number) => {
    if (mode !== "code") {
      // 切到代码模式 + 聚焦
      onModeChange("code");
      setTimeout(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        const lines = ta.value.split("\n");
        const targetLine = Math.max(1, Math.min(lineNo, lines.length));
        let start = 0;
        let curLine = 1;
        while (curLine < targetLine && start < ta.value.length) {
          if (ta.value[start] === "\n") curLine++;
          start++;
        }
        let end = start;
        while (end < ta.value.length && ta.value[end] !== "\n") end++;
        ta.focus();
        ta.setSelectionRange(start, end);
      }, 50);
      return;
    }
    const ta = textareaRef.current;
    if (!ta) return;
    const lines = ta.value.split("\n");
    const targetLine = Math.max(1, Math.min(lineNo, lines.length));
    let start = 0;
    let curLine = 1;
    while (curLine < targetLine && start < ta.value.length) {
      if (ta.value[start] === "\n") curLine++;
      start++;
    }
    let end = start;
    while (end < ta.value.length && ta.value[end] !== "\n") end++;
    ta.focus();
    ta.setSelectionRange(start, end);
    // 行高实测（antd textarea 的 lineHeight 受样式影响，不能硬编码）
    const lineHeight =
      parseFloat(window.getComputedStyle(ta).lineHeight) || 18;
    const offset = (targetLine - 3) * lineHeight;
    ta.scrollTop = Math.max(0, offset);
  };

  return (
    <Card
      size="small"
      className="abc-panel abc-editor"
      title={
        <div className="abc-editor__header">
          <Segmented<Mode>
            size="middle"
            value={mode}
            onChange={(v) => onModeChange(v as Mode)}
            options={[
              { label: "🎼 可视化", value: "inline" },
              { label: "⏱ Timeline", value: "timeline" },
              { label: "</> 代码", value: "code" },
            ]}
          />
          {/* 模板选择：三种模式共用，紧跟模式切换居左（原先只在代码模式里有） */}
          <div className="abc-editor__template">
            <span className="abc-editor__template-label">模板：</span>
            <select
              className="abc-editor__template-select"
              value={templateId}
              onChange={(e) => onTemplateChange(e.target.value)}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id} title={t.description}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      }
    >
      {/* —— 共享：错误 + 警告 —— */}
      {errors.length > 0 && (
        <Alert
          className="abc-editor__alert abc-editor__alert--error"
          type="error"
          showIcon
          message={`发现 ${errors.length} 处语法问题`}
          description={
            <ul className="abc-editor__issue-list">
              {errors.slice(0, 4).map((issue: ParseIssue, index: number) => (
                <li
                  key={`${issue.line}-${issue.column ?? 0}-${index}`}
                  className="abc-editor__issue-item"
                  onClick={() => focusLine(issue.line)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      focusLine(issue.line);
                    }
                  }}
                >
                  第 {issue.line} 行{issue.column ? `, 第 ${issue.column} 列` : ""}：{issue.message}
                </li>
              ))}
              {errors.length > 4 && <li>其余 {errors.length - 4} 条已省略</li>}
            </ul>
          }
        />
      )}
      {errors.length === 0 && warnings.length > 0 && (
        <Alert
          className="abc-editor__alert abc-editor__alert--warn"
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

      {/* —— 模式渲染 —— */}
      {mode === "inline" && (
        <InlineModePanel
          tune={tune}
          activeVoiceIndex={activeVoiceIndex}
          onActiveVoiceChange={onActiveVoiceChange}
        />
      )}
      {mode === "timeline" && (
        <TimelineModePanel
          tune={tune}
          activeVoiceIndex={activeVoiceIndex}
          onActiveVoiceChange={onActiveVoiceChange}
          onPreviewNotes={onPreviewNotes}
        />
      )}
      {mode === "code" && (
        <CodeModePanel
          value={value}
          onChange={onChange}
          onImport={onImport}
          onDownload={onDownload}
          onCopy={onCopy}
          onClear={onClear}
          onShare={onShare}
          textareaRef={textareaRef}
        />
      )}

      {/* —— 共享：统计（紧凑单行 chips，放不下自动换行）—— */}
      <div className="abc-editor__stats">
        <span className="abc-editor__stat">
          <span className="abc-editor__stat-label">调号</span>
          <span className="abc-editor__stat-value">{tune.key.label}</span>
        </span>
        <span className="abc-editor__stat">
          <span className="abc-editor__stat-label">拍号</span>
          <span className="abc-editor__stat-value">{tune.meterLabel}</span>
        </span>
        <span className="abc-editor__stat">
          <span className="abc-editor__stat-label">速度</span>
          <span className="abc-editor__stat-value">{tune.tempo} BPM</span>
        </span>
        <span className="abc-editor__stat">
          <span className="abc-editor__stat-label">时长</span>
          <span className="abc-editor__stat-value">{formatDuration(tune.totalQuarters, tune.tempo)}</span>
        </span>
        <span className="abc-editor__stat">
          <span className="abc-editor__stat-label">小节</span>
          <span className="abc-editor__stat-value">{tune.measures.length}</span>
        </span>
        <span className="abc-editor__stat">
          <span className="abc-editor__stat-label">音符</span>
          <span className="abc-editor__stat-value">{noteCount}</span>
        </span>
      </div>
    </Card>
  );
};

export default AbcEditorPanel;
