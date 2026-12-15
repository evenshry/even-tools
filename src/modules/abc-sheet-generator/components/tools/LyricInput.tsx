// LyricInput — 按 syllable 编辑当前声部歌词（直接写 raw 字符串更简单，改完 parseAbc 自动同步）
import React, { useMemo, useState } from "react";
import { Button, Input, Segmented, Space, Tag } from "antd";
import { dispatchUpdateAbc } from "@/modules/abc-sheet-generator/store/tuneStore";
import { useActiveVoice, useActiveMeasures } from "./shared";
import { splitVoiceBlocks } from "@/modules/abc-sheet-generator/utils/splitter";
import type { Tune } from "@/modules/abc-sheet-generator/types";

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
    if (!trimmed) {
      // 空 → 清空当前声部歌词（重新 parse 会自动覆盖）
      // 简单方案：重写原 abcText 去掉当前声部所有 w: 行
      // 我们走 dispatchUpdateTune + abcStringify 更安全
      dispatchUpdateAbc(rebuildAbcWithoutVoiceLyrics(tune));
      return;
    }

    // w: 后面跟 syllables： "闪-烁 的 星" 按空格/连字符切 syllable
    const newLyricLine = `w: ${trimmed}`;

    // 简单方案：用 splitter 拿到 source，定位到对应 voice block，加/替换 w: 行
    // 但我们没有原始 source 了（UPDATE_TUNE 后 abcStringify 会重写）
    // 所以用 abcStringify → parseAbc 闭环：当前 tune → 改写 abcText → parse
    const rawAbc = reconstructAbc(tune, activeVoiceIndex, newLyricLine, insertMode === "append");
    dispatchUpdateAbc(rawAbc);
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
            { label: "追加 verse", value: "append" },
          ]}
          onChange={(v) => setInsertMode(v as "append" | "replace-all")}
        />
      </div>

      <Input.TextArea
        size="small"
        rows={3}
        placeholder={"闪-烁 的 星 挂 在 天 空\n（每个空格/连字符分隔一个音节）"}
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

// —— 内部工具：用 splitter/abcStringify 的 API 把歌词行插到对应 voice block 后再重新 parse

function rebuildAbcWithoutVoiceLyrics(tune: Tune): string {
  // 简单粗暴：abcStringify 不输出歌词（因为 tune.voices[].lyrics 还在）
  // 所以我们用 rebuildAbc 走通用路径，传空 w: 或直接过滤
  return reconstructAbc(tune, 0, "", false);
}

function reconstructAbc(
  tune: Tune,
  voiceIdx: number,
  newLyricLine: string,
  append: boolean,
): string {
  // abcStringify 目前不输出歌词，所以我们先拿到它的结果，再手工拼 w: 行
  // 这不是最优但最可靠的方式
  const { abcStringify } = require("@/modules/abc-sheet-generator/utils/abcStringify") as typeof import("@/modules/abc-sheet-generator/utils/abcStringify");
  const base = abcStringify(tune);

  // 用 splitter 找到目标 voice block 的末尾插入点
  const { globalHeader, blocks } = splitVoiceBlocks(base);
  if (blocks.length > voiceIdx) {
    const block = blocks[voiceIdx];
    // 过滤掉已有的 w: 行（replace 模式）
    const nonLyricMusic = block.musicLines.filter((l) => !/^\s*w\s*:/i.test(l.text));
    const extraLines = append && newLyricLine
      ? [{ text: newLyricLine, lineNo: 0 }]
      : newLyricLine
        ? [{ text: newLyricLine, lineNo: 0 }]
        : [];
    block.musicLines = [...nonLyricMusic, ...extraLines];
  }

  // 重建 source
  const lines: string[] = [];
  for (const h of globalHeader) {
    if (/^V\s*:/i.test(`${h.field}:${h.value}`)) continue; // 全局 header 没有 V:，跳过
    lines.push(`${h.field}:${h.value}`);
  }
  for (const block of blocks) {
    if (block.headerLines.length > 0) {
      const vline = block.headerLines.find((h) => /^V$/i.test(h.field));
      if (vline) lines.push(`V:${vline.value}`);
      for (const h of block.headerLines) {
        if (/^V$/i.test(h.field)) continue;
        lines.push(`${h.field}:${h.value}`);
      }
    }
    for (const ml of block.musicLines) {
      lines.push(ml.text);
    }
  }
  return lines.join("\n");
}

export default LyricInput;
