import { useState, useEffect, useCallback } from "react";
import { Card, Input, Select, Slider, Button, Space, message, Empty, Alert } from "antd";
import bwipjs from "bwip-js/browser";
import { useThemeStore } from "@/store/useThemeStore";
import { semanticColors } from "@/styles/themeColors";

const BARCODE_TYPES = [
  { value: "CODE128", label: "CODE 128 (通用)" },
  { value: "CODE128A", label: "CODE 128A (自动子集)" },
  { value: "CODE128B", label: "CODE 128B (自动子集)" },
  { value: "CODE128C", label: "CODE 128C (自动子集)" },
  { value: "EAN13", label: "EAN-13 (商品条码)" },
  { value: "EAN8", label: "EAN-8" },
  { value: "UPC-A", label: "UPC-A" },
  { value: "UPC-E", label: "UPC-E" },
  { value: "CODE39", label: "CODE 39" },
  { value: "CODE39EXTENDED", label: "CODE 39 Extended" },
  { value: "ITF", label: "ITF (交叉25码)" },
  { value: "ITF14", label: "ITF-14" },
  { value: "MSI", label: "MSI" },
  { value: "Pharmacode", label: "Pharmacode (药品码)" },
  { value: "Codabar", label: "Codabar" },
];

// UI 的类型值 -> bwip-js 的 bcid。
// CODE128A/B/C 在 BWIPP 里没有独立符号，由 code128 自动选子集（实测 mode 参数被忽略）。
const TYPE_TO_BCID: Record<string, string> = {
  CODE128: "code128",
  CODE128A: "code128",
  CODE128B: "code128",
  CODE128C: "code128",
  EAN13: "ean13",
  EAN8: "ean8",
  "UPC-A": "upca",
  "UPC-E": "upce",
  CODE39: "code39",
  CODE39EXTENDED: "code39ext",
  ITF: "interleaved2of5",
  ITF14: "itf14",
  MSI: "msi",
  Pharmacode: "pharmacode",
  Codabar: "rationalizedCodabar",
};

// bwip-js 的 height 单位是 mm，内部按 72dpi 换算成 point 后再乘 scale。
// 72 / 25.4 ≈ 2.8346，即 scale=1 时 1mm ≈ 2.83px。
const PX_PER_MM = 72 / 25.4;

// 尺寸预设：一维码宽度由「模块数 × scale」决定，没有独立的 width 参数，
// 因此预设只调真正影响条码的两个量：条宽(scale)与条高(px)。
const SIZE_PRESETS = [
  { name: "小", height: 100, lineWidth: 3 },
  { name: "中", height: 130, lineWidth: 4 },
  { name: "大", height: 160, lineWidth: 5 },
  { name: "特大", height: 220, lineWidth: 6 },
];

const COLOR_PRESETS = [
  { name: "黑色", value: "#000000" },
  { name: "深灰", value: "#333333" },
  { name: "蓝色", value: "#1890ff" },
  { name: "红色", value: "#ff4d4f" },
  { name: "绿色", value: "#52c41a" },
];

interface GeneratedItem {
  id: number;
  value: string;
  pngDataUrl: string;
  pngWidth: number;
  pngHeight: number;
  svgDataUrl: string;
  svgString: string;
  error?: string;
}

interface RenderParams {
  value: string;
  type: string;
  lineWidth: number;
  heightPx: number;
  fontSize: number;
  textPosition: string;
  margin: number;
  color: string;
  displayValue: boolean;
}

