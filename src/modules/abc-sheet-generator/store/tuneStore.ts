// tuneStore: 曲谱状态管理
// zustand + immer middleware，支持 action log 做 undo/redo

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { Tune } from "../types";
import { parseAbc } from "../utils/abcParser";
import { abcStringify } from "../utils/abcStringify";
import { scoreTemplates } from "../data/templates";

const MAX_HISTORY = 50;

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

interface TuneState {
  abcText: string;
  tune: Tune;
  templateId: string | undefined;
  _history: Tune[];
  _future: Tune[];
}

type Store = TuneState & TuneActions;

export const useTuneStore = create<Store>()(
  immer((set, get) => ({
    abcText: initialAbc,
    tune: initialTune,
    templateId: scoreTemplates[0].id,
    _history: [],
    _future: [],

    UPDATE_ABC: (text) => {
      const prev = get().tune;
      try {
        const newTune = parseAbc(text);
        set((state) => {
          state._history.push(prev);
          if (state._history.length > MAX_HISTORY) state._history.shift();
          state._future = [];
          state.abcText = text;
          state.tune = newTune;
          state.templateId = undefined;
        });
      } catch {
        // parse 失败：只更新文本，保留原 tune
        set((state) => {
          state.abcText = text;
          state.templateId = undefined;
        });
      }
    },

    LOAD_TEMPLATE: (id) => {
      const tpl = scoreTemplates.find((t) => t.id === id);
      if (!tpl) return;
      const prev = get().tune;
      const newTune = parseAbc(tpl.abc);
      set((state) => {
        state._history.push(prev);
        if (state._history.length > MAX_HISTORY) state._history.shift();
        state._future = [];
        state.abcText = tpl.abc;
        state.tune = newTune;
        state.templateId = id;
      });
    },

    LOAD_TUNE: (tune) => {
      const prev = get().tune;
      const newAbc = abcStringify(tune);
      set((state) => {
        state._history.push(prev);
        if (state._history.length > MAX_HISTORY) state._history.shift();
        state._future = [];
        state.tune = tune;
        state.abcText = newAbc;
      });
    },

    UPDATE_TUNE: (mutator) => {
      const prev = get().tune;
      // 用 immer middleware 的 set mutate 来更新 tune，再 stringify 同步 abcText
      set((state) => {
        mutator(state.tune); // 直接 draft mutate
      });
      const newAbc = abcStringify(get().tune);
      set((state) => {
        state._history.push(prev);
        if (state._history.length > MAX_HISTORY) state._history.shift();
        state._future = [];
        state.abcText = newAbc;
      });
    },

    UNDO: () => {
      const state = get();
      if (state._history.length === 0) return;
      const prev = state._history[state._history.length - 1];
      const current = state.tune;
      const newAbc = abcStringify(prev);
      set((s) => {
        s._history.pop();
        s._future.push(current);
        s.tune = prev;
        s.abcText = newAbc;
      });
    },

    REDO: () => {
      const state = get();
      if (state._future.length === 0) return;
      const next = state._future[state._future.length - 1];
      const current = state.tune;
      const newAbc = abcStringify(next);
      set((s) => {
        s._future.pop();
        s._history.push(current);
        s.tune = next;
        s.abcText = newAbc;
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
