// InlineModePanel — 可视化模式顶栏：曲谱全局字段（标题/作曲家/调号/拍号/速度/声部）
// 音符/和弦/歌词/钢琴等元素编辑已统一收进右上 ElementPropertiesPanel，此处不再有浮动工具窗。
import React, { useEffect, useState } from "react";
import { Tooltip } from "antd";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import { KEY_PRESETS } from "@/modules/abc-sheet-generator/components/tools/HeaderForm";
import type { Tune } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
}

const METER_OPTIONS = [
  { label: "4/4", value: "4/4" },
  { label: "3/4", value: "3/4" },
  { label: "2/4", value: "2/4" },
  { label: "6/8", value: "6/8" },
  { label: "none", value: "none" },
];

const TEMPO_MIN = 30;
const TEMPO_MAX = 240;

const InlineModePanel: React.FC<Props> = ({ tune, activeVoiceIndex, onActiveVoiceChange }) => {
  // 速度输入：本地草稿态（输入过程不提交，blur / Enter 才落库，避免逐字符触发解析与历史快照）
  const [tempoDraft, setTempoDraft] = useState(String(tune.tempo));
  const [tempoFocused, setTempoFocused] = useState(false);
  useEffect(() => {
    if (!tempoFocused) setTempoDraft(String(tune.tempo));
  }, [tune.tempo, tempoFocused]);

  const commitTempo = () => {
    setTempoFocused(false);
    const n = Math.round(Number(tempoDraft));
    if (!Number.isFinite(n)) {
      setTempoDraft(String(tune.tempo));
      return;
    }
    const clamped = Math.max(TEMPO_MIN, Math.min(TEMPO_MAX, n));
    setTempoDraft(String(clamped));
    if (clamped !== tune.tempo) {
      dispatchUpdateTune((draft) => {
        draft.tempo = clamped;
      });
    }
  };

  const updateHeader = (field: string, value: string) => {
    dispatchUpdateTune((draft) => {
      switch (field) {
        case "title":
          draft.title = value;
          break;
        case "composer":
          draft.composer = value;
          break;
        case "meter": {
          if (value.toLowerCase() === "none") {
            draft.meterLabel = "none";
          } else {
            const m = /^(\d+)\s*\/\s*(\d+)$/.exec(value);
            if (m) {
              draft.meterNumerator = Number(m[1]);
              draft.meterDenominator = Number(m[2]);
              draft.meterLabel = value;
            }
          }
          break;
        }
        case "key": {
          const preset = KEY_PRESETS.find((p) => p.label === value);
          if (preset) draft.key = preset.key;
          break;
        }
      }
    });
  };

  return (
    <div className="abc-inline-mode">
      <div className="abc-inline-mode__topbar">
        <Tooltip title="点谱面选中元素，右上「元素属性」面板可编辑；三种模式共享底层数据">
          <span className="abc-inline-mode__info" role="note" aria-label="使用提示">?</span>
        </Tooltip>
        <div className="abc-inline-mode__fields">
          <div className="abc-inline-mode__field">
            <label>标题</label>
            <input
              value={tune.title ?? ""}
              onChange={(e) => updateHeader("title", e.target.value)}
              placeholder="小星星"
            />
          </div>
          <div className="abc-inline-mode__field">
            <label>作曲家</label>
            <input
              value={tune.composer ?? ""}
              onChange={(e) => updateHeader("composer", e.target.value)}
              placeholder="传统"
              style={{ width: 90 }}
            />
          </div>
          <div className="abc-inline-mode__field">
            <label>调号</label>
            <select value={tune.key.label} onChange={(e) => updateHeader("key", e.target.value)}>
              {!KEY_PRESETS.some((p) => p.label === tune.key.label) && (
                <option value={tune.key.label}>{tune.key.label}</option>
              )}
              {KEY_PRESETS.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="abc-inline-mode__field">
            <label>拍号</label>
            <select
              value={tune.meterLabel}
              onChange={(e) => updateHeader("meter", e.target.value)}
            >
              {!METER_OPTIONS.some((o) => o.value === tune.meterLabel) && (
                <option value={tune.meterLabel}>{tune.meterLabel}</option>
              )}
              {METER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="abc-inline-mode__field">
            <label>速度</label>
            <input
              type="number"
              min={TEMPO_MIN}
              max={TEMPO_MAX}
              value={tempoDraft}
              onFocus={() => setTempoFocused(true)}
              onChange={(e) => setTempoDraft(e.target.value)}
              onBlur={commitTempo}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
            <span className="abc-inline-mode__unit">BPM</span>
          </div>
          {tune.voices.length > 1 && (
            <div className="abc-inline-mode__field">
              <label>声部</label>
              <select
                value={activeVoiceIndex}
                onChange={(e) => onActiveVoiceChange(Number(e.target.value))}
              >
                {tune.voices.map((v, i) => (
                  <option key={i} value={i}>
                    {v.name || `声部 ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default InlineModePanel;
