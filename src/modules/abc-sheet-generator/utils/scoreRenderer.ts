// Canvas 曲谱排版与绘制引擎（barrel re-export）
// 拆分为 renderer/ 子模块：layout / drawPrimitives / drawNotes / drawScore
export { drawScore } from "./renderer/drawScore";
export type { DrawOptions, DrawResult, NoteHit } from "./renderer/layout";
// 下方为子模块内部类型/常量，外部组件无需直接依赖
export type { ScoreTheme, LyricLayout, LayoutNote, LayoutSystem, ScoreLayout } from "./renderer/layout";
export {
  CANVAS_PAD_TOP,
  CANVAS_PAD_BOTTOM,
  CANVAS_PAD_LEFT,
  CANVAS_PAD_RIGHT,
  CHORD_FONT,
  CLEF_BOTTOM_DIATONIC,
  CLEF_GLYPH,
  KEY_SIGNATURE_DIATONIC,
  MUSIC_FONT,
  SERIF_FONT,
  SYMBOL_FONT,
  THEME_LIGHT,
  THEME_DARK,
  layoutSingleVoice,
  layoutScore,
} from "./renderer/layout";
