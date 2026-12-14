// Web Audio 曲谱播放器：按 ABC 解析结果调度音符
import type { Tune } from "@/modules/abc-sheet-generator/types";
import { midiToFrequency } from "@/modules/abc-sheet-generator/utils/keySignature";

interface PlayHandlers {
  onTick: (noteId: number | null) => void;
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
  private nodes: TrackedNode[] = [];
  private frame: number | null = null;
  private endTimer: number | null = null;
  private startedAt = 0;
  private timeline: { id: number; start: number; end: number }[] = [];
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

  private scheduleNote(midi: number, when: number, seconds: number) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.5, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.24, when + Math.min(0.3, seconds * 0.45));
    gain.gain.setTargetAtTime(0.0001, when + seconds, 0.05);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2800;
    gain.connect(filter);
    filter.connect(this.master);

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = midiToFrequency(midi);
    osc.connect(gain);
    osc.start(when);
    osc.stop(when + seconds + 0.3);
    this.nodes.push({ osc, gain, filter });
  }

  // 播放整首曲谱
  play(tune: Tune, bpm: number, handlers: PlayHandlers) {
    this.stop();
    const ctx = this.ensureContext();
    const beat = 60 / Math.max(30, Math.min(300, bpm));
    const startAt = ctx.currentTime + 0.15;
    this.startedAt = startAt;
    this.handlers = handlers;
    this.lastActive = null;
    this.timeline = [];
    this.stopped = false;

    for (const note of tune.notes) {
      if (note.isRest || note.pitches.length === 0 || note.duration <= 0) continue;
      const when = startAt + note.start * beat;
      const seconds = Math.max(0.08, note.duration * beat * 0.94);
      note.pitches.forEach((pitch) => this.scheduleNote(pitch.midi, when, seconds));
      this.timeline.push({ id: note.id, start: note.start, end: note.start + note.duration });
    }

    const totalSeconds = tune.totalQuarters * beat;
    let cursor = 0;
    const tick = () => {
      if (this.stopped || !this.ctx) return;
      const elapsed = (this.ctx.currentTime - this.startedAt) / beat;
      // 游标前进：timeline 已按 start 升序，elapsed 单调递增
      while (cursor < this.timeline.length && this.timeline[cursor].end <= elapsed) cursor++;
      const active = cursor < this.timeline.length && this.timeline[cursor].start <= elapsed
        ? this.timeline[cursor]
        : null;
      const id = active ? active.id : null;
      if (id !== this.lastActive) {
        this.lastActive = id;
        this.handlers?.onTick(id);
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
    this.endTimer = window.setTimeout(
      () => {
        if (this.stopped) return;
        this.handlers?.onTick(null);
        this.handlers?.onEnd();
      },
      Math.max(300, (totalSeconds + 0.4) * 1000),
    );
  }

  // 试听单个音符（点击谱面时使用）
  playPreview(midis: number[], seconds = 0.6) {
    const ctx = this.ensureContext();
    const when = ctx.currentTime + 0.02;
    midis.forEach((midi) => this.scheduleNote(midi, when, seconds));
  }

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
      try {
        node.osc.stop();
      } catch {
        // 已停止的振荡器忽略
      }
      node.osc.disconnect();
      node.gain.disconnect();
      node.filter.disconnect();
    }
    this.nodes = [];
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
