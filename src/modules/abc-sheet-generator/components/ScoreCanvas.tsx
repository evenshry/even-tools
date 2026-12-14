import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Divider, Slider, Space, Switch, Tooltip, message } from "antd";
import {
  CopyOutlined,
  DownloadOutlined,
  MinusOutlined,
  PauseCircleFilled,
  PlayCircleFilled,
  PlusOutlined,
  PrinterOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import type { RenderSettings, Tune } from "@/modules/abc-sheet-generator/types";
import { drawScore, type DrawOptions, type NoteHit } from "@/modules/abc-sheet-generator/utils/scoreRenderer";

interface ScoreCanvasProps {
  tune: Tune;
  settings: RenderSettings;
  activeNoteId: number | null;
  playing: boolean;
  bpm: number;
  loop: boolean;
  onBpmChange: (value: number) => void;
  onLoopChange: (value: boolean) => void;
  onTogglePlay: () => void;
  onPreviewNotes: (midis: number[]) => void;
}

const ScoreCanvas: React.FC<ScoreCanvasProps> = ({
  tune,
  settings,
  activeNoteId,
  playing,
  bpm,
  loop,
  onBpmChange,
  onLoopChange,
  onTogglePlay,
  onPreviewNotes,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitsRef = useRef<NoteHit[]>([]);
  const [size, setSize] = useState({ width: settings.pageWidth, height: 480 });
  const [zoom, setZoom] = useState(1);

  const drawOptions = useMemo<DrawOptions>(
    () => ({
      width: settings.pageWidth,
      staffSpace: settings.staffSpace,
      darkPaper: settings.darkPaper,
      showNoteNames: settings.showNoteNames,
      showMeasureNumbers: settings.showMeasureNumbers,
      activeNoteId,
    }),
    [settings, activeNoteId],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const result = drawScore(canvas, tune, drawOptions, dpr);
    hitsRef.current = result.hits;
    setSize({ width: result.width, height: result.height });
  }, [tune, drawOptions]);

  const buildExportCanvas = () => {
    const canvas = document.createElement("canvas");
    drawScore(
      canvas,
      tune,
      {
        ...drawOptions,
        activeNoteId: null,
      },
      Math.max(1, settings.exportScale),
    );
    return canvas;
  };

  const fileBaseName = tune.title.trim() || "曲谱";

  const handleDownload = () => {
    const canvas = buildExportCanvas();
    canvas.toBlob((blob) => {
      if (!blob) {
        message.error("导出失败，请稍后重试");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${fileBaseName}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      message.success("已导出 PNG 图片");
    }, "image/png");
  };

  const handleCopyImage = () => {
    if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
      message.warning("当前浏览器不支持复制图片，请改用导出 PNG");
      return;
    }
    const canvas = buildExportCanvas();
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        message.success("已复制曲谱图片到剪贴板");
      } catch {
        message.error("复制失败，请检查剪贴板权限");
      }
    }, "image/png");
  };

  const handlePrint = () => {
    const canvas = buildExportCanvas();
    const url = canvas.toDataURL("image/png");
    const win = window.open("", "_blank");
    if (!win) {
      message.error("浏览器拦截了新窗口，请允许弹窗后重试");
      return;
    }
    win.document.title = fileBaseName;
    const style = win.document.createElement("style");
    style.textContent =
      "html,body{margin:0;padding:0;background:#fff}body{display:flex;justify-content:center;padding:24px}img{max-width:100%;height:auto}@media print{body{padding:0}}";
    win.document.head.appendChild(style);
    const img = win.document.createElement("img");
    img.onload = () => {
      win.focus();
      win.print();
    };
    img.src = url;
    win.document.body.appendChild(img);
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width) * size.width;
    const y = ((event.clientY - rect.top) / rect.height) * size.height;
    const hit = hitsRef.current.find(
      (item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h,
    );
    if (!hit) return;
    const note = tune.notes.find((item) => item.id === hit.id);
    if (!note || note.isRest || note.pitches.length === 0) return;
    onPreviewNotes(note.pitches.map((pitch) => pitch.midi));
  };

  const canvasStyle: React.CSSProperties = {
    width: `${size.width * zoom}px`,
    maxWidth: zoom <= 1 ? "100%" : undefined,
  };

  return (
    <Card
      size="small"
      className="abc-panel abc-preview"
      title="曲谱预览"
      extra={
        <Space size={4} wrap>
          <Tooltip title="导出 PNG">
            <Button size="small" icon={<DownloadOutlined />} onClick={handleDownload} />
          </Tooltip>
          <Tooltip title="复制图片">
            <Button size="small" icon={<CopyOutlined />} onClick={handleCopyImage} />
          </Tooltip>
          <Tooltip title="打印">
            <Button size="small" icon={<PrinterOutlined />} onClick={handlePrint} />
          </Tooltip>
        </Space>
      }
    >
      <div className="abc-preview__toolbar">
        <Button
          type={playing ? "default" : "primary"}
          danger={playing}
          icon={playing ? <PauseCircleFilled /> : <PlayCircleFilled />}
          onClick={onTogglePlay}
        >
          {playing ? "停止" : "播放"}
        </Button>
        <div className="abc-preview__tempo">
          <span className="abc-preview__tempo-label">速度</span>
          <Slider min={40} max={220} value={bpm} onChange={onBpmChange} className="abc-preview__slider" />
          <span className="abc-preview__tempo-value">{bpm}</span>
        </div>
        <Switch
          size="small"
          checked={loop}
          onChange={onLoopChange}
          checkedChildren="循环"
          unCheckedChildren="单次"
        />
        <Divider type="vertical" />
        <Space size={2}>
          <Tooltip title="缩小">
            <Button
              size="small"
              icon={<MinusOutlined />}
              onClick={() => setZoom((value) => Math.max(0.5, Number((value - 0.1).toFixed(2))))}
            />
          </Tooltip>
          <span className="abc-preview__zoom">{Math.round(zoom * 100)}%</span>
          <Tooltip title="放大">
            <Button
              size="small"
              icon={<PlusOutlined />}
              onClick={() => setZoom((value) => Math.min(2, Number((value + 0.1).toFixed(2))))}
            />
          </Tooltip>
          <Tooltip title="恢复默认">
            <Button size="small" icon={<ReloadOutlined />} onClick={() => setZoom(1)} />
          </Tooltip>
        </Space>
      </div>

      <div className="abc-preview__viewport">
        <canvas
          ref={canvasRef}
          className="abc-preview__canvas"
          style={canvasStyle}
          onClick={handleCanvasClick}
        />
        {tune.measures.length === 0 && (
          <div className="abc-preview__empty">暂无曲谱内容，请在左侧输入 ABC 记谱</div>
        )}
      </div>
      <div className="abc-preview__hint">提示：点击谱面上的音符可以试听该音高</div>
    </Card>
  );
};

export default ScoreCanvas;
