// 标签导出工具 - PNG 图片 / TSPL、ESC-POS 命令文件 / 模板 JSON
// PNG 绘制公式与画布预览(PrintElementRenderer + bp-canvas SCSS)同源：
//   纸面 padding 12/8、元素 padding 6/4 + 间距 4、文本 monospace、
//   条码 bwip-js(padding 2 模块静区)、二维码 generateQrMatrix、图片灰度。
// 画布是所见即所得的基准，本文件所有尺寸换算都必须与它一致，改一处必查另一处。

import bwipjs from 'bwip-js/browser';
import { generateQrMatrix } from './escPos/qrEncoder';
import { BARCODE_BCID, validateBarcodeContent } from './barcodeValidate';
import { dividerRepeat, clampQrSize } from './textWidth';
import {
  encodePrintElements, encodePrintElementsAsync, type EscPosCompileResult,
} from './escPos/escPosEncoder';
import {
  encodePrintElementsTspl, encodePrintElementsTsplAsync,
  DEFAULT_LABEL_CONFIG, type TsplLabelConfig, type TsplCompileResult,
} from './tspl/tsplEncoder';
import type {
  PrintElement, TextElement, BarcodeElement, QrCodeElement,
  ImageElement, TableElement, DividerElement,
} from '../data/interface';

// ===== 与预览同源的布局常量（单位：预览 px）=====
const PAPER_PAD_X = 8;    // bp-canvas__paper padding 12px 8px
const PAPER_PAD_Y = 12;
const ITEM_PAD_X = 4;     // bp-canvas__item padding 6px 4px
const ITEM_PAD_Y = 6;
const ITEM_GAP = 4;       // bp-canvas__item margin-bottom 4px

// PNG 导出放大倍数（预览是 96dpi 近似，3x 输出足够高清打印）
export const PNG_SCALE = 3;

export interface LabelProfileLite {
  protocol: 'tspl' | 'escpos';
  widthMm: number;
  dpi: 203 | 300;
  paperWidth: number;
}

// 画布纸宽（与 CanvasEditor 同源口径）
export function labelWidthPx(profile: LabelProfileLite): number {
  return profile.protocol === 'tspl'
    ? Math.max(240, Math.round(profile.widthMm * 3.78))
    : Math.max(240, profile.paperWidth * 12);
}

type Ctx = CanvasRenderingContext2D;

const MONO_FONT = 'Menlo, Consolas, "Courier New", monospace';

function textAlignX(alignment: string, x: number, w: number, contentW: number): number {
  if (alignment === 'center') return x + (w - contentW) / 2;
  if (alignment === 'right') return x + w - contentW;
  return x;
}

// ===== 文本元素（对应 TextRenderer：monospace、行高 1.4、pre/pre-wrap）=====
function drawText(ctx: Ctx, el: TextElement, x: number, y: number, w: number): number {
  const fontSizePx = 14 + (el.fontSize - 1) * 6;
  const lineH = fontSizePx * 1.4;
  const weight = el.bold ? 700 : 400;
  ctx.font = `${weight} ${fontSizePx}px ${MONO_FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#000';

  // 非换行模式：pre（保留 \n，不自动折行）；换行模式：pre-wrap + break-all
  const hardLines = el.content.split('\n');
  const lines: string[] = [];
  for (const hard of hardLines) {
    if (!el.wrap) {
      lines.push(hard);
      continue;
    }
    let cur = '';
    for (const ch of hard) {
      if (ctx.measureText(cur + ch).width > w && cur.length > 0) {
        lines.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    }
    lines.push(cur);
  }

  let cursorY = y;
  for (const line of lines) {
    const textW = ctx.measureText(line).width;
    const drawX = textAlignX(el.alignment, x, w, Math.min(textW, w));
    ctx.fillText(line, drawX, cursorY, w);
    if (el.underline === 1 || el.underline === 2) {
      const uy = cursorY + fontSizePx * 1.2;
      const uw = Math.min(textW, w);
      const ux = textAlignX(el.alignment, x, w, uw);
      ctx.fillRect(ux, uy, uw, Math.max(1, fontSizePx / 14));
      if (el.underline === 2) ctx.fillRect(ux, uy + 3, uw, Math.max(1, fontSizePx / 14));
    }
    cursorY += lineH;
  }
  return cursorY - y;
}

// ===== 分割线元素（对应 DividerRenderer：monospace 12px、超出裁剪）=====
function drawDivider(ctx: Ctx, el: DividerElement, x: number, y: number, w: number, paperWidth: number): number {
  const ch = el.char && el.char.length > 0 ? Array.from(el.char)[0] : '-';
  ctx.font = `12px ${MONO_FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#000';
  const full = ch.repeat(dividerRepeat(ch, paperWidth));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, 12);
  ctx.clip();
  ctx.fillText(full, x, y);
  ctx.restore();
  return 12;
}

