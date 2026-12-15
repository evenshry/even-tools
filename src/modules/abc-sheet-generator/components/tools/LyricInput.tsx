// LyricInput — 按 syllable 编辑当前声部歌词（直接写 raw 字符串更简单，改完 parseAbc 自动同步）
import React, { useMemo, useState } from "react";
import { Button, Input, Segmented, Space, Tag } from "antd";
import { dispatchUpdateAbc } from "@/modules/abc-sheet-generator/store/tuneStore";
import { CJK_RE, splitLyricUnits } from "@/modules/abc-sheet-generator/utils/voiceParser";
import { useActiveVoice, useActiveMeasures } from "./shared";
import { abcStringify } from "@/modules/abc-sheet-generator/utils/abcStringify";
import type { Tune, VoiceLyric, LyricSyllable } from "@/modules/abc-sheet-generator/types";

interface Props {
  tune: Tune;
  activeVoiceIndex: number;
  onActiveVoiceChange: (idx: number) => void;
  compact?: boolean;
}

const LyricInput: React.FC<Props> = ({ tune, activeVoiceIndex, onActiveVoiceChange, compact = false }) => {
  const { voice, allVoices } = useActiveVoice(tune, activeVoiceIndex);
  const { measures } = useActiveMeasures(voice);
  const [text, setText] = useState("");
  const [insertMode, setInsertMode] = useState<"append" | "replace-all">("replace-all");

  const options = useMemo(
    () => allVoices.map((v, i) => ({ label: v.name || `声部${i + 1}`, value: i })),
    [allVoices],
  );

  const syllablesCount = voice.lyrics.reduce((s, l) => s + l.syllables.length, 0);
  const targetNotesCount = measures.reduce((s, m) => s + m.notes.filter((n) => !n.isRest).length, 0);

  const apply = () => {
    const trimmed = text.trim();
    const existing = tune.voices[activeVoiceIndex]?.lyrics ?? [];
    let nextLyrics: VoiceLyric[];

    if (!trimmed) {
      // 输入为空 → 只清空当前声部的歌词，其他声部不动
      nextLyrics = [];
    } else {
      const newVerse: VoiceLyric = {
        verse: insertMode === "append" ? existing.length + 1 : 1,
        // 追加 = 续接铺满（w+:）：接着已有歌词最后一个音符继续绑定，整首歌词逐句铺满全曲
        continued: insertMode === "append" ? true : undefined,
        syllables: parseSyllables(trimmed),
        raw: trimmed,
      };
      nextLyrics = insertMode === "append" ? [...existing, newVerse] : [newVerse];
    }

    // 改权威模型 → stringify → UPDATE_ABC → parseAbc 闭环。
    // 旧实现手工拼 w: 行，但 splitter 把 w: 收进 lyricLines、重建时只读 musicLines，
    // 于是每次「应用」都把已有歌词全丢掉，追加模式自然退化成覆盖。
    const nextTune: Tune = {
      ...tune,
      voices: tune.voices.map((v, i) =>
        i === activeVoiceIndex ? { ...v, lyrics: nextLyrics } : v,
      ),
    };
    dispatchUpdateAbc(abcStringify(nextTune));
    setText("");
  };

  return (
    <div className="abc-tools__lyric">
      {!compact && allVoices.length > 1 && (
        <div className="abc-tools__row">
          <span>声部：</span>
          <Segmented
            size="small"
            value={activeVoiceIndex}
            options={options}
            onChange={(v) => {
              onActiveVoiceChange(v as number);
              setText("");
            }}
          />
        </div>
      )}

      <div className="abc-tools__row">
        <Tag>目标声部：{voice.name}</Tag>
        <Tag>音符数：{targetNotesCount}</Tag>
        <Tag>当前歌词 syllable：{syllablesCount}</Tag>
        {syllablesCount > 0 && syllablesCount !== targetNotesCount && (
          <Tag color="warning">⚠ 音节/音符数不匹配</Tag>
        )}
      </div>

      <div className="abc-tools__row">
        <span>模式：</span>
        <Segmented
          size="small"
          value={insertMode}
          options={[
            { label: "替换当前歌词", value: "replace-all" },
            { label: "追加歌词（续接铺满）", value: "append" },
          ]}
          onChange={(v) => setInsertMode(v as "append" | "replace-all")}
        />
      </div>

      <Input.TextArea
        size="small"
        rows={3}
        placeholder={"一闪一闪亮晶晶满天都是小星星\n（一字对一音；无字的音符用 - 占位，连续两个 - 表示连续两音无字）"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      <Space style={{ marginTop: 8 }}>
        <Button size="small" type="primary" onClick={apply}>
          应用歌词
        </Button>
        <Button size="small" onClick={() => setText("")}>
          清空输入
        </Button>
      </Space>

      {/* 当前已有的歌词预览 */}
      {voice.lyrics.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 4 }}>已有歌词预览：</div>
          {voice.lyrics.map((v) => (
            <div key={v.verse} style={{ fontSize: 12, marginBottom: 2 }}>
              verse {v.verse}:{" "}
              {v.syllables.map((s, i) => (
                <span key={i} style={{ marginRight: 4, color: s.extension ? "#d48806" : undefined }}>
                  {s.text || "·"}
                  {s.extension && "_"}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// —— 内部工具：把用户输入的歌词切成 syllables ——
// 口径与 voiceParser 一字一音规则一致（复用同一拆分函数）：
// 中文一个字对应一个音符；独立的 "-" / "_" 占一个无字音符；
// 纯 ASCII 音节（如 "la-"）整体一个音节，尾部 "-" 为词内连字。
// noteIndex 仅占位，真实绑定由 parseAbc 按音符顺序重排。
function parseSyllables(input: string): LyricSyllable[] {
  const result: LyricSyllable[] = [];
  for (const chunk of input.trim().split(/\s+/).filter(Boolean)) {
    for (const unit of splitLyricUnits(chunk)) {
      if (unit === "-" || unit === "_") {
        result.push({ text: "", extension: true, noteIndex: result.length });
      } else if (CJK_RE.test(unit)) {
        result.push({ text: unit, extension: false, noteIndex: result.length });
      } else {
        result.push({
          text: unit.replace(/-+$/, ""),
          extension: /-+$/.test(unit),
          noteIndex: result.length,
        });
      }
    }
  }
  return result;
}

export default LyricInput;
