import React, { useEffect, useMemo, useRef, useState } from "react";
import { App, Button, Card, Divider, Slider, Space, Switch, Tooltip, Select, Row, Col, Checkbox, Tag } from "antd";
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
import { TIMBRES } from "@/modules/abc-sheet-generator/utils/playback";
import { drawSvg } from "@/modules/abc-sheet-generator/utils/renderer/drawSvg";
import { downloadMidi } from "@/modules/abc-sheet-generator/utils/midiWriter";
import { downloadMusicXml } from "@/modules/abc-sheet-generator/utils/musicXmlWriter";

interface ScoreCanvasProps {
  tune: Tune;
  settings: RenderSettings;
  activeNoteId: number | null;
  /** 选中的音符 id：画蓝色方框高亮，区别于播放的红色圆形 */
  selectedNoteId?: number | null;
  playing: boolean;
  bpm: number;
  loop: boolean;
  playbackProgress: number;
  currentBeat: number;
  timbreIndex: number;
  masterVolume: number;
  voiceVolumes: number[];
  voiceMutes: boolean[];
  voiceSolos: boolean[];
  metronomeOn: boolean;
  onBpmChange: (value: number) => void;
  onLoopChange: (value: boolean) => void;
  onTogglePlay: () => void;
  onPreviewNotes: (midis: number[]) => void;
  onTimbreChange: (index: number) => void;
  onMasterVolumeChange: (v: number) => void;
  onVoiceVolumeChange: (vIdx: number, v: number) => void;
  onVoiceMuteChange: (vIdx: number, v: boolean) => void;
  onVoiceSoloChange: (vIdx: number, v: boolean) => void;
  onMetronomeChange: (v: boolean) => void;
  onSeekBeat: (beat: number) => void;
  // P4: Canvas 交互扩展
  onNoteClick?: (info: {
    noteId: number;
    measureIndex: number;
    voiceIndex: number;
    clientX: number;
    clientY: number;
  }) => void;
  onContextMenu?: (info: {
    clientX: number;
    clientY: number;
    voiceIndex?: number;
    measureIndex?: number;
    hitNoteId?: number;
  }) => void;
}