// ===== 二维码元素（对应 QrCodeRenderer：cellSize 2..8）=====
function drawQrCode(ctx: Ctx, el: QrCodeElement, x: number, y: number, w: number): number {
  let matrix: boolean[][] | null = null;
  try {
    matrix = generateQrMatrix(el.content || ' ', el.errorLevel);
  } catch {
    matrix = null;
  }
  if (!matrix || matrix.length === 0) {
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#ff4d4f';
    ctx.textBaseline = 'top';
    ctx.fillText('(二维码生成失败)', x, y);
    return 14;
  }
  const size = matrix.length;
  const cellSize = clampQrSize(el.size);
  const px = size * cellSize;
  const drawX = textAlignX(el.alignment, x, w, px);
  ctx.fillStyle = '#fff';
  ctx.fillRect(drawX, y, px, px);
  ctx.fillStyle = '#000';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (matrix[row][col]) ctx.fillRect(drawX + col * cellSize, y + row * cellSize, cellSize, cellSize);
    }
  }
  return px;
}

// ===== 条码元素（对应 BarcodeRenderer：bwip-js 真编码，校验失败画红字提示）=====
function drawBarcode(ctx: Ctx, el: BarcodeElement, x: number, y: number, w: number): number {
  const validation = validateBarcodeContent(el.barcodeType, el.content);
  if (!validation.ok) {
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#ff4d4f';
    ctx.textBaseline = 'top';
    const msg = `(条码无法生成：${validation.message})`;
    ctx.fillText(msg, x, y, w);
    return 14;
  }
  const heightMm = Math.max(2, el.height / 8);
  const scale = Math.max(1, el.width);
  try {
    const off = document.createElement('canvas');
    bwipjs.toCanvas(off, {
      bcid: BARCODE_BCID[el.barcodeType],
      text: el.content.trim(),
      scale,
      height: heightMm,
      padding: 2,
      includetext: el.showText,
      barcolor: '#000000',
      backgroundcolor: '#ffffff',
    });
    const drawX = textAlignX(el.alignment, x, w, off.width);
    ctx.drawImage(off, drawX, y);
    return off.height;
  } catch {
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#ff4d4f';
    ctx.textBaseline = 'top';
    ctx.fillText('(条码渲染异常)', x, y);
    return 14;
  }
}

