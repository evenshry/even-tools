// 打印元素渲染器 - 单个元素的预览渲染
// 用于编辑画布和打印预览

import React, { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import type {
  PrintElement, TextElement, BarcodeElement, QrCodeElement,
  DividerElement, TableElement, ImageElement, Alignment,
} from '../../data/interface';
import { generateQrMatrix } from '../../utils/escPos/qrEncoder';
import bwipjs from 'bwip-js/browser';
import { BARCODE_BCID, validateBarcodeContent } from '../../utils/barcodeValidate';
import { dividerRepeat, clampQrSize } from '../../utils/textWidth';
import { useThemeStore } from "@/store/useThemeStore";
import { semanticColors } from "@/styles/themeColors";

interface RendererProps {
  element: PrintElement;
  paperWidth?: number; // 纸张字符宽度 (用于分割线)
}

const ALIGN_STYLE: Record<Alignment, React.CSSProperties> = {
  left: { textAlign: 'left' },
  center: { textAlign: 'center' },
  right: { textAlign: 'right' },
};

// ===== 文本元素 =====
const TextRenderer: React.FC<{ el: TextElement }> = ({ el }) => {
  const fontSizePx = 14 + (el.fontSize - 1) * 6;
  return (
    <div
      style={{
        ...ALIGN_STYLE[el.alignment],
        fontSize: fontSizePx,
        fontWeight: el.bold ? 700 : 400,
        textDecoration: el.underline === 2 ? 'underline double' : el.underline === 1 ? 'underline' : 'none',
        lineHeight: 1.4,
        whiteSpace: el.wrap ? 'pre-wrap' : 'pre',
        wordBreak: el.wrap ? 'break-all' : 'normal',
        overflow: el.wrap ? 'hidden' : 'visible',
      }}
    >
      {el.content || '(空文本)'}
    </div>
  );
};

// ===== 分割线元素 =====
const DividerRenderer: React.FC<{ el: DividerElement; paperWidth: number }> = ({ el, paperWidth }) => {
  const ch = el.char && el.char.length > 0 ? el.char[0] : '-';
  return (
    <div style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 1, overflow: 'hidden' }}>
      {ch.repeat(dividerRepeat(ch, paperWidth))}
    </div>
  );
};

// ===== 二维码元素 =====
const QrCodeRenderer: React.FC<{ el: QrCodeElement }> = ({ el }) => {
  const mode = useThemeStore((s) => s.mode);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // 输入时延后计算，避免每次按键阻塞编辑
  const deferredContent = useDeferredValue(el.content);
  const deferredLevel = useDeferredValue(el.errorLevel);

  const matrix = useMemo(() => {
    try {
      return generateQrMatrix(deferredContent || ' ', deferredLevel);
    } catch {
      return null;
    }
  }, [deferredContent, deferredLevel]);

  const size = matrix?.length ?? 0;
  const cellSize = clampQrSize(el.size);
  const px = size * cellSize;

  // 用 canvas 一次性绘制，避免大版本号生成上万个 SVG 节点
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !matrix || size === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = px * dpr;
    canvas.height = px * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#000';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (matrix[y][x]) ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }
  }, [matrix, size, cellSize, px]);

  if (!matrix || size === 0) {
    return <div style={{ ...ALIGN_STYLE[el.alignment], color: semanticColors.gray999[mode], fontSize: 12 }}>(二维码生成失败)</div>;
  }

  return (
    <div style={{ ...ALIGN_STYLE[el.alignment] }}>
      <canvas
        ref={canvasRef}
        style={{ width: px, height: px, imageRendering: 'pixelated' }}
        aria-label="二维码预览"
      />
    </div>
  );
};

