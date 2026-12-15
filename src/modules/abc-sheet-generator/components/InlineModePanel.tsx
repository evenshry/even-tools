// InlineModePanel — 可视化模式（D 方案）
// 顶栏 inline 头字段 + 浮动工具（Canvas 由父组件 ScoreCanvas 独占）
import React, { useState } from "react";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import type { Tune } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  floatAnchor: { x: number; y: number };
  onFloatAnchorChange: (anchor: { x: number; y: number }) => void;
}

const KEY_OPTIONS = [
  { label: "C 大调", value: "C" },
  { label: "G 大调 · 1♯", value: "G" },
  { label: "D 大调 · 2♯", value: "D" },
  { label: "F 大调 · 1♭", value: "F" },
  { label: "Bb 大调 · 2♭", value: "Bb" },
  { label: "A 小调", value: "Am" },
];

const METER_OPTIONS = [
  { label: "4/4", value: "4/4" },
  { label: "3/4", value: "3/4" },
  { label: "6/8", value: "6/8" },
  { label: "none", value: "none" },
];

const InlineModePanel: React.FC<Props> = ({
  tune,
  activeVoiceIndex,
  onActiveVoiceChange,
  floatAnchor,
}) => {
  const [activeFloat, setActiveFloat] = useState<"note" | "chord" | "lyric" | "piano" | null>("note");

  // 把 clientX/Y 安全 clamp 到视口（避免浮动工具跑出屏幕）
  const clamp = (x: number, y: number) => {
    const menuW = 280;
    const menuH = 260;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let cx = Math.max(10, Math.min(x, vw - menuW - 10));
    let cy = Math.max(60, Math.min(y + 16, vh - menuH - 10));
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
        case "meter":
          draft.meterLabel = value;
          break;
        case "tempo":
          draft.tempo = Number(value) || 100;
          break;
      }
    });
  };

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
            <select value={tune.key.label}>
              {KEY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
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
              min={30}
              max={240}
              value={tune.tempo}
              onChange={(e) => updateHeader("tempo", e.target.value)}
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

      {/* 浮动工具层（位置由 Canvas 点击决定） */}
      {activeFloat === "note" && (
        <FloatNoteEditor anchor={anchor} onClose={() => setActiveFloat(null)} />
      )}
      {activeFloat === "chord" && (
        <FloatChordPicker anchor={anchor} onClose={() => setActiveFloat(null)} />
      )}
      {activeFloat === "lyric" && (
        <FloatLyricEditor anchor={anchor} onClose={() => setActiveFloat(null)} />
      )}
      {activeFloat === "piano" && <MiniPiano onClose={() => setActiveFloat(null)} />}
    </div>
  );
};

// ========== 浮动工具子组件 ==========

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

const FloatNoteEditor: React.FC<{ anchor: { x: number; y: number }; onClose: () => void }> = ({ anchor, onClose }) => {
  const notes = ["C", "D", "E", "F", "G", "A", "B", "c", "d", "e", "f", "g"];
  const accidentals = ["𝄫", "♭", "♮", "♯", "𝄪"];
  const durations = [
    { label: "1/16", value: 0.25 },
    { label: "1/8", value: 0.5 },
    { label: "1/4", value: 1 },
    { label: "1/2", value: 2 },
    { label: "1", value: 4 },
  ];
  return (
    <FloatWrap anchor={anchor} title="🎹 音符工具（点击 Canvas 任意位置移动）" onClose={onClose}>
      <div className="abc-float-row">
        {notes.map((n) => (
          <button key={n} className="abc-float-btn">{n}</button>
        ))}
      </div>
      <div className="abc-float-row">
        {accidentals.map((a) => (
          <button key={a} className="abc-float-btn">{a}</button>
        ))}
      </div>
      <div className="abc-float-row">
        {durations.map((d) => (
          <button key={d.value} className="abc-float-btn">{d.label}</button>
        ))}
      </div>
    </FloatWrap>
  );
};

const FloatChordPicker: React.FC<{ anchor: { x: number; y: number }; onClose: () => void }> = ({ anchor, onClose }) => {
  const roots = ["C", "D", "E", "F", "G", "A", "B"];
  const types = ["", "m", "7", "maj7", "m7"];
  return (
    <FloatWrap anchor={anchor} extraY={20} title="🎵 和弦标记" onClose={onClose}>
      {roots.map((root) => (
        <div key={root} className="abc-float-row">
          {types.map((t) => (
            <button key={root + t} className="abc-float-btn">
              {root}
              {t}
            </button>
          ))}
        </div>
      ))}
    </FloatWrap>
  );
};

const FloatLyricEditor: React.FC<{ anchor: { x: number; y: number }; onClose: () => void }> = ({ anchor, onClose }) => (
  <FloatWrap anchor={anchor} title="📝 歌词 syllable" onClose={onClose}>
    <textarea className="abc-float-lyric" defaultValue="闪-烁 的 星 挂 在 天 空" />
    <div className="abc-float-row" style={{ marginTop: 6 }}>
      <button className="abc-float-btn">用 - 连音节</button>
      <button className="abc-float-btn">用 _ 延音</button>
    </div>
  </FloatWrap>
);

const MiniPiano: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="abc-mini-piano" onClick={(e) => e.stopPropagation()}>
    <div className="abc-mini-piano__header">
      <span>🎼 Mini Piano</span>
      <button className="abc-float-tool__close" onClick={onClose}>×</button>
    </div>
    <div className="abc-mini-piano__keys">
      <div className="abc-piano-white">
        {["C", "D", "E", "F", "G", "A", "B", "c", "d"].map((n) => (
          <div key={n} className="abc-piano-white-key">{n}</div>
        ))}
      </div>
      <div className="abc-piano-black">
        <div className="abc-piano-black-key" />
        <div className="abc-piano-black-key" />
        <div style={{ width: 14 }} />
        <div className="abc-piano-black-key" />
        <div className="abc-piano-black-key" />
        <div className="abc-piano-black-key" />
        <div style={{ width: 14 }} />
        <div className="abc-piano-black-key" />
        <div className="abc-piano-black-key" />
      </div>
    </div>
  </div>
);

export default InlineModePanel;