const ScoreCanvas: React.FC<ScoreCanvasProps> = ({
  tune,
  settings,
  activeNoteId,
  selectedNoteId = null,
  playing,
  bpm,
  loop,
  playbackProgress,
  currentBeat,
  timbreIndex,
  masterVolume,
  voiceVolumes,
  voiceMutes,
  voiceSolos,
  metronomeOn,
  onBpmChange,
  onLoopChange,
  onTogglePlay,
  onPreviewNotes,
  onTimbreChange,
  onMasterVolumeChange,
  onVoiceVolumeChange,
  onVoiceMuteChange,
  onVoiceSoloChange,
  onMetronomeChange,
  onSeekBeat,
  onNoteClick,
  onContextMenu,
}) => {
  const { message: msg } = App.useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitsRef = useRef<NoteHit[]>([]);
  const layoutRef = useRef<import("@/modules/abc-sheet-generator/utils/renderer/layout").ScoreLayout | null>(null);
  const [size, setSize] = useState({ width: settings.pageWidth, height: 480 });
  const [zoom, setZoom] = useState(1);
  // 和弦字体（itim-music / Itim）是异步下载的 web font：加载完成后 force redraw，
  // 否则首绘时 canvas/SVG 里 ♭ ♯ Δ ° º 与字母会先用回退字体并可能被缓存
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    let cancelled = false;
    Promise.all([
      document.fonts.load('400 16px "itim-music"'),
      document.fonts.load('400 16px "Itim"'),
    ])
      .then(() => {
        if (!cancelled) setFontTick((t) => t + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  // 进度条拖拽中的本地 scrub 值（松手才真正 seek，避免拖动过程中反复重启播放）
  const [scrubValue, setScrubValue] = useState<number | null>(null);

  const drawOptions = useMemo<DrawOptions>(
    () => ({
      width: settings.pageWidth,
      staffSpace: settings.staffSpace,
      darkPaper: settings.darkPaper,
      showNoteNames: settings.showNoteNames,
      showMeasureNumbers: settings.showMeasureNumbers,
      activeNoteId,
      selectedNoteId,
      issues: tune.issues,
    }),
    [settings, activeNoteId, selectedNoteId, tune.issues],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const result = drawScore(canvas, tune, drawOptions, dpr);
    hitsRef.current = result.hits;
    layoutRef.current = result.layout;
    setSize({ width: result.width, height: result.height });
  }, [tune, drawOptions, fontTick]);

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

  const handleDownloadSvg = () => {
    const xml = drawSvg(tune, drawOptions);
    const blob = new Blob([xml], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBaseName}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    msg.success("已导出 SVG 矢量图");
  };

  const handleDownloadMid = () => {
    downloadMidi(tune, fileBaseName, { bpm });
    msg.success("已导出 MIDI");
  };

  const handleDownloadXml = () => {
    downloadMusicXml(tune, fileBaseName);
    msg.success("已导出 MusicXML");
  };

  const handleDownload = () => {
    const canvas = buildExportCanvas();
    canvas.toBlob((blob) => {
      if (!blob) {
        msg.error("导出失败，请稍后重试");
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
      msg.success("已导出 PNG 图片");
    }, "image/png");
  };

  const handleCopyImage = () => {
    if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
      msg.warning("当前浏览器不支持复制图片，请改用导出 PNG");
      return;
    }
    const canvas = buildExportCanvas();
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        msg.success("已复制曲谱图片到剪贴板");
      } catch {
        msg.error("复制失败，请检查剪贴板权限");
      }
    }, "image/png");
  };

  const handlePrint = () => {
    const canvas = buildExportCanvas();
    const url = canvas.toDataURL("image/png");
    const win = window.open("", "_blank");
    if (!win) {
      msg.error("浏览器拦截了新窗口，请允许弹窗后重试");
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

  // 将 canvas 坐标（内部 pixel 单位）转换成 measure/voice 上下文
  const locateCanvasPoint = (canvasX: number, canvasY: number) => {
    const layout = layoutRef.current;
    if (!layout) return null;
    // 遍历 systems 找落在哪个 voice 上
    for (const system of layout.systems) {
      if (
        canvasY >= system.staffTop - 20 &&
        canvasY <= system.staffTop + layout.s * 14
      ) {
        // measure: measureStarts 二分
        let measureIndex = -1;
        for (let i = system.measureStarts.length - 1; i >= 0; i--) {
          if (canvasX >= system.measureStarts[i].x) {
            measureIndex = system.measureStarts[i].index;
            break;
          }
        }
        if (measureIndex === -1) measureIndex = 0;
        return { voiceIndex: system.voiceIndex, measureIndex };
      }
    }
    return null;
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const canvasX = ((event.clientX - rect.left) / rect.width) * size.width;
    const canvasY = ((event.clientY - rect.top) / rect.height) * size.height;
    const hit = hitsRef.current.find(
      (item) => canvasX >= item.x && canvasX <= item.x + item.w && canvasY >= item.y && canvasY <= item.y + item.h,
    );
    if (hit) {
      const note = tune.notes.find((item) => item.id === hit.id);
      if (!note) return;
      // 找 voiceIndex
      let voiceIndex = 0;
      for (let v = 0; v < tune.voices.length; v++) {
        if (tune.voices[v].notes.some((n) => n.id === hit.id)) { voiceIndex = v; break; }
      }
      // 试听 + 回调
      if (!note.isRest && note.pitches.length > 0) {
        onPreviewNotes(note.pitches.map((pitch) => pitch.midi));
      }
      onNoteClick?.({
        noteId: hit.id,
        measureIndex: note.measureIndex,
        voiceIndex,
        clientX: event.clientX,
        clientY: event.clientY,
      });
    } else {
      // 没点中音符也回调（让浮动工具移到 measure 位置）
      const loc = locateCanvasPoint(canvasX, canvasY);
      if (loc) {
        onNoteClick?.({
          noteId: -1,
          measureIndex: loc.measureIndex,
          voiceIndex: loc.voiceIndex,
          clientX: event.clientX,
          clientY: event.clientY,
        });
      }
    }
  };

  const handleCanvasContextMenu = (event: React.MouseEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const canvasX = ((event.clientX - rect.left) / rect.width) * size.width;
    const canvasY = ((event.clientY - rect.top) / rect.height) * size.height;
    const hit = hitsRef.current.find(
      (item) => canvasX >= item.x && canvasX <= item.x + item.w && canvasY >= item.y && canvasY <= item.y + item.h,
    );
    const loc = locateCanvasPoint(canvasX, canvasY);
    let hitNoteId: number | undefined;
    let voiceIndex: number | undefined;
    let measureIndex: number | undefined;
    if (hit) {
      hitNoteId = hit.id;
      for (let v = 0; v < tune.voices.length; v++) {
        if (tune.voices[v].notes.some((n) => n.id === hit.id)) { voiceIndex = v; break; }
      }
      const note = tune.notes.find((n) => n.id === hit.id);
      measureIndex = note?.measureIndex;
    } else if (loc) {
      voiceIndex = loc.voiceIndex;
      measureIndex = loc.measureIndex;
    }
    onContextMenu?.({
      clientX: event.clientX,
      clientY: event.clientY,
      voiceIndex,
      measureIndex,
      hitNoteId,
    });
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
          <Tooltip title="导出 SVG 矢量图">
            <Button size="small" onClick={handleDownloadSvg}>SVG</Button>
          </Tooltip>
          <Tooltip title="导出 MusicXML">
            <Button size="small" onClick={handleDownloadXml}>XML</Button>
          </Tooltip>
          <Tooltip title="导出 MIDI">
            <Button size="small" onClick={handleDownloadMid}>MID</Button>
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
          onContextMenu={handleCanvasContextMenu}
        />
        {tune.measures.length === 0 && (
          <div className="abc-preview__empty">暂无曲谱内容，请在左侧输入 ABC 记谱</div>
        )}
      </div>

      {/* —— P2 播放体验升级：进度 + 声部 + 音色 —— */}
      <div className="abc-preview__p2">
        <Row gutter={[8, 8]} align="middle">
          <Col flex="auto">
            {/* 进度条：拖动仅本地预览，onChangeComplete（antd v6）才触发 seek */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Tag style={{ margin: 0 }}>
                {(scrubValue != null
                  ? (scrubValue / 100) * tune.totalQuarters
                  : currentBeat
                ).toFixed(1)}{" "}
                / {tune.totalQuarters.toFixed(0)} beat
              </Tag>
              <Slider
                min={0}
                max={100}
                value={scrubValue ?? Math.round(playbackProgress * 100)}
                onChange={(v) => setScrubValue(v as number)}
                onChangeComplete={(v) => {
                  setScrubValue(null);
                  onSeekBeat(((v as number) / 100) * tune.totalQuarters);
                }}
                style={{ flex: 1 }}
                tooltip={{ open: false }}
              />
            </div>
          </Col>
          <Col>
            {/* 音色 */}
            <Select
              size="small"
              value={timbreIndex}
              options={TIMBRES.map((t, i) => ({ label: t.name, value: i }))}
              onChange={(v) => onTimbreChange(v as number)}
              style={{ width: 130 }}
            />
          </Col>
          <Col>
            {/* 主音量 */}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ fontSize: 11, opacity: 0.6 }}>音量</span>
              <Slider
                min={0}
                max={100}
                value={Math.round(masterVolume * 100)}
                onChange={(v) => onMasterVolumeChange(v / 100)}
                style={{ width: 100 }}
              />
            </div>
          </Col>
          <Col>
            {/* 节拍器 */}
            <Switch
              size="small"
              checked={metronomeOn}
              onChange={onMetronomeChange}
              checkedChildren="节拍"
              unCheckedChildren="节拍"
            />
          </Col>
        </Row>

        {/* 声部音量条（多声部才显示） */}
        {tune.voices.length > 1 && (
          <Row gutter={[8, 8]} style={{ marginTop: 6 }}>
            {tune.voices.map((v, vIdx) => (
              <Col key={vIdx} flex="1 1 180px">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, minWidth: 48, opacity: 0.8 }}>
                    {v.name || `声部${vIdx + 1}`}
                  </span>
                  <Slider
                    min={0}
                    max={100}
                    value={Math.round((voiceVolumes[vIdx] ?? 1) * 100)}
                    onChange={(value) => onVoiceVolumeChange(vIdx, value / 100)}
                    style={{ flex: 1 }}
                  />
                  <Checkbox
                    checked={voiceMutes[vIdx] ?? false}
                    onChange={(e) => onVoiceMuteChange(vIdx, e.target.checked)}
                  >
                    M
                  </Checkbox>
                  <Checkbox
                    checked={voiceSolos[vIdx] ?? false}
                    onChange={(e) => onVoiceSoloChange(vIdx, e.target.checked)}
                  >
                    S
                  </Checkbox>
                </div>
              </Col>
            ))}
          </Row>
        )}
      </div>

      <div className="abc-preview__hint">提示：点击谱面上的音符可以试听该音高</div>
    </Card>
  );
};

export default ScoreCanvas;
