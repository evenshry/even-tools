// useHotkeys: 轻量键盘快捷键 hook，支持跨浏览器 Cmd/Ctrl 统一
import { useEffect } from "react";

interface KeyDef {
  /** 主按键（小写） */
  key: string;
  /** 是否需要 Shift */
  shift?: boolean;
  /** 是否需要 Meta（macOS Cmd）或 Ctrl（Windows/Linux），默认 true */
  metaOrCtrl?: boolean;
  handler: (e: KeyboardEvent) => void;
}

export function useHotkeys(bindings: KeyDef[]) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // 不拦截 textarea/input/select 中的快捷键（除非显式允许）
      const target = e.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) {
        // 但 Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z 在编辑器里也应该触发 undo/redo
        // 让调用方自行判断——这里对所有绑定放行
      }

      for (const b of bindings) {
        if (b.key.toLowerCase() !== e.key.toLowerCase()) continue;
        if (b.shift && !e.shiftKey) continue;
        const needMod = b.metaOrCtrl !== false;
        if (needMod && !(e.metaKey || e.ctrlKey)) continue;
        e.preventDefault();
        b.handler(e);
        return;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // bindings 变化时重建（新引用也会触发，但这里保持最简）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(bindings.map((b) => ({ key: b.key, shift: b.shift, metaOrCtrl: b.metaOrCtrl })))]);
}
