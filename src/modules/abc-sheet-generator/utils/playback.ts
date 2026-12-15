// Web Audio 曲谱播放器：支持多声部音量/Mute/Solo、音色（waveform + ADSR envelope）、节拍器、选区循环、seek
// —— 设计原则：ScorePlayer 是唯一事实源，所有 UI 状态只读取 getProgress() + isPlaying()，不反过来决定控制分支
import type { Tune } from "@/modules/abc-sheet-generator/types";
import { midiToFrequency } from "@/modules/abc-sheet-generator/utils/keySignature";

// —— 音色预设（简化 ADSR 包络）——
export type Waveform = "triangle" | "sine" | "square" | "sawtooth";

export interface TimbrePreset {
  name: string;
  wave: Waveform;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  peakGain: number;
  sustainGain: number;
  filterFreq: number; // lowpass cutoff Hz
}

export const TIMBRES: TimbrePreset[] = [
  { name: "钢琴 (triangle)", wave: "triangle", attack: 0.005, decay: 0.18, sustain: 0.35, release: 0.25, peakGain: 0.85, sustainGain: 0.55, filterFreq: 4200 },
  { name: "正弦 (sine)",    wave: "sine",      attack: 0.01,  decay: 0.15, sustain: 0.5,  release: 0.35, peakGain: 0.7,  sustainGain: 0.6,  filterFreq: 3200 },
  { name: "簧片 (sawtooth)", wave: "sawtooth",  attack: 0.003, decay: 0.25, sustain: 0.55, release: 0.22, peakGain: 0.42, sustainGain: 0.3,  filterFreq: 5200 },
  { name: "方波 (square)",  wave: "square",    attack: 0.002, decay: 0.2,  sustain: 0.45, release: 0.18, peakGain: 0.28, sustainGain: 0.2,  filterFreq: 3800 },
  { name: "提琴 (sine+env)", wave: "sine",      attack: 0.12,  decay: 0.12, sustain: 0.65, release: 0.38, peakGain: 0.75, sustainGain: 0.7,  filterFreq: 3000 },
];

interface VoiceGainBranch {
  voiceIndex: number;
  gain: GainNode; // 0..1 音量，0=mute
}

export interface PlayOpts {
  /** BPM（四分音符） */
  bpm: number;
  /** 音色预设 */
  timbre?: TimbrePreset;
  /** 每个声部的音量 (0..1)；缺省 1.0 */
  voiceVolumes?: number[];
  /** 每个声部是否 Solo；true=只听 solo 的声部 */
  voiceSolos?: boolean[];
  /** 每个声部是否 Mute；缺省 false */
  voiceMutes?: boolean[];
  /** 播放选区（beat 数，含 start 不含 end），null=整首 */
  range?: { startBeat: number; endBeat: number } | null;
  /** 是否启用节拍器 */
  metronome?: boolean;
  /** 节拍器音量 */
  metronomeVolume?: number;
  /** 一小节的节拍数（节拍器强拍标记用） */
  beatsPerMeasure?: number;
}

export interface PlayHandlers {
  /** 当前高亮 noteId（null=无） */
  onTick: (noteId: number | null) => void;
  /** 进度（0..1）+ 当前 beat 数 */
  onProgress: (progress: number, beat: number) => void;
  /** 播放结束（正常完成） */
  onEnd: () => void;
}

interface TrackedNode {
  osc: OscillatorNode;
  gain: GainNode;
  filter: BiquadFilterNode;
}

