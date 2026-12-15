// tuneStore: 曲谱状态管理
// zustand + immer middleware，支持历史快照做 undo/redo
// 核心不变式：任何 mutate 类更新（UPDATE_TUNE）后都会走 abcStringify → parseAbc 的 roundtrip，
// 把 tune.notes / voice.notes / voice.measures[].notes 三份数据源重新同步为 parser 权威输出。

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { Tune } from "../types";
import { parseAbc } from "../utils/abcParser";
import { abcStringify } from "../utils/abcStringify";
import { scoreTemplates } from "../data/templates";

const MAX_HISTORY = 50;
/** 代码框连续输入时合并撤销快照的窗口（ms） */
const ABC_MERGE_WINDOW_MS = 800;

const initialAbc = scoreTemplates[0].abc;
const initialTune = parseAbc(initialAbc);

interface TuneActions {
  UPDATE_ABC: (text: string) => void;
  LOAD_TEMPLATE: (id: string) => void;
  LOAD_TUNE: (tune: Tune) => void;
  UPDATE_TUNE: (mutator: (draft: Tune) => void) => void;
  UNDO: () => void;
  REDO: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

/** 历史快照：undo/redo 时连同 templateId 一起恢复（模板高亮不会错位） */
interface HistorySnapshot {
  tune: Tune;
  templateId: string | undefined;
}

interface TuneState {
  abcText: string;
  tune: Tune;
  templateId: string | undefined;
  _history: HistorySnapshot[];
  _future: HistorySnapshot[];
  /** 上一次 UPDATE_ABC 成功编辑的时间戳，用于合并连续击键的历史 */
  _lastAbcEditAt: number;
}

type Store = TuneState & TuneActions;

/** push 一条历史快照并裁剪上限（在 immer draft 内调用） */
function pushHistory(state: TuneState, snapshot: HistorySnapshot) {
  state._history.push(snapshot);
  if (state._history.length > MAX_HISTORY) state._history.shift();
  state._future = [];
}

export const useTuneStore = create<Store>()(
  immer((set, get) => ({
    abcText: initialAbc,
    tune: initialTune,
    templateId: scoreTemplates[0].id,
    _history: [],
    _future: [],
    _lastAbcEditAt: 0,

    UPDATE_ABC: (text) => {
      const prev = get().tune;
      const prevTemplateId = get().templateId;
      const now = Date.now();
      // 800ms 内的连续编辑（连续击键）合并为一条历史，避免 Cmd+Z 逐字符回退
      const merged = now - get()._lastAbcEditAt < ABC_MERGE_WINDOW_MS;
      try {
        const newTune = parseAbc(text);
        set((state) => {
          if (!merged) pushHistory(state, { tune: prev, templateId: prevTemplateId });
          state.abcText = text;
          state.tune = newTune;
          state.templateId = undefined;
          state._lastAbcEditAt = now;
        });
      } catch {
        // parse 失败：只更新文本，保留原 tune，也不产生历史快照
        set((state) => {
          state.abcText = text;
          state.templateId = undefined;
          state._lastAbcEditAt = now;
        });
      }
    },

    LOAD_TEMPLATE: (id) => {
      const tpl = scoreTemplates.find((t) => t.id === id);
      if (!tpl) return;
      const prev = get().tune;
      const prevTemplateId = get().templateId;
      const newTune = parseAbc(tpl.abc);
      set((state) => {
        pushHistory(state, { tune: prev, templateId: prevTemplateId });
        state.abcText = tpl.abc;
        state.tune = newTune;
        state.templateId = id;
        state._lastAbcEditAt = 0;
      });
    },

    LOAD_TUNE: (tune) => {
      const prev = get().tune;
      const prevTemplateId = get().templateId;
      const newAbc = abcStringify(tune);
      set((state) => {
        pushHistory(state, { tune: prev, templateId: prevTemplateId });
        state.tune = tune;
        state.abcText = newAbc;
        state.templateId = undefined;
        state._lastAbcEditAt = 0;
      });
    },

    UPDATE_TUNE: (mutator) => {
      const prev = get().tune;
      const prevTemplateId = get().templateId;
      // 1) 先在 draft 上执行 mutator
      set((state) => {
        mutator(state.tune);
      });
      // 2) roundtrip：stringify → parse，让三份数据源（tune.notes / voice.notes / measures[].notes）
      //    全部回到 parser 权威输出，杜绝数组级不同步
      const mutated = get().tune;
      let newAbc: string;
      let newTune: Tune;
      try {
        newAbc = abcStringify(mutated);
        newTune = parseAbc(newAbc);
      } catch {
        // 兜底：stringify/parse 失败时保留 mutator 后的 tune（对象级修改天然同步）
        newTune = mutated;
        try {
          newAbc = abcStringify(mutated);
        } catch {
          newAbc = get().abcText;
        }
      }
      set((state) => {
        pushHistory(state, { tune: prev, templateId: prevTemplateId });
        state.tune = newTune;
        state.abcText = newAbc;
        state._lastAbcEditAt = 0;
      });
    },

    UNDO: () => {
      const state = get();
      if (state._history.length === 0) return;
      const snap = state._history[state._history.length - 1];
      const current = state.tune;
      const currentTemplateId = state.templateId;
      let newAbc: string;
      try {
        newAbc = abcStringify(snap.tune);
      } catch {
        newAbc = state.abcText;
      }
      set((s) => {
        s._history.pop();
        s._future.push({ tune: current, templateId: currentTemplateId });
        if (s._future.length > MAX_HISTORY) s._future.shift();
        s.tune = snap.tune;
        s.templateId = snap.templateId;
        s.abcText = newAbc;
        s._lastAbcEditAt = 0;
      });
    },

    REDO: () => {
      const state = get();
      if (state._future.length === 0) return;
      const snap = state._future[state._future.length - 1];
      const current = state.tune;
      const currentTemplateId = state.templateId;
      let newAbc: string;
      try {
        newAbc = abcStringify(snap.tune);
      } catch {
        newAbc = state.abcText;
      }
      set((s) => {
        s._future.pop();
        s._history.push({ tune: current, templateId: currentTemplateId });
        if (s._history.length > MAX_HISTORY) s._history.shift();
        s.tune = snap.tune;
        s.templateId = snap.templateId;
        s.abcText = newAbc;
        s._lastAbcEditAt = 0;
      });
    },

    canUndo: () => get()._history.length > 0,
    canRedo: () => get()._future.length > 0,
  })),
);

// 不创建循环依赖：re-export 便捷函数
export const dispatchUndo = () => useTuneStore.getState().UNDO();
export const dispatchRedo = () => useTuneStore.getState().REDO();
export const dispatchLoadTemplate = (id: string) => useTuneStore.getState().LOAD_TEMPLATE(id);
export const dispatchUpdateAbc = (text: string) => useTuneStore.getState().UPDATE_ABC(text);
export const dispatchLoadTune = (t: Tune) => useTuneStore.getState().LOAD_TUNE(t);
export const dispatchUpdateTune = (fn: (draft: Tune) => void) => useTuneStore.getState().UPDATE_TUNE(fn);
