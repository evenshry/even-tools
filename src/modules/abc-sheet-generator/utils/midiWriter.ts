// MIDI SMF 二进制 writer：Header chunk + Track chunk（音符按绝对时间转 deltaTime）
// 单声部或多声部都走一个 Track（type 0），所有事件按 tick 排序
import type { Tune } from "@/modules/abc-sheet-generator/types";

const DEFAULT_PPQ = 480; // 每四分音符 ticks

// —— 可变长整数（MIDI varlen）——
function writeVarLen(value: number): number[] {
  const out: number[] = [];
  let v = value;
  do {
    let byte = v & 0x7f;
    v >>= 7;
    if (v > 0) byte |= 0x80;
    out.unshift(byte);
  } while (v > 0);
  return out;
}

function u16(n: number): number[] {
  return [(n >> 8) & 0xff, n & 0xff];
}
function u32(n: number): number[] {
  return [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export interface MidiOptions {
  /** 四分音符 BPM */
  bpm?: number;
  /** 每小节拍数（用于拍号 meta 事件） */
  beatsPerMeasure?: number;
  /** 每拍音符值（通常 4） */
  beatNote?: number;
}

export function tuneToMidi(tune: Tune, opts: MidiOptions = {}): Uint8Array {
  const bpm = opts.bpm ?? tune.tempo ?? 100;
  const bpm_us = Math.round(60_000_000 / bpm);
  const ppq = DEFAULT_PPQ;
  const beatsPerMeasure = opts.beatsPerMeasure ?? ((tune.meterNumerator || 4) * 4) / (tune.meterDenominator || 4);
  const beatNote = opts.beatNote ?? 4;

  // 收集所有 noteOn/noteOff 事件（tick 绝对时间）
  interface Evt { tick: number; type: "on" | "off"; midi: number; channel: number; velocity: number }
  const events: Evt[] = [];

  for (let vIdx = 0; vIdx < tune.voices.length; vIdx++) {
    const voice = tune.voices[vIdx];
    const channel = vIdx % 16; // 最多 16 声部，循环分配 channel
    for (const note of voice.notes) {
      if (note.isRest || note.pitches.length === 0 || note.duration <= 0) continue;
      const startTick = Math.round(note.start * ppq);
      const endTick = Math.round((note.start + note.duration) * ppq);
      for (const pitch of note.pitches) {
        const midi = Math.max(0, Math.min(127, pitch.midi));
        events.push({ tick: startTick, type: "on", midi, channel, velocity: 96 });
        events.push({ tick: endTick, type: "off", midi, channel, velocity: 0 });
      }
    }
  }
  events.sort((a, b) => a.tick - b.tick);

  const bytes: number[] = [];

  // —— Header chunk ——
  bytes.push(0x4d, 0x54, 0x68, 0x64); // "MThd"
  bytes.push(...u32(6)); // length=6
  bytes.push(...u16(0)); // format 0（单轨）
  bytes.push(...u16(1)); // 1 track
  bytes.push(...u16(ppq)); // PPQ

  // —— Track chunk ——
  const trackData: number[] = [];

  // meta: tempo
  trackData.push(...writeVarLen(0)); // delta tick
  trackData.push(0xff, 0x51, 0x03); // tempo meta (0x03 字节)
  trackData.push(...u32(bpm_us).slice(1)); // 3 字节 us/quarter

  // meta: time signature
  trackData.push(...writeVarLen(0));
  trackData.push(0xff, 0x58, 0x04);
  trackData.push(Math.min(255, Math.round(beatsPerMeasure))); // num
  trackData.push(beatNote === 4 ? 2 : beatNote === 8 ? 3 : 1); // den (2^den)
  trackData.push(24, 8); // clocks per beat / 32nds per quarter

  // meta: track name
  const titleBytes = [...(tune.title || "").slice(0, 60)].map((c) => c.charCodeAt(0));
  trackData.push(...writeVarLen(0));
  trackData.push(0xff, 0x03, titleBytes.length, ...titleBytes);

  // 所有 note events
  let lastTick = 0;
  let lastStatusByte = -1;
  for (const e of events) {
    const delta = e.tick - lastTick;
    lastTick = e.tick;
    const statusByte = (e.type === "on" ? 0x90 : 0x80) | e.channel;
    trackData.push(...writeVarLen(delta));
    // 运行状态优化：同 status 省略
    if (statusByte !== lastStatusByte) {
      trackData.push(statusByte);
      lastStatusByte = statusByte;
    }
    trackData.push(e.midi, e.velocity);
  }

  // meta: end of track
  trackData.push(...writeVarLen(0));
  trackData.push(0xff, 0x2f, 0x00);

  bytes.push(0x4d, 0x54, 0x72, 0x6b); // "MTrk"
  bytes.push(...u32(trackData.length));
  bytes.push(...trackData);

  return new Uint8Array(bytes);
}

export function downloadMidi(tune: Tune, filename: string, opts?: MidiOptions) {
  const data = tuneToMidi(tune, opts);
  const ab = new ArrayBuffer(data.length);
  new Uint8Array(ab).set(data);
  const blob = new Blob([ab as BlobPart], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename.trim() || "曲谱"}.mid`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