export class ScorePlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voiceBranches: VoiceGainBranch[] = []; // voiceIndex → GainNode
  private nodes: TrackedNode[] = [];
  private frame: number | null = null;
  private endTimer: number | null = null;
  private startedAt = 0;
  private beat = 0;
  private totalBeats = 0;
  private rangeStart = 0;
  private timeline: { id: number; start: number; end: number; voiceIndex: number }[] = [];
  private handlers: PlayHandlers | null = null;
  private lastActive: number | null = null;
  private stopped = true;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  // —— 建立声部增益分支：voiceIndex → GainNode，都挂在 master 下 ——
  private ensureVoiceBranches(voiceCount: number, opts: PlayOpts) {
    if (!this.ctx || !this.master) return;
    // 清理旧
    for (const b of this.voiceBranches) {
      b.gain.disconnect();
    }
    this.voiceBranches = [];

    const hasSolo = opts.voiceSolos?.some((s) => s === true) ?? false;

    for (let v = 0; v < Math.max(1, voiceCount); v++) {
      const g = this.ctx.createGain();
      g.connect(this.master);
      // 默认音量：1.0，mute/solo/volume 都在这一层叠乘
      const base = opts.voiceVolumes?.[v] ?? 1;
      const muted = opts.voiceMutes?.[v] ?? false;
      const solo = opts.voiceSolos?.[v] ?? false;
      const final = muted ? 0 : hasSolo ? (solo ? base : 0) : base;
      g.gain.value = final;
      this.voiceBranches.push({ voiceIndex: v, gain: g });
    }
  }

  private scheduleNote(
    midi: number,
    when: number,
    seconds: number,
    voiceIndex: number,
    timbre: TimbrePreset,
  ) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const branch = this.voiceBranches[voiceIndex] ?? this.voiceBranches[0];
    if (!branch) return;

    // —— ADSR 包络 ——
    const gain = ctx.createGain();
    const peakAt = when + timbre.attack;
    const sustainAt = peakAt + timbre.decay;
    const releaseAt = when + seconds;
    const endAt = releaseAt + timbre.release;

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(timbre.peakGain, peakAt);
    gain.gain.exponentialRampToValueAtTime(timbre.sustainGain, sustainAt);
    gain.gain.setValueAtTime(timbre.sustainGain, Math.max(sustainAt, releaseAt - 0.001));
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    // —— 低通滤波 ——
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = timbre.filterFreq;
    gain.connect(filter);
    filter.connect(branch.gain);

    // —— 振荡器 ——
    const osc = ctx.createOscillator();
    osc.type = timbre.wave;
    osc.frequency.value = midiToFrequency(midi);
    osc.connect(gain);
    osc.start(when);
    osc.stop(endAt + 0.05);
    this.nodes.push({ osc, gain, filter });
  }

  // —— 节拍器：在每个 beat 的开始打一个短 beep ——
  private scheduleMetronome(opts: PlayOpts, ctx: AudioContext, beat: number, startBeat: number, endBeat: number) {
    if (!opts.metronome || !this.master) return;
    const beepVol = opts.metronomeVolume ?? 0.18;
    const perMeasure = Math.max(1, opts.beatsPerMeasure ?? 4);
    for (let b = Math.ceil(startBeat); b < endBeat; b++) {
      const when = this.startedAt + b * beat;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(beepVol, when + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);

      const osc = ctx.createOscillator();
      osc.type = "square";
      // 第一拍用高音（accent），其余稍低
      osc.frequency.value = b % perMeasure === 0 ? 2400 : 1600;
      osc.connect(g);
      g.connect(this.master);
      osc.start(when);
      osc.stop(when + 0.1);
      this.nodes.push({ osc, gain: g, filter: ctx.createBiquadFilter() }); // filter 占位，统一 TrackedNode
    }
  }

  // 播放整首（或选区）—— opts 里所有参数都在 play 内部消费，UI 不反向决定分支
  play(tune: Tune, opts: PlayOpts, handlers: PlayHandlers) {
    this.stop();
    const ctx = this.ensureContext();
    this.beat = 60 / Math.max(30, Math.min(300, opts.bpm));
    const startAt = ctx.currentTime + 0.18;
    this.startedAt = startAt;
    this.handlers = handlers;
    this.lastActive = null;
    this.timeline = [];
    this.stopped = false;

    // —— 选区：startBeat / endBeat ——
    const totalBeats = tune.totalQuarters;
    const range = opts.range;
    const startBeat = range ? Math.max(0, range.startBeat) : 0;
    const endBeat = range ? Math.min(totalBeats, range.endBeat) : totalBeats;
    this.rangeStart = startBeat;
    this.totalBeats = endBeat - startBeat;
    if (this.totalBeats <= 0) {
      this.handlers.onEnd();
      return;
    }

    // —— 声部增益分支 ——
    const voiceCount = Math.max(1, tune.voices.length);
    this.ensureVoiceBranches(voiceCount, opts);

    const timbre = opts.timbre ?? TIMBRES[0];

    // —— 调度 notes（按 voice 分离）——
    for (let vIdx = 0; vIdx < tune.voices.length; vIdx++) {
      const voice = tune.voices[vIdx];
      for (const note of voice.notes) {
        if (note.isRest || note.pitches.length === 0 || note.duration <= 0) continue;
        const absStart = note.start; // 相对全曲
        const absEnd = absStart + note.duration;
        if (absEnd <= startBeat || absStart >= endBeat) continue; // 选区外跳过
        const clipStart = Math.max(absStart, startBeat);
        const clipEnd = Math.min(absEnd, endBeat);
        const localStart = clipStart - startBeat; // 相对选区起点
        const when = startAt + localStart * this.beat;
        const seconds = Math.max(0.08, (clipEnd - clipStart) * this.beat * 0.94);
        note.pitches.forEach((pitch) => this.scheduleNote(pitch.midi, when, seconds, vIdx, timbre));
        this.timeline.push({
          id: note.id,
          start: localStart,
          end: localStart + (clipEnd - clipStart),
          voiceIndex: vIdx,
        });
      }
    }

    // —— 节拍器 ——
    this.scheduleMetronome(opts, ctx, this.beat, startBeat, endBeat);

    // —— tick：请求动画帧里更新高亮 + 进度 ——
    let cursor = 0;
    const tick = () => {
      if (this.stopped || !this.ctx) return;
      const elapsed = (this.ctx.currentTime - this.startedAt) / this.beat;

      // 高亮（单一事实：timeline 单调递增）
      while (cursor < this.timeline.length && this.timeline[cursor].end <= elapsed) cursor++;
      const active = cursor < this.timeline.length && this.timeline[cursor].start <= elapsed
        ? this.timeline[cursor]
        : null;
      const id = active ? active.id : null;
      if (id !== this.lastActive) {
        this.lastActive = id;
        this.handlers?.onTick(id);
      }

      // 进度回调
      const progress = this.totalBeats > 0 ? Math.min(1, elapsed / this.totalBeats) : 0;
      this.handlers?.onProgress(progress, elapsed + startBeat);

      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);

    // —— 结束定时器（包含一点尾音余量）——
    this.endTimer = window.setTimeout(
      () => {
        if (this.stopped) return;
        this.handlers?.onTick(null);
        this.handlers?.onEnd();
      },
      Math.max(300, (this.totalBeats * this.beat + 0.5) * 1000),
    );
  }

  // 试听单个音符（点击谱面时）
  // 用独立的 preview 分支（gain=1 直连 master），不借用 voiceBranches[0]，
  // 避免播放中 Mute/Solo/音量设置影响试听，也避免试听被声部分支连坐
  playPreview(midis: number[], seconds = 0.6, wave: Waveform = "triangle", peakGain = 0.5) {
    const ctx = this.ensureContext();
    if (!this.master) return;
    const when = ctx.currentTime + 0.02;
    const previewGain = ctx.createGain();
    previewGain.gain.value = 1;
    previewGain.connect(this.master);

    midis.forEach((midi) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(peakGain, when + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + seconds);

      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.value = midiToFrequency(midi);
      osc.connect(gain);
      gain.connect(previewGain);
      osc.start(when);
      osc.stop(when + seconds + 0.1);
      this.nodes.push({ osc, gain, filter: ctx.createBiquadFilter() });
    });

    // preview 分支用完即回收，避免多次试听累积泄漏
    window.setTimeout(() => {
      try { previewGain.disconnect(); } catch { /* ignore */ }
    }, (seconds + 0.3) * 1000);
  }

  // seek：本质是 stop + play(range from newStart) — Web Audio 不支持真正 seek
  seekToStart(startBeat: number, tune: Tune, opts: PlayOpts, handlers: PlayHandlers) {
    if (!this.ctx || !this.master) return;
    this.play(tune, { ...opts, range: { startBeat, endBeat: opts.range?.endBeat ?? tune.totalQuarters } }, handlers);
  }

  // —— 查询接口（UI 读取，不反向决定分支）——
  isPlaying(): boolean {
    return !this.stopped;
  }

  getProgress(): { progress: number; beat: number; isPlaying: boolean } {
    if (!this.ctx) return { progress: 0, beat: this.rangeStart, isPlaying: false };
    const elapsed = (this.ctx.currentTime - this.startedAt) / this.beat;
    const progress = this.totalBeats > 0 ? Math.min(1, elapsed / this.totalBeats) : 0;
    return { progress, beat: elapsed + this.rangeStart, isPlaying: !this.stopped };
  }

  // setMasterVolume 实时生效（不需要重放）
  setMasterVolume(v: number) {
    if (!this.master) return;
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), this.ctx?.currentTime ?? 0, 0.02);
  }

  // stop：单一事实源，总是清干净
  stop() {
    const hadHandlers = this.handlers;
    this.stopped = true;
    this.handlers = null;
    this.lastActive = null;
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    if (this.endTimer !== null) {
      window.clearTimeout(this.endTimer);
      this.endTimer = null;
    }
    for (const node of this.nodes) {
      try { node.osc.stop(); } catch { /* ignore */ }
      try { node.osc.disconnect(); } catch { /* ignore */ }
      try { node.gain.disconnect(); } catch { /* ignore */ }
      try { node.filter.disconnect(); } catch { /* ignore */ }
    }
    this.nodes = [];
    // 清声部分支
    for (const b of this.voiceBranches) b.gain.disconnect();
    this.voiceBranches = [];
    hadHandlers?.onTick(null);
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
    }
  }
}
