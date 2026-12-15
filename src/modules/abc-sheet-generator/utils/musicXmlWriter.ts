// MusicXML 4.0 writer：Tune → XML 字符串（partwise，每个声部一个 <part>）
import type { Tune } from "@/modules/abc-sheet-generator/types";

function xmlEscape(s: string): string {
  return s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c] || c));
}

// 把 MIDI step + octave 拆成 MusicXML 的 step + octave + alter
// step: C D E F G A B → 0..6
// noteNameStep: [0,2,4,5,7,9,11] 对应 C D E F G A B
const NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"];
const NOTE_MIDI_STEP = [0, 2, 4, 5, 7, 9, 11];

function midiToMusicXml(midi: number): { step: string; octave: number; alter: number } {
  const pc = ((midi % 12) + 12) % 12;
  let bestStep = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < 7; i++) {
    const diff = pc - NOTE_MIDI_STEP[i];
    if (Math.abs(diff) < Math.abs(bestDiff)) {
      bestDiff = diff;
      bestStep = i;
    }
  }
  const octave = Math.floor(midi / 12) - 1 + (bestStep <= 1 && bestDiff > 0 ? 0 : 0);
  const totalSemis = NOTE_MIDI_STEP[bestStep] + 12 * (octave + 1);
  let alter = midi - totalSemis;
  // 规范化到 -2..+2
  while (alter > 1) alter -= 12;
  while (alter < -2) alter += 12;
  return { step: NOTE_NAMES[bestStep], octave, alter };
}

function durationToType(durationInQuarters: number): { type: string; dots: number; divisions: number } {
  // MusicXML 的 type 用 durations 表
  const typeMap: Record<number, string> = {
    16: "whole",
    12: "half", // 附点二分
    8: "half",
    6: "quarter", // 附点四分
    4: "quarter",
    3: "eighth", // 附点八分
    2: "eighth",
    1.5: "sixteenth", // 附点十六（罕见）
    1: "sixteenth",
    0.5: "thirtysecond",
  };
  // 计算附点数：durations 表中 duration - type 本身可能带 .5 / .25 / .125
  // 简化：直接取最近的 typeMap key，dots 由原 duration % 1 推断
  const key = Math.round(durationInQuarters * 100) / 100;
  if (typeMap[key] != null) {
    return { type: typeMap[key], dots: 0, divisions: 4 };
  }
  // 尝试附点
  for (const dotCount of [1, 2]) {
    const baseDur = durationInQuarters / (1 + (1 - Math.pow(0.5, dotCount)));
    const bk = Math.round(baseDur * 100) / 100;
    if (typeMap[bk] != null) {
      return { type: typeMap[bk], dots: dotCount, divisions: 4 };
    }
  }
  // 兜底：转成 divisions 最接近的八分音符
  return { type: "eighth", dots: 0, divisions: 4 };
}

export function tuneToMusicXml(tune: Tune): string {
  const { meterNumerator, meterDenominator, tempo, key } = tune;

  const parts: string[] = [];
  parts.push(
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">`,
  );
  parts.push(`<part-list>`);
  parts.push(
    `<score-part id="P1"><part-name>${xmlEscape(tune.voices[0]?.name || "Piano")}</part-name></score-part>`,
  );
  parts.push(`</part-list>`);

  for (let vIdx = 0; vIdx < tune.voices.length; vIdx++) {
    const voice = tune.voices[vIdx];
    parts.push(`<part id="P${vIdx + 1}">`);

    for (const measure of voice.measures) {
      parts.push(`<measure number="${measure.index + 1}">`);

      // 属性（第一小节）
      if (measure.index === 0) {
        parts.push(`<attributes>`);
        parts.push(`<divisions>4</divisions>`);
        parts.push(
          `<key><fifths>${key.accidentals}</fifths><mode>${key.mode === "minor" ? "minor" : "major"}</mode></key>`,
        );
        parts.push(
          `<time><beats>${meterNumerator || 4}</beats><beat-type>${meterDenominator || 4}</beat-type></time>`,
        );
        parts.push(`</attributes>`);
        // 速度
        parts.push(
          `<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempo || 100}</per-minute></metronome></direction-type></direction>`,
        );
      }

      for (const note of measure.notes) {
        if (note.isRest) {
          const { type, dots } = durationToType(note.duration);
          parts.push(`<note><rest/><duration>${Math.round(note.duration * 4)}</duration><type>${type}</type>${dots > 0 ? `<dot/>`.repeat(dots) : ""}</note>`);
        } else if (note.pitches.length === 1) {
          const pitch = note.pitches[0];
          const { step, octave, alter } = midiToMusicXml(pitch.midi);
          const { type, dots } = durationToType(note.duration);
          let tieEl = "";
          if (note.tieToNext) tieEl = `<tie type="start"/>`;
          let slurEl = "";
          if (note.slurStart) slurEl = `<slur type="start"/>`;
          if (note.slurEnd) slurEl = `<slur type="stop"/>`;
          parts.push(
            `<note><pitch><step>${step}</step><octave>${octave}</octave>${alter !== 0 ? `<alter>${alter}</alter>` : ""}</pitch><duration>${Math.round(note.duration * 4)}</duration><type>${type}</type>${dots > 0 ? `<dot/>`.repeat(dots) : ""}${tieEl}${slurEl}</note>`,
          );
        } else {
          // 和弦（多个 pitch 一个 duration）
          const { type, dots } = durationToType(note.duration);
          for (let pIdx = 0; pIdx < note.pitches.length; pIdx++) {
            const pitch = note.pitches[pIdx];
            const { step, octave, alter } = midiToMusicXml(pitch.midi);
            const chord = pIdx > 0 ? `<chord/>` : "";
            parts.push(
              `<note>${chord}<pitch><step>${step}</step><octave>${octave}</octave>${alter !== 0 ? `<alter>${alter}</alter>` : ""}</pitch>${pIdx === 0 ? `<duration>${Math.round(note.duration * 4)}</duration><type>${type}</type>${dots > 0 ? `<dot/>`.repeat(dots) : ""}` : ""}</note>`,
            );
          }
        }
      }

      parts.push(`</measure>`);
    }

    parts.push(`</part>`);
  }

  parts.push(`</score-partwise>`);
  return parts.join("\n");
}

export function downloadMusicXml(tune: Tune, filename: string) {
  const xml = tuneToMusicXml(tune);
  const blob = new Blob([xml], { type: "text/xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename.trim() || "曲谱"}.musicxml`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
