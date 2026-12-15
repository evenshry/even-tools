// ChordPalette — 点按和弦符号 → 插入当前 measure 所有音符的 chordSymbol
import React, { useMemo } from "react";
import { Button, Input, Segmented, Space } from "antd";
import { dispatchUpdateTune } from "@/modules/abc-sheet-generator/store/tuneStore";
import { useActiveVoice, useActiveMeasures } from "./shared";
import type { Tune } from "@/modules/abc-sheet-generator/types";

const PRESETS_BY_ROOT: Record<string, string[]> = {
  C: ["C", "Cm", "C7", "Cmaj7", "Cm7"],
  D: ["D", "Dm", "D7", "Dmaj7", "Dm7"],
  E: ["E", "Em", "E7", "Em7"],
  F: ["F", "Fm", "F7", "Fmaj7"],
  G: ["G", "Gm", "G7", "Gmaj7", "Gm7"],
  A: ["A", "Am", "A7", "Am7"],
  B: ["B", "Bm", "B7", "Bdim"],
};
const ROOTS = Object.keys(PRESETS_BY_ROOT);

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  compact?: boolean;
}

const ChordPalette: React.FC<Props> = ({ tune, activeVoiceIndex, onActiveVoiceChange, compact = false }) => {
  const { voice, allVoices } = useActiveVoice(tune, activeVoiceIndex);
  const { measures } = useActiveMeasures(voice);

  const options = useMemo(
    () => allVoices.map((v, i) => ({ label: v.name || `声部${i + 1}`, value: i })),
    [allVoices],
  );

  const insertChord = (symbol: string, where: "current" | "first-empty") => {
    dispatchUpdateTune((draft) => {
      const v = draft.voices[activeVoiceIndex];
      if (!v) return;
      if (where === "current" && measures.length > 0) {
        const m = v.measures[measures.length - 1];
        // 清空再填（同一个 measure 内通常只画一个和弦标记）
        for (const n of m.notes) n.chordSymbol = "";
        if (m.notes.length > 0) m.notes[0].chordSymbol = symbol;
      } else {
        // 找第一个没有 chordSymbol 的 measure
        for (const m of v.measures) {
          const hasChord = m.notes.some((n) => n.chordSymbol);
          if (!hasChord && m.notes.length > 0) {
            m.notes[0].chordSymbol = symbol;
            return;
          }
        }
        // 全有就加末尾
        if (v.measures.length > 0) {
          const last = v.measures[v.measures.length - 1];
          if (last.notes.length > 0) last.notes[0].chordSymbol = symbol;
        }
      }
    });
  };

  const clearAll = () => {
    dispatchUpdateTune((draft) => {
      const v = draft.voices[activeVoiceIndex];
      if (!v) return;
      for (const m of v.measures) for (const n of m.notes) n.chordSymbol = "";
    });
  };

  const [custom, setCustom] = React.useState("");

  return (
    <div className={`abc-tools__chord${compact ? " abc-tools__chord--compact" : ""}`}>
      {allVoices.length > 1 && (
        <div className="abc-tools__row">
          <span>声部：</span>
          <Segmented
            size="small"
            value={activeVoiceIndex}
            options={options}
            onChange={(v) => onActiveVoiceChange(v as number)}
          />
        </div>
      )}

      <div className="abc-tools__chord-groups">
        {ROOTS.map((root) => (
          <div key={root} className="abc-tools__chord-row">
            <span className="abc-tools__chord-root">{root}</span>
            <Space size={4} wrap>
              {PRESETS_BY_ROOT[root].map((ch) => (
                <Button
                  key={ch}
                  size="small"
                  onClick={() => insertChord(ch, "first-empty")}
                >
                  {ch}
                </Button>
              ))}
            </Space>
          </div>
        ))}
      </div>

      <div className="abc-tools__row">
        <Input
          size="small"
          placeholder="自定义和弦，如 G#dim"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onPressEnter={() => {
            if (custom.trim()) {
              insertChord(custom.trim(), "first-empty");
              setCustom("");
            }
          }}
          style={{ width: 160 }}
        />
        <Button size="small" onClick={() => insertChord(custom.trim(), "first-empty")} disabled={!custom.trim()}>
          插入
        </Button>
        <Button size="small" danger onClick={clearAll}>
          清除全部
        </Button>
      </div>
      <div style={{ opacity: 0.6, fontSize: 12 }}>
        当前声部共 {measures.length} 小节，已标记 {voice.measures.filter((m) => m.notes.some((n) => n.chordSymbol)).length} 个和弦
      </div>
    </div>
  );
};

export default ChordPalette;