/** 把 UI 参数换算成 bwip-js 的渲染选项 */
const buildBwipOptions = ({
  value,
  type,
  lineWidth,
  heightPx,
  fontSize,
  textPosition,
  margin,
  color,
  displayValue,
}: RenderParams) => {
  const lw = Math.max(1, Math.round(lineWidth));
  // 静区按模块数计（标准建议 ≥10 个模块），会随 scale 自动缩放，不再出现「条越宽静区越窄」。
  const quietZone = Math.max(0, Math.round(margin));
  // 把 UI 的条高(px)反算成 mm，保证不同 scale 下实际条高都接近 heightPx。
  const heightMm = Math.max(0.5, heightPx / (PX_PER_MM * lw));

  return {
    bcid: TYPE_TO_BCID[type] ?? "code128",
    text: value,
    scale: lw,
    height: heightMm,
    padding: quietZone,
    includetext: displayValue,
    // textsize 单位是 pt，UI 的 fontSize 是 px，按 1px ≈ 0.75pt 换算。
    textsize: Math.max(6, Math.round(fontSize * 0.75)),
    textxalign: "center" as const,
    // bwip-js 的 textyalign:"center" 会把文字画在条码正中遮住条空，导致扫不出来。
    // 因此 "center" 与 "bottom" 都安全落到 below，只保留 top/bottom 两种真实效果。
    textyalign: (textPosition === "top" ? "above" : "below") as "above" | "below",
    barcolor: color,
    backgroundcolor: "#ffffff",
    textcolor: color,
  };
};

const renderBarcodeToPng = (params: RenderParams) => {
  const canvas = document.createElement("canvas");
  bwipjs.toCanvas(canvas, buildBwipOptions(params));
  return {
    pngDataUrl: canvas.toDataURL("image/png"),
    pngWidth: canvas.width,
    pngHeight: canvas.height,
  };
};

const renderBarcodeToSvg = (params: RenderParams) => {
  let svgString = bwipjs.toSVG(buildBwipOptions(params));
  // bwip-js 的 SVG 只有 viewBox，没有 width/height；补上后下载到任意软件里都不会被放大糊掉。
  const viewBox = svgString.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (viewBox) {
    svgString = svgString.replace("<svg ", `<svg width="${viewBox[1]}" height="${viewBox[2]}" `);
  }
  const svgDataUrl =
    "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgString);
  return { svgDataUrl, svgString };
};

