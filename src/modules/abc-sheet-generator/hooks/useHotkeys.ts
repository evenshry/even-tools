// useHotkeys: 轻量键盘快捷键 hook，支持跨浏览器 Cmd/Ctrl 统一
import { useEffect } from "react";

interface KeyDef {
  /** 主按键（小写） */
  key: string;
  /** 是否需要 Shift（默认 false；精确匹配，多按/少按都不命中） */
  shift?: boolean;
  /** 是否需要 Meta（macOS Cmd）或 Ctrl（Windows/Linux），默认 true */
  metaOrCtrl?: boolean;
  handler: (e: KeyboardEvent) => void;
}

export function useHotkeys(bindings: KeyDef[]) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isFormField =
        !!target &&
        (/INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable);
      // ABC 代码 textarea：Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z / Cmd+Y 走本模块的 undo/redo，
      // 其余按键（输入、移动光标）放行给浏览器原生行为
      const isAbcTextarea = !!target?.classList?.contains("abc-code-mode__textarea");
      if (isFormField) {
        if (!isAbcTextarea) return; // 普通输入框/下拉内不拦截任何快捷键
        if (!(e.metaKey || e.ctrlKey)) return; // textarea 内无修饰键的按键放行
      }

      for (const b of bindings) {
        if (b.key.toLowerCase() !== e.key.toLowerCase()) continue;
        // 修饰键一律「精确匹配」：绑定的修饰键集合必须与实际按下的完全一致。
        // 旧写法 `if (b.shift && !e.shiftKey)` 只挡「要求 Shift 却没按」，
        // 不挡「没要求 Shift 却按了」，导致 Cmd/Ctrl+Shift+Z 命中前面的 undo 而非 redo。
        if (!!b.shift !== e.shiftKey) continue;
        // Alt/Option 不参与任何绑定：多按 Option 不应误触发 undo/redo
        if (e.altKey) continue;
        const needMod = b.metaOrCtrl !== false;
        if (needMod !== (e.metaKey || e.ctrlKey)) continue;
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