// ===== 条码元素（bwip-js 真编码渲染，与打印机固件同一编码规范）=====
const BarcodeRenderer: React.FC<{ el: BarcodeElement }> = ({ el }) => {
  const mode = useThemeStore((s) => s.mode);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // 输入延后计算，避免每次按键阻塞编辑
  const deferredContent = useDeferredValue(el.content);
  const deferredType = useDeferredValue(el.barcodeType);
  const validation = useMemo(
    () => validateBarcodeContent(deferredType, deferredContent),
    [deferredType, deferredContent],
  );

  // el.height / el.width 单位为 dots；203dpi 下 1mm≈8dots。
  // bwip 的 height 单位是 mm、scale 单位是 px/模块 —— 1 dot ≈ 1px，scale 直接取宽度系数。
  const heightMm = Math.max(2, el.height / 8);
  const scale = Math.max(1, el.width);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !validation.ok) return;
    try {
      bwipjs.toCanvas(canvas, {
        bcid: BARCODE_BCID[deferredType],
        text: deferredContent.trim(),
        scale,
        height: heightMm,
        padding: 2, // 预览补 2 模块静区（打印机固件出码自带静区）
        includetext: el.showText,
        barcolor: '#000000',
        backgroundcolor: '#ffffff',
      });
    } catch {
      // 校验已拦掉绝大多数非法输入，这里兜底渲染异常（如校验位错误等边缘情况）
    }
  }, [deferredContent, deferredType, scale, heightMm, el.showText, validation.ok]);

  if (!validation.ok) {
    return (
      <div style={{ ...ALIGN_STYLE[el.alignment], color: semanticColors.error?.[mode] ?? '#ff4d4f', fontSize: 12 }}>
        (条码无法生成：{validation.message})
      </div>
    );
  }

  return (
    <div style={{ ...ALIGN_STYLE[el.alignment] }}>
      <canvas
        ref={canvasRef}
        style={{ imageRendering: 'auto' }}
        aria-label="条码预览"
      />
    </div>
  );
};

// ===== 表格元素 =====
const TableRenderer: React.FC<{ el: TableElement; paperWidth: number }> = ({ el, paperWidth }) => {
  const mode = useThemeStore((s) => s.mode);
  return (
    <div style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 1.4 }}>
      <div style={{ display: 'flex', borderBottom: '1px solid #000' }}>
        {el.columns.map((col, i) => (
          <div
            key={i}
            style={{
              flex: col.width,
              padding: '2px 4px',
              fontWeight: 700,
              ...ALIGN_STYLE[el.alignment],
            }}
          >
            {col.header}
          </div>
        ))}
      </div>
      {el.rows.map((row, ri) => (
        <div key={ri} style={{ display: 'flex', borderTop: '1px dashed #ccc' }}>
          {el.columns.map((_, ci) => (
            <div
              key={ci}
              style={{
                flex: el.columns[ci].width,
                padding: '2px 4px',
                ...ALIGN_STYLE[el.alignment],
              }}
            >
              {row[ci] || ''}
            </div>
          ))}
        </div>
      ))}
      <div style={{ fontSize: 10, color: semanticColors.gray999[mode], marginTop: 2 }}>
        (表格 {el.columns.length} 列 × {el.rows.length} 行，纸宽 {paperWidth} 字符)
      </div>
    </div>
  );
};

// ===== 图片元素 =====
const ImageRenderer: React.FC<{ el: ImageElement }> = ({ el }) => {
  const mode = useThemeStore((s) => s.mode);
  if (!el.src) {
    return <div style={{ ...ALIGN_STYLE[el.alignment], color: semanticColors.gray999[mode], fontSize: 12 }}>(无图片)</div>;
  }
  return (
    <div style={{ ...ALIGN_STYLE[el.alignment] }}>
      <img
        src={el.src}
        alt="print"
        style={{ maxWidth: '100%', filter: 'grayscale(100%) contrast(1.2)' }}
      />
    </div>
  );
};

// ===== 主渲染器 =====
const PrintElementRenderer: React.FC<RendererProps> = ({ element, paperWidth = 32 }) => {
  const mode = useThemeStore((s) => s.mode);
  switch (element.type) {
    case 'text': return <TextRenderer el={element} />;
    case 'divider': return <DividerRenderer el={element} paperWidth={paperWidth} />;
    case 'qrcode': return <QrCodeRenderer el={element} />;
    case 'barcode': return <BarcodeRenderer el={element} />;
    case 'table': return <TableRenderer el={element} paperWidth={paperWidth} />;
    case 'image': return <ImageRenderer el={element} />;
    default: return <div style={{ color: semanticColors.gray999[mode] }}>(未知元素)</div>;
  }
};

export default PrintElementRenderer;
