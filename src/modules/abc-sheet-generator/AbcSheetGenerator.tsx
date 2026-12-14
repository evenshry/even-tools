import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Layout, message } from "antd";
import ModuleHeader from "@/components/ModuleHeader";
import AbcEditorPanel from "@/modules/abc-sheet-generator/components/AbcEditorPanel";
import RenderSettingsPanel from "@/modules/abc-sheet-generator/components/RenderSettingsPanel";
import ScoreCanvas from "@/modules/abc-sheet-generator/components/ScoreCanvas";
import { scoreTemplates } from "@/modules/abc-sheet-generator/data/templates";
import type { RenderSettings, Tune } from "@/modules/abc-sheet-generator/types";
import { parseAbc } from "@/modules/abc-sheet-generator/utils/abcParser";
import { ScorePlayer } from "@/modules/abc-sheet-generator/utils/playback";
import "@/modules/abc-sheet-generator/AbcSheetGenerator.scss";

const { Content } = Layout;

// 曲谱生成器：ABC 文本 → Canvas 五线谱
const AbcSheetGenerator = () => {
  const [abcText, setAbcText] = useState(scoreTemplates[0].abc);
  const [templateId, setTemplateId] = useState<string | undefined>(scoreTemplates[0].id);
  const [settings, setSettings] = useState<RenderSettings>({
    staffSpace: 14,
    pageWidth: 880,
    showNoteNames: false,
    showMeasureNumbers: false,
    darkPaper: false,
    exportScale: 2,
  });
  const [bpm, setBpm] = useState(100);
  const [loop, setLoop] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [activeNoteId, setActiveNoteId] = useState<number | null>(null);

  const playerRef = useRef<ScorePlayer | null>(null);
  const bpmRef = useRef(bpm);
  const loopRef = useRef(loop);

  // 编辑时延后解析，避免大曲谱输入卡顿
  const deferredText = useDeferredValue(abcText);
  const tune: Tune = useMemo(() => parseAbc(deferredText), [deferredText]);

  const getPlayer = useCallback(() => {
    if (!playerRef.current) playerRef.current = new ScorePlayer();
    return playerRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    playerRef.current?.stop();
    setPlaying(false);
    setActiveNoteId(null);
  }, []);

  // 曲谱速度变化时同步节拍器数值
  useEffect(() => {
    setBpm(tune.tempo);
    bpmRef.current = tune.tempo;
  }, [tune.tempo]);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, []);

  const handleTextChange = (value: string) => {
    setAbcText(value);
    setTemplateId(undefined);
    if (playing) stopPlayback();
  };

  const handleTemplateChange = (id: string) => {
    const template = scoreTemplates.find((item) => item.id === id);
    if (!template) return;
    stopPlayback();
    setAbcText(template.abc);
    setTemplateId(id);
  };

  const handleBpmChange = (value: number) => {
    setBpm(value);
    bpmRef.current = value;
  };

  const handleTogglePlay = () => {
    if (playing) {
      stopPlayback();
      return;
    }
    if (tune.notes.length === 0) {
      message.warning("当前曲谱没有可播放的音符");
      return;
    }
    const player = getPlayer();
    setPlaying(true);

    const run = () => {
      player.play(tune, bpmRef.current, {
        onTick: (id) => setActiveNoteId(id),
        onEnd: () => {
          if (loopRef.current) {
            run();
          } else {
            setPlaying(false);
            setActiveNoteId(null);
          }
        },
      });
    };
    run();
  };

  const handlePreviewNotes = (midis: number[]) => {
    getPlayer().playPreview(midis);
  };

  const handleDownloadAbc = () => {
    const blob = new Blob([abcText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tune.title.trim() || "曲谱"}.abc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    message.success("已下载 ABC 文件");
  };

  const handleCopyAbc = async () => {
    try {
      await navigator.clipboard.writeText(abcText);
      message.success("已复制 ABC 文本");
    } catch {
      message.error("复制失败，请检查剪贴板权限");
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      stopPlayback();
      setAbcText(text);
      setTemplateId(undefined);
      message.success(`已导入 ${file.name}`);
    } catch {
      message.error("读取文件失败");
    }
  };

  const handleClear = () => {
    stopPlayback();
    setAbcText("");
    setTemplateId(undefined);
  };

  return (
    <Layout className="abc-sheet-generator">
      <ModuleHeader title="曲谱生成器" />

      <Content className="abc-sheet-generator__content">
        <div className="abc-sheet-generator__grid">
          <div className="abc-sheet-generator__col">
            <AbcEditorPanel
              value={abcText}
              tune={tune}
              templateId={templateId}
              templates={scoreTemplates}
              onChange={handleTextChange}
              onTemplateChange={handleTemplateChange}
              onImport={handleImportFile}
              onDownload={handleDownloadAbc}
              onCopy={handleCopyAbc}
              onClear={handleClear}
            />
            <RenderSettingsPanel settings={settings} onChange={setSettings} />
          </div>

          <div className="abc-sheet-generator__col">
            <ScoreCanvas
              tune={tune}
              settings={settings}
              activeNoteId={activeNoteId}
              playing={playing}
              bpm={bpm}
              loop={loop}
              onBpmChange={handleBpmChange}
              onLoopChange={setLoop}
              onTogglePlay={handleTogglePlay}
              onPreviewNotes={handlePreviewNotes}
            />
          </div>
        </div>
      </Content>
    </Layout>
  );
};

export default AbcSheetGenerator;
