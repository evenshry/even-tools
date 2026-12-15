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
  // 只读一次 localStorage：草稿快照同时决定 hasDraft / draft / timeAgo，避免两次读取拿到不同值
  const [snapshot, setSnapshot] = useState<DraftSnapshot | null>(() => readDraft());
  const timerRef = useRef<number | null>(null);
  /** 挂载时的 abcText：与之相同说明用户尚未编辑，绝不写草稿 */
  const initialAbcRef = useRef(abcText);
  /** 一旦用户真正编辑过就置位；之后即使撤销回初始内容也继续保存 */
  const dirtyRef = useRef(false);

  // debounce 存：挂载时不跑，等用户真的改过内容才启动。
  // 旧实现挂载即把「初始模板」写进草稿 key，600ms 后覆盖真草稿 ——
  // 用户在恢复弹窗上犹豫超过 600ms，点「恢复草稿」拿到的就是模板。
  useEffect(() => {
    if (!dirtyRef.current && abcText === initialAbcRef.current) return;
    dirtyRef.current = true;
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
    const snap = snapshot ?? readDraft();
    if (!snap) return;
    onRecover(snap.abcText, snap.templateId);
    // 把基准移到恢复后的内容：onRecover 引起的 abcText 变化不会再触发自动保存，
    // 否则刚清掉的草稿 key 立刻被写回，下次启动又弹一次。
    initialAbcRef.current = snap.abcText;
    dirtyRef.current = false;
    clearDraftStorage();
    setSnapshot(null);
  }, [onRecover, snapshot]);

  const discard = useCallback(() => {
    clearDraftStorage();
    setSnapshot(null);
  }, []);

  return {
    hasDraft: snapshot != null,
    draft: snapshot,
    timeAgo: snapshot ? timeAgo(snapshot.savedAt) : "",
    recover,
    discard,
  };
}