// ===== 表格元素（对应 TableRenderer；预览末尾的灰色说明行不属于标签内容，不导出）=====
function drawTable(ctx: Ctx, el: TableElement, x: number, y: number, w: number): number {
  const fontSize = 12;
  const lineH = fontSize * 1.4;
  const padY = 2;
  const padX = 4;
  const sum = el.columns.reduce((acc, c) => acc + c.width, 0) || 1;
  const colWs = el.columns.map(c => (c.width / sum) * w);

  ctx.font = `400 ${fontSize}px ${MONO_FONT}`;
  ctx.textBaseline = 'top';
  let cursorY = y;

  const drawRow = (cells: string[], bold: boolean) => {
    ctx.font = `${bold ? 700 : 400} ${fontSize}px ${MONO_FONT}`;
    let cx = x;
    for (let ci = 0; ci < cells.length; ci++) {
      ctx.fillStyle = '#000';
      ctx.fillText(cells[ci] || '', cx + padX, cursorY + padY, colWs[ci] - padX * 2);
      cx += colWs[ci];
    }
    cursorY += padY * 2 + lineH;
  };

  // 表头 + 实线
  drawRow(el.columns.map(c => c.header), true);
  ctx.fillStyle = '#000';
  ctx.fillRect(x, cursorY, w, 1);
  cursorY += 1;

  // 数据行 + 虚线（用短划模拟 1px dashed #ccc）
  ctx.strokeStyle = '#ccc';
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1;
  for (const row of el.rows) {
    ctx.beginPath();
    ctx.moveTo(x, cursorY + 0.5);
    ctx.lineTo(x + w, cursorY + 0.5);
    ctx.stroke();
    cursorY += 1;
    drawRow(row, false);
  }
  ctx.setLineDash([]);
  return cursorY - y;
}

// ===== 图片元素（对应 ImageRenderer：maxWidth 100%、灰度增强）=====
function drawImageEl(ctx: Ctx, el: ImageElement, x: number, y: number, w: number): Promise<number> {
  if (!el.src) {
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#999';
    ctx.textBaseline = 'top';
    ctx.fillText('(无图片)', x, y);
    return Promise.resolve(14);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, w / img.naturalWidth);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const drawX = textAlignX(el.alignment, x, w, dw);
      ctx.save();
      ctx.filter = 'grayscale(100%) contrast(1.2)';
      ctx.drawImage(img, drawX, y, dw, dh);
      ctx.restore();
      resolve(dh);
    };
    img.onerror = () => {
      ctx.font = '12px sans-serif';
      ctx.fillStyle = '#ff4d4f';
      ctx.textBaseline = 'top';
      ctx.fillText('(图片加载失败)', x, y);
      resolve(14);
    };
    img.src = el.src;
  });
}

// ===== 主渲染：把元素序列画到一张白底 canvas =====
export async function renderLabelToCanvas(
  elements: PrintElement[],
  profile: LabelProfileLite,
): Promise<HTMLCanvasElement> {
  if (elements.length === 0) throw new Error('没有可导出的元素');

  // 第一遍：测量各元素高度（文本换行依赖 ctx 量宽，先建一个量尺）
  const width = labelWidthPx(profile);
  const contentX = PAPER_PAD_X + ITEM_PAD_X;
  const contentW = width - PAPER_PAD_X * 2 - ITEM_PAD_X * 2;
  const ruler = document.createElement('canvas').getContext('2d');
  if (!ruler) throw new Error('Canvas 2D 不可用');

  // 逐元素绘制并累计高度（图片为异步，统一 await）
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 不可用');

  // 先测总高（两遍绘制：测高 → 定 canvas 尺寸 → 正式绘制）
  const measureCtx = ruler;
  const heights: number[] = [];
  let totalH = PAPER_PAD_Y * 2;
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const isLast = i === elements.length - 1;
    let h: number;
    if (el.type === 'text') h = drawText(measureCtx, el, contentX, 0, contentW);
    else if (el.type === 'divider') h = drawDivider(measureCtx, el, contentX, 0, contentW, profile.paperWidth);
    else if (el.type === 'qrcode') h = drawQrCode(measureCtx, el, contentX, 0, contentW);
    else if (el.type === 'barcode') h = drawBarcode(measureCtx, el, contentX, 0, contentW);
    else if (el.type === 'table') h = drawTable(measureCtx, el, contentX, 0, contentW);
    else h = await drawImageEl(measureCtx, el as ImageElement, contentX, 0, contentW);
    heights.push(h);
    totalH += h + ITEM_PAD_Y * 2 + (isLast ? 0 : ITEM_GAP);
  }

  canvas.width = width * PNG_SCALE;
  canvas.height = Math.max(1, Math.round(totalH * PNG_SCALE));
  ctx.setTransform(PNG_SCALE, 0, 0, PNG_SCALE, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, totalH);

  let cursorY = PAPER_PAD_Y;
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const isLast = i === elements.length - 1;
    if (el.type === 'text') drawText(ctx, el, contentX, cursorY, contentW);
    else if (el.type === 'divider') drawDivider(ctx, el, contentX, cursorY, contentW, profile.paperWidth);
    else if (el.type === 'qrcode') drawQrCode(ctx, el, contentX, cursorY, contentW);
    else if (el.type === 'barcode') drawBarcode(ctx, el, contentX, cursorY, contentW);
    else if (el.type === 'table') drawTable(ctx, el, contentX, cursorY, contentW);
    else await drawImageEl(ctx, el as ImageElement, contentX, cursorY, contentW);
    cursorY += heights[i] + ITEM_PAD_Y * 2 + (isLast ? 0 : ITEM_GAP);
  }
  return canvas;
}

