// 和弦字体（itim-music 子集 + Itim 正体）的 base64 内嵌声明。
// 用途：导出的独立 SVG 引用不到应用样式表里的 @font-face，把字体以 data URI
// 直接写进 <svg><style>，保证 ♭ ♯ Δ ° º 与字母在任意环境打开都正确。
// 注意：?inline 由构建器解析为 base64 data URL；探针/vitest 环境走 vite 管线，同样可用。
import itimMusicSrc from "../../assets/fonts/itim-music.ttf?inline";
import itimSrc from "../../assets/fonts/Itim-400.woff2?inline";

export const CHORD_FONT_FACE_CSS =
  `@font-face{font-family:"itim-music";src:url(${itimMusicSrc}) format("truetype");}` +
  `@font-face{font-family:"Itim";src:url(${itimSrc}) format("woff2");}`;
