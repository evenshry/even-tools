// InlineModePanel — 可视化模式（D 方案）
// 顶栏 inline 头字段 + 浮动工具（Canvas 由父组件 ScoreCanvas 独占）
// 浮动工具直接复用 tools/ 五件套（NotePicker / ChordPalette / LyricInput / PitchPicker）
import React, { useEffect, useState } from "react";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import { KEY_PRESETS } from "@/modules/abc-sheet-generator/components/tools/HeaderForm";
import NotePicker from "@/modules/abc-sheet-generator/components/tools/NotePicker";
import ChordPalette from "@/modules/abc-sheet-generator/components/tools/ChordPalette";
import LyricInput from "@/modules/abc-sheet-generator/components/tools/LyricInput";
import PitchPicker from "@/modules/abc-sheet-generator/components/tools/PitchPicker";
import type { ScoreCursor, Tune } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  floatAnchor: { x: number; y: number };
  onFloatAnchorChange: (anchor: { x: number; y: number }) => void;
  scoreCursor: ScoreCursor | null;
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

const InlineModePanel: React.FC<Props> = ({
  tune,
  activeVoiceIndex,
  onActiveVoiceChange,
  floatAnchor,
  scoreCursor,
}) => {
  const [activeFloat, setActiveFloat] = useState<"note" | "chord" | "lyric" | "piano" | null>(null);

  // 点谱面时若没有打开任何工具，自动弹出音符工具 —— 让「点哪插哪」一步到位。
  // 已打开某工具时不打断用户当前工作流（例如正在标和弦）。
  useEffect(() => {
    if (scoreCursor == null) return;
    setActiveFloat((cur) => (cur === null ? "note" : cur));
  }, [scoreCursor]);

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

  // 把 clientX/Y 安全 clamp 到视口（避免浮动工具跑出屏幕）
  const clamp = (x: number, y: number) => {
    const menuW = 340;
    const menuH = 320;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx = Math.max(10, Math.min(x, vw - menuW - 10));
    const cy = Math.max(60, Math.min(y + 16, Math.max(80, vh - menuH - 10)));
    return { x: cx, y: cy };
  };
  const anchor = clamp(floatAnchor.x, floatAnchor.y);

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

  const closeFloat = () => setActiveFloat(null);

  return (
    <div className="abc-inline-mode">
      {/* TOP NAV: inline header fields */}
      <div className="abc-inline-mode__topbar">
        <span className="abc-inline-mode__hint">💡 切换可视化/Timeline/代码 三种模式共享底层数据</span>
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
              {/* 当前 key 若不在预设里（如解析出来的罕见调），保留为第一个选项避免显示错位 */}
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
        <div className="abc-inline-mode__floating-toggle">
          <button
            className={`abc-float-toggle${activeFloat === "note" ? " active" : ""}`}
            onClick={() => setActiveFloat(activeFloat === "note" ? null : "note")}
          >
            🎹 音符
          </button>
          <button
            className={`abc-float-toggle${activeFloat === "chord" ? " active" : ""}`}
            onClick={() => setActiveFloat(activeFloat === "chord" ? null : "chord")}
          >
            🎵 和弦
          </button>
          <button
            className={`abc-float-toggle${activeFloat === "lyric" ? " active" : ""}`}
            onClick={() => setActiveFloat(activeFloat === "lyric" ? null : "lyric")}
          >
            📝 歌词
          </button>
          <button
            className={`abc-float-toggle${activeFloat === "piano" ? " active" : ""}`}
            onClick={() => setActiveFloat(activeFloat === "piano" ? null : "piano")}
          >
            🎼 Piano
          </button>
        </div>
      </div>

      {/* 浮动工具层（位置由 Canvas 点击决定）——复用 tools 五件套 */}
      {activeFloat === "note" && (
        <FloatWrap anchor={anchor} title="🎹 音符工具（点击谱面可移动位置）" onClose={closeFloat}>
          <NotePicker
            tune={tune}
            activeVoiceIndex={activeVoiceIndex}
            onActiveVoiceChange={onActiveVoiceChange}
            scoreCursor={scoreCursor}
            compact
          />
        </FloatWrap>
      )}
      {activeFloat === "chord" && (
        <FloatWrap anchor={anchor} title="🎵 和弦标记" onClose={closeFloat}>
          <ChordPalette
            tune={tune}
            activeVoiceIndex={activeVoiceIndex}
            onActiveVoiceChange={onActiveVoiceChange}
            scoreCursor={scoreCursor}
            compact
          />
        </FloatWrap>
      )}
      {activeFloat === "lyric" && (
        <FloatWrap anchor={anchor} title="📝 歌词编辑" onClose={closeFloat}>
          <LyricInput
            tune={tune}
            activeVoiceIndex={activeVoiceIndex}
            onActiveVoiceChange={onActiveVoiceChange}
            compact
          />
        </FloatWrap>
      )}
      {activeFloat === "piano" && (
        <FloatWrap anchor={anchor} title="🎼 钢琴键盘选音" onClose={closeFloat}>
          <PitchPicker
            tune={tune}
            activeVoiceIndex={activeVoiceIndex}
            onActiveVoiceChange={onActiveVoiceChange}
            scoreCursor={scoreCursor}
          />
        </FloatWrap>
      )}
    </div>
  );
};

// ========== 浮动工具容器 ==========

const FloatWrap: React.FC<{
  anchor: { x: number; y: number };
  extraX?: number;
  extraY?: number;
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}> = ({ anchor, extraX = 0, extraY = 0, title, children, onClose }) => (
  <div
    className="abc-float-tool"
    style={{ position: "fixed", left: anchor.x + extraX, top: anchor.y + extraY, zIndex: 1000 }}
    onClick={(e) => e.stopPropagation()}
  >
    <div className="abc-float-tool__header">
      <span>{title}</span>
      <button className="abc-float-tool__close" onClick={onClose}>
        ×
      </button>
    </div>
    <div className="abc-float-tool__body">{children}</div>
  </div>
);

export default InlineModePanel;