// ===== 下载辅助 =====
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// ===== 导出 PNG =====
export async function exportLabelPng(elements: PrintElement[], profile: LabelProfileLite): Promise<string> {
  const canvas = await renderLabelToCanvas(elements, profile);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG 编码失败');
  const filename = `label-${stamp()}.png`;
  downloadBlob(blob, filename);
  return filename;
}

// ===== 导出打印机命令（.prn 原始字节，可由打印驱动工具直接发送）=====
export type CommandProtocol = 'tspl' | 'escpos';

type CompileResult = EscPosCompileResult | TsplCompileResult;

export async function compileLabelCommands(
  elements: PrintElement[],
  profile: LabelProfileLite,
  protocol: CommandProtocol,
  encoding: 'utf8' | 'gbk',
): Promise<CompileResult> {
  const hasImage = elements.some(el => el.type === 'image' && el.src);
  if (protocol === 'tspl') {
    const labelConfig: TsplLabelConfig = {
      ...DEFAULT_LABEL_CONFIG,
      widthMm: profile.widthMm,
      dpi: profile.dpi,
    };
    return hasImage
      ? encodePrintElementsTsplAsync(elements, labelConfig, encoding)
      : encodePrintElementsTspl(elements, labelConfig, encoding);
  }
  return hasImage
    ? encodePrintElementsAsync(elements, profile.paperWidth, encoding)
    : encodePrintElements(elements, profile.paperWidth, encoding);
}

export async function exportCommandFile(
  elements: PrintElement[],
  profile: LabelProfileLite,
  protocol: CommandProtocol,
  encoding: 'utf8' | 'gbk',
): Promise<string> {
  if (elements.length === 0) throw new Error('没有可导出的元素');
  const result = await compileLabelCommands(elements, profile, protocol, encoding);
  const blob = new Blob([result.bytes as BlobPart], { type: 'application/octet-stream' });
  const filename = `label-${protocol}-${stamp()}.prn`;
  downloadBlob(blob, filename);
  return filename;
}

// ===== 模板 JSON 导出 / 导入 =====
const TEMPLATE_KIND = 'even-tools.label-template';

export function exportTemplateJson(elements: PrintElement[], name = '未命名标签'): string {
  const payload = {
    kind: TEMPLATE_KIND,
    version: 1,
    name,
    exportedAt: new Date().toISOString(),
    elements,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const filename = `${name || 'label'}-template-${stamp()}.json`;
  downloadBlob(blob, filename);
  return filename;
}

// 校验并提取元素；非法文件抛错（错误信息直接可展示）
export function parseTemplateJson(text: string): { name: string; elements: PrintElement[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('不是有效的 JSON 文件');
  }
  const obj = data as { kind?: string; version?: number; name?: string; elements?: unknown };
  if (obj?.kind !== TEMPLATE_KIND) throw new Error('不是本工具导出的标签模板');
  if (!Array.isArray(obj.elements)) throw new Error('模板缺少 elements 字段');
  const elements = obj.elements as PrintElement[];
  if (elements.some(el => !el || typeof el !== 'object' || !el.type || !el.id)) {
    throw new Error('模板元素数据不完整');
  }
  return { name: typeof obj.name === 'string' ? obj.name : '导入模板', elements };
}