const BarcodeGeneratorPanel = () => {
  const mode = useThemeStore((s) => s.mode);
  const [inputText, setInputText] = useState("123456789012");
  const [barcodeType, setBarcodeType] = useState("CODE128");
  const [height, setHeight] = useState(100);
  const [lineWidth, setLineWidth] = useState(3);
  const [fontSize, setFontSize] = useState(14);
  const [color, setColor] = useState("#000000");
  const [displayValue, setDisplayValue] = useState(true);
  const [textPosition, setTextPosition] = useState("bottom");
  const [margin, setMargin] = useState(10);
  const [items, setItems] = useState<GeneratedItem[]>([]);

  const generateBarcodes = useCallback(() => {
    const values = inputText
      .split("\n")
      .map((v) => v.trim())
      .filter((v) => v);

    if (values.length === 0) {
      setItems([]);
      return;
    }

    const newItems: GeneratedItem[] = values.map((value, index) => {
      const params: RenderParams = {
        value,
        type: barcodeType,
        lineWidth,
        heightPx: height,
        fontSize,
        textPosition,
        margin,
        color,
        displayValue,
      };
      try {
        const { pngDataUrl, pngWidth, pngHeight } = renderBarcodeToPng(params);
        const { svgDataUrl, svgString } = renderBarcodeToSvg(params);
        return {
          id: index,
          value,
          pngDataUrl,
          pngWidth,
          pngHeight,
          svgDataUrl,
          svgString,
        };
      } catch (error) {
        return {
          id: index,
          value,
          pngDataUrl: "",
          pngWidth: 0,
          pngHeight: 0,
          svgDataUrl: "",
          svgString: "",
          error: (error as Error).message,
        };
      }
    });
    setItems(newItems);
  }, [inputText, barcodeType, lineWidth, height, fontSize, textPosition, margin, color, displayValue]);

  useEffect(() => {
    generateBarcodes();
  }, [generateBarcodes]);

  const downloadSingle = async (
    item: GeneratedItem,
    format: "png" | "jpeg" | "svg",
  ) => {
    if (item.error || !item.pngDataUrl) {
      message.warning(`"${item.value}" 生成失败，无法下载`);
      return;
    }

    const safeName = item.value.replace(/[^a-zA-Z0-9]/g, "_");

    if (format === "svg") {
      const blob = new Blob([item.svgString], {
        type: "image/svg+xml;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `barcode_${safeName}.svg`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      message.success("已下载 SVG 图片");
      return;
    }

    if (format === "png") {
      const link = document.createElement("a");
      link.download = `barcode_${safeName}.png`;
      link.href = item.pngDataUrl;
      link.click();
      message.success("已下载 PNG 图片");
      return;
    }

    if (format === "jpeg") {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = item.pngWidth;
        canvas.height = item.pngHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0);
        const jpegUrl = canvas.toDataURL("image/jpeg", 1.0);
        const link = document.createElement("a");
        link.download = `barcode_${safeName}.jpeg`;
        link.href = jpegUrl;
        link.click();
        message.success("已下载 JPEG 图片");
      };
      img.src = item.pngDataUrl;
    }
  };

  const downloadAll = async (format: "png" | "jpeg") => {
    const validItems = items.filter((item) => !item.error && item.pngDataUrl);
    if (validItems.length === 0) {
      message.warning("没有可下载的条形码");
      return;
    }

    for (const item of validItems) {
      await downloadSingle(item, format);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    message.success(`已下载 ${validItems.length} 个图片`);
  };

  return (
    <div
      style={{
        display: "flex",
        gap: 24,
        flexDirection: "row",
        flexWrap: "wrap",
      }}
    >
      <div style={{ flex: "0 0 35%", minWidth: 450 }}>
        <Card title="条形码设置" className="barcode-card">
          <Space direction="vertical" size="large" style={{ width: "100%" }}>
            <div>
              <label
                style={{
                  display: "block",
                  marginBottom: 8,
                  fontWeight: 500,
                }}
              >
                输入内容（每行一个，支持批量生成）
              </label>
              <Input.TextArea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  "请输入条形码内容，每行一个，例如：\n123456789012\nABC123"
                }
                rows={5}
                maxLength={5000}
              />
              <div
                style={{
                  marginTop: 8,
                  fontSize: 12,
                  color: semanticColors.gray999[mode],
                }}
              >
                共 {inputText.split("\n").filter((v) => v.trim()).length}{" "}
                条记录
              </div>
            </div>

            <div style={{ display: "flex", gap: 16 }}>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 500,
                  }}
                >
                  条码类型
                </label>
                <Select
                  value={barcodeType}
                  onChange={setBarcodeType}
                  options={BARCODE_TYPES}
                  style={{ width: "100%" }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 500,
                  }}
                >
                  文字位置
                </label>
                <Select
                  value={textPosition}
                  onChange={setTextPosition}
                  options={[
                    { value: "bottom", label: "下方" },
                    { value: "top", label: "上方" },
                  ]}
                  style={{ width: "100%" }}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: 16 }}>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 500,
                  }}
                >
                  线条宽度: {lineWidth}px
                </label>
                <Slider
                  min={1}
                  max={10}
                  value={lineWidth}
                  onChange={setLineWidth}
                  step={1}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 500,
                  }}
                >
                  高度: {height}px
                </label>
                <Slider
                  min={30}
                  max={400}
                  value={height}
                  onChange={setHeight}
                  step={10}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: 16 }}>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 500,
                  }}
                >
                  字体大小: {fontSize}px
                </label>
                <Slider
                  min={8}
                  max={48}
                  value={fontSize}
                  onChange={setFontSize}
                  step={2}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: 8,
                    fontWeight: 500,
                  }}
                >
                  静区边距: {margin} 模块
                </label>
                <Slider
                  min={0}
                  max={20}
                  value={margin}
                  onChange={setMargin}
                  step={1}
                />
              </div>
            </div>
            <div style={{ marginTop: -12, fontSize: 12, color: semanticColors.gray999[mode] }}>
              静区按模块数计算，会随条宽自动缩放；标准建议至少 10 个模块，低于此值容易扫不出来
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  marginBottom: 8,
                  fontWeight: 500,
                }}
              >
                颜色
              </label>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    onClick={() => setColor(preset.value)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 8,
                      backgroundColor: preset.value,
                      border:
                        color === preset.value
                          ? "3px solid #1890ff"
                          : "2px solid #d9d9d9",
                      cursor: "pointer",
                      transition: "border-color 0.2s",
                    }}
                    title={preset.name}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 8,
                    cursor: "pointer",
                  }}
                />
              </div>
            </div>

            {color.toLowerCase() !== "#000000" && (
              <div
                style={{
                  padding: "8px 12px",
                  background: "#fffbe6",
                  border: "1px solid #ffe58f",
                  borderRadius: 6,
                  fontSize: 12,
                  color: "#d46b08",
                  lineHeight: 1.6,
                }}
              >
                ⚠️ 当前选择的颜色可能降低扫码识别率。推荐使用
                <span style={{ fontWeight: 600 }}>黑色</span>
                以确保最佳扫描效果。
              </div>
            )}

            <div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={displayValue}
                  onChange={(e) => setDisplayValue(e.target.checked)}
                  style={{ marginRight: 8 }}
                />
                显示文字
              </label>
            </div>
          </Space>
        </Card>
      </div>

      <div style={{ flex: 1, minWidth: 320 }}>
        <Card
          title={`预览（${items.filter((i) => !i.error).length}/${items.length} 个）`}
          className="barcode-card"
          extra={
            items.length > 1 && (
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  onClick={() => downloadAll("png")}
                  size="small"
                  type="primary"
                >
                  全部下载 PNG
                </Button>
                <Button onClick={() => downloadAll("jpeg")} size="small">
                  全部下载 JPEG
                </Button>
              </div>
            )
          }
        >
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="预览按 1:1 原始像素显示（可横向滚动），与被扫的导出图一致；如需更宽可拖动「线条宽度」。"
/>
          <div className="barcode-options" style={{ marginTop: 0, marginBottom: 16 }}>
            <div>
              <label
                style={{
                  display: "block",
                  marginBottom: 8,
                  fontWeight: 500,
                }}
              >
                尺寸预设
              </label>
              <div className="size-presets">
                {SIZE_PRESETS.map((preset) => (
                  <Button
                    key={preset.name}
                    onClick={() => {
                      setHeight(preset.height);
                      setLineWidth(preset.lineWidth);
                    }}
                    type={
                      height === preset.height && lineWidth === preset.lineWidth
                        ? "primary"
                        : "default"
                    }
                  >
                    {preset.name} (条宽{preset.lineWidth} / 高{preset.height})
                  </Button>
                ))}
              </div>
            </div>
          </div>
          {items.length === 0 ? (
            <Empty description="请输入内容生成条形码" />
          ) : (
            <div className="preview-grid">
              {items.map((item) => (
                <div key={item.id} className="preview-grid__item">
                  {item.error ? (
                    <div className="preview-grid__error">
                      <span>生成失败</span>
                      <small>{item.error}</small>
                    </div>
                  ) : (
                    <img
                      src={item.pngDataUrl}
                      alt={item.value}
                      title={`${item.value}（${item.pngWidth}×${item.pngHeight}px）`}
                      className="preview-grid__img"
                      // 关键：不缩放。原 pixelated 在缩小时会抽稀模块，条宽变得不均 -> 扫不出来。
                      style={{ maxWidth: "none", imageRendering: "auto" }}
                    />
                  )}
                  <div className="preview-grid__label">
                    {item.value}
                  </div>
                  {!item.error && (
                    <div className="preview-grid__actions">
                      <Button
                        size="small"
                        onClick={() => downloadSingle(item, "png")}
                      >
                        PNG
                      </Button>
                      <Button
                        size="small"
                        onClick={() => downloadSingle(item, "jpeg")}
                      >
                        JPEG
                      </Button>
                      <Button
                        size="small"
                        onClick={() => downloadSingle(item, "svg")}
                      >
                        SVG
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default BarcodeGeneratorPanel;
