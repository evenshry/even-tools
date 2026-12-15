// useDraftStorage: debounce 自动存 localStorage + 启动时恢复
import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "etools.abc.draft.v1";
const SAVE_DEBOUNCE_MS = 600;

interface DraftSnapshot {
  abcText: string;
  templateId?: string;
  savedAt: number;
}

export interface DraftRecovery {
  /** 是否有待恢复的草稿 */
  hasDraft: boolean;
  /** 草稿内容（hasDraft=true 时有效） */
  draft: DraftSnapshot | null;
  /** 时间字符串，如 "12 分钟前" */
  timeAgo: string;
  /** 确认恢复 —— 会触发 onRecover(abcText, templateId?) */
  recover: () => void;
  /** 丢弃草稿（清除 localStorage） */
  discard: () => void;
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "刚刚";
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  return `${days} 天前`;
}

function readDraft(): DraftSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftSnapshot;
    if (!parsed || typeof parsed.abcText !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearDraftStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function useDraftStorage(
  abcText: string,
  templateId: string | undefined,
  onRecover: (text: string, templateId?: string) => void,
): DraftRecovery {
  const [hasDraft, setHasDraft] = useState<boolean>(() => readDraft() != null);
  const [draft, setDraft] = useState<DraftSnapshot | null>(() => readDraft());
  const timerRef = useRef<number | null>(null);

  // debounce 存
  useEffect(() => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      try {
        const snap: DraftSnapshot = { abcText, templateId, savedAt: Date.now() };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      } catch {
        /* quota 或隐私模式 */
      }
    }, SAVE_DEBOUNCE_MS);
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [abcText, templateId]);

  const recover = useCallback(() => {
    const snap = readDraft();
    if (!snap) return;
    onRecover(snap.abcText, snap.templateId);
    // 恢复后清掉草稿（避免下次启动又弹）
    clearDraftStorage();
    setHasDraft(false);
    setDraft(null);
  }, [onRecover]);

  const discard = useCallback(() => {
    clearDraftStorage();
    setHasDraft(false);
    setDraft(null);
  }, []);

  return {
    hasDraft,
    draft,
    timeAgo: draft ? timeAgo(draft.savedAt) : "",
    recover,
    discard,
  };
}
