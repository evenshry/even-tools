import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Layout, Modal, message, Tag } from "antd";
import ModuleHeader from "@/components/ModuleHeader";
import AbcEditorPanel from "@/modules/abc-sheet-generator/components/AbcEditorPanel";
import RenderSettingsPanel from "@/modules/abc-sheet-generator/components/RenderSettingsPanel";
import ScoreCanvas from "@/modules/abc-sheet-generator/components/ScoreCanvas";
import CanvasContextMenu, { type CanvasContextMenuState } from "@/modules/abc-sheet-generator/components/CanvasContextMenu";
import { scoreTemplates } from "@/modules/abc-sheet-generator/data/templates";
import { useHotkeys } from "@/modules/abc-sheet-generator/hooks/useHotkeys";
import { useDraftStorage } from "@/modules/abc-sheet-generator/hooks/useDraftStorage";
import { useTuneStore } from "@/modules/abc-sheet-generator/store/tuneStore";
import type { RenderSettings } from "@/modules/abc-sheet-generator/types";
import { ScorePlayer, TIMBRES } from "@/modules/abc-sheet-generator/utils/playback";
import { buildShareUrl, clearShareParam, readShareUrl } from "@/modules/abc-sheet-generator/utils/urlHash";
import "@/modules/abc-sheet-generator/AbcSheetGenerator.scss";

const { Content } = Layout;

const AbcSheetGenerator = () => {
  // —— 从 zustand store 读取状态 ——
  const abcText = useTuneStore((s) => s.abcText);
  const tune = useTuneStore((s) => s.tune);
  const templateId = useTuneStore((s) => s.templateId);
  const updateAbc = useTuneStore((s) => s.UPDATE_ABC);
  const loadTemplate = useTuneStore((s) => s.LOAD_TEMPLATE);
  const undo = useTuneStore((s) => s.UNDO);
  const redo = useTuneStore((s) => s.REDO);

  // —— 本地 UI 状态（渲染设置 / 播放）——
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
  const [activeVoiceIndex, setActiveVoiceIndex] = useState(0);

  // —— 播放体验升级：音色 + 声部音量/Mute/Solo + 节拍器 + 进度 ——
  const [timbreIndex, setTimbreIndex] = useState(0);
  const [voiceVolumes, setVoiceVolumes] = useState<number[]>([]);
  const [voiceMutes, setVoiceMutes] = useState<boolean[]>([]);
  const [voiceSolos, setVoiceSolos] = useState<boolean[]>([]);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.6);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [mode, setMode] = useState<"inline" | "timeline" | "code">("inline");
  const [floatAnchor, setFloatAnchor] = useState<{ x: number; y: number }>({ x: 50, y: 230 });
  const [ctxMenu, setCtxMenu] = useState<CanvasContextMenuState | null>(null);

  const playerRef = useRef<ScorePlayer | null>(null);
  const bpmRef = useRef(bpm);
  const loopRef = useRef(loop);
  const timbreRef = useRef(timbreIndex);
  const voiceVolumesRef = useRef(voiceVolumes);
  const voiceSolosRef = useRef(voiceSolos);
  const voiceMutesRef = useRef(voiceMutes);
  const metronomeOnRef = useRef(metronomeOn);

  // ref 同步（每次 setState 时）
  useEffect(() => { bpmRef.current = bpm; }, [bpm]);
  useEffect(() => { loopRef.current = loop; }, [loop]);
  useEffect(() => { timbreRef.current = timbreIndex; }, [timbreIndex]);
  useEffect(() => { voiceVolumesRef.current = voiceVolumes; }, [voiceVolumes]);
  useEffect(() => { voiceSolosRef.current = voiceSolos; }, [voiceSolos]);
  useEffect(() => { voiceMutesRef.current = voiceMutes; }, [voiceMutes]);
  useEffect(() => { metronomeOnRef.current = metronomeOn; }, [metronomeOn]);

  // 声部数量变化时，自动初始化音量数组（tune 切模板时）
  useEffect(() => {
    const n = tune.voices.length;
    if (voiceVolumes.length !== n) setVoiceVolumes(Array(n).fill(1));
    if (voiceMutes.length !== n) setVoiceMutes(Array(n).fill(false));
    if (voiceSolos.length !== n) setVoiceSolos(Array(n).fill(false));
  }, [tune.voices.length]);

  // master volume 实时传 player
  useEffect(() => {
    playerRef.current?.setMasterVolume(masterVolume);
  }, [masterVolume]);

  // —— 错误/警告计数（顶部 Badge）——
  const issueStats = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    for (const issue of tune.issues) {
      if (issue.severity === "error") errors++;
      else warnings++;
    }
    return { errors, warnings, total: tune.issues.length };
  }, [tune.issues]);

  const handleShare = useCallback(() => {
    const url = buildShareUrl(abcText);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(
        () => message.success("分享链接已复制到剪贴板"),
        () => {
          window.prompt("复制下面的链接分享曲谱：", url);
        },
      );
    } else {
      window.prompt("复制下面的链接分享曲谱：", url);
    }
  }, [abcText]);

  // —— Undo/Redo 快捷键 ——
  useHotkeys([
    {
      key: "z",
      shift: false,
      handler: () => undo(),
    },
    {
      key: "z",
      shift: true,
      handler: () => redo(),
    },
    {
      key: "y",
      handler: () => redo(),
    },
  ]);

  // —— localStorage 草稿 ——
  const { hasDraft, draft, timeAgo, recover, discard } = useDraftStorage(
    abcText,
    templateId,
    useCallback((text, tpl) => {
      stopPlayback();
      if (tpl) loadTemplate(tpl);
      else updateAbc(text);
    }, [loadTemplate, updateAbc]),
  );

  // —— 启动时：URL hash 优先恢复曲谱（优先级高于草稿）——
  useEffect(() => {
    const shared = readShareUrl();
    if (shared != null) {
      stopPlayback();
      updateAbc(shared);
      clearShareParam();
      message.success("已从分享链接恢复曲谱");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 启动时弹恢复 Modal（只第一次）
  useEffect(() => {
    if (hasDraft && draft) {
      Modal.confirm({
        title: "发现未保存的草稿",
        content: (
          <>
            <p>
              检测到上次编辑的曲谱草稿（{timeAgo}），是否恢复？
            </p>
            <p style={{ opacity: 0.6, fontSize: 12 }}>
              恢复后将覆盖当前曲谱。草稿包含 {draft.abcText.length} 个字符。
            </p>
          </>
        ),
        okText: "恢复草稿",
        cancelText: "丢弃",
        onOk: () => {
          recover();
        },
        onCancel: () => {
          discard();
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getPlayer = useCallback(() => {
    if (!playerRef.current) playerRef.current = new ScorePlayer();
    return playerRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    playerRef.current?.stop();
    setPlaying(false);
    setActiveNoteId(null);
  }, []);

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
    updateAbc(value);
    if (playing) stopPlayback();
  };

  const handleTemplateChange = (id: string) => {
    stopPlayback();
    loadTemplate(id);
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
      player.play(
        tune,
        {
          bpm: bpmRef.current,
          timbre: TIMBRES[timbreRef.current] ?? TIMBRES[0],
          voiceVolumes: voiceVolumesRef.current,
          voiceSolos: voiceSolosRef.current,
          voiceMutes: voiceMutesRef.current,
          metronome: metronomeOnRef.current,
          metronomeVolume: 0.2,
          beatsPerMeasure: Math.round(((tune.meterNumerator || 4) * 4) / (tune.meterDenominator || 4)),
        },
        {
          onTick: (id) => setActiveNoteId(id),
          onProgress: (progress, beat) => {
            setPlaybackProgress(progress);
            setCurrentBeat(Math.round(beat * 10) / 10);
          },
          onEnd: () => {
            if (loopRef.current) {
              run();
            } else {
              setPlaying(false);
              setActiveNoteId(null);
            }
          },
        },
      );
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
      updateAbc(text);
      message.success(`已导入 ${file.name}`);
    } catch {
      message.error("读取文件失败");
    }
  };

  const handleClear = () => {
    stopPlayback();
    updateAbc("");
  };

  return (
    <>
    <Layout className="abc-sheet-generator">
      <ModuleHeader title="曲谱生成器" />

      {/* 顶部错误/警告徽章 */}
      {issueStats.total > 0 && (
        <div className="abc-sheet-generator__issue-badge">
          {issueStats.errors > 0 && (
            <Tag color="error" className="abc-sheet-generator__tag">
              ✕ {issueStats.errors} 语法错误
            </Tag>
          )}
          {issueStats.warnings > 0 && (
            <Tag color="warning" className="abc-sheet-generator__tag">
              ⚠ {issueStats.warnings} 提示
            </Tag>
          )}
        </div>
      )}

      <Content className="abc-sheet-generator__content">
        {/* === 按模式动态布局 === */}

        {/* Inline 模式：顶栏全宽 + Canvas 全宽（编辑器面板隐藏到顶栏里） */}
        {mode === "inline" && (
          <div className="abc-sheet-generator__grid abc-sheet-generator__grid--full">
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
              onShare={handleShare}
              activeVoiceIndex={activeVoiceIndex}
              onActiveVoiceChange={setActiveVoiceIndex}
              mode={mode}
              onModeChange={setMode}
              floatAnchor={floatAnchor}
              onFloatAnchorChange={setFloatAnchor}
            />
            <ScoreCanvas
              tune={tune}
              settings={settings}
              activeNoteId={activeNoteId}
              playing={playing}
              bpm={bpm}
              loop={loop}
              playbackProgress={playbackProgress}
              currentBeat={currentBeat}
              timbreIndex={timbreIndex}
              masterVolume={masterVolume}
              voiceVolumes={voiceVolumes}
              voiceMutes={voiceMutes}
              voiceSolos={voiceSolos}
              metronomeOn={metronomeOn}
              onBpmChange={handleBpmChange}
              onLoopChange={setLoop}
              onTogglePlay={handleTogglePlay}
              onPreviewNotes={handlePreviewNotes}
              onTimbreChange={setTimbreIndex}
              onMasterVolumeChange={setMasterVolume}
              onVoiceVolumeChange={(vIdx, v) => setVoiceVolumes((prev) => {
                const copy = [...prev];
                copy[vIdx] = v;
                return copy;
              })}
              onVoiceMuteChange={(vIdx, v) => setVoiceMutes((prev) => {
                const copy = [...prev];
                copy[vIdx] = v;
                return copy;
              })}
              onVoiceSoloChange={(vIdx, v) => setVoiceSolos((prev) => {
                const copy = [...prev];
                copy[vIdx] = v;
                return copy;
              })}
              onMetronomeChange={setMetronomeOn}
              onSeekBeat={() => { void 0; }}
              onNoteClick={(info) => setFloatAnchor({ x: info.clientX, y: info.clientY })}
              onContextMenu={(info) => setCtxMenu(info)}
            />
          </div>
        )}

        {/* Timeline 模式：Timeline 三栏 + Canvas 预览（隐藏 RenderSettings） */}
        {mode === "timeline" && (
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
                onShare={handleShare}
                activeVoiceIndex={activeVoiceIndex}
                onActiveVoiceChange={setActiveVoiceIndex}
                mode={mode}
                onModeChange={setMode}
              floatAnchor={floatAnchor}
              onFloatAnchorChange={setFloatAnchor}
              />
            </div>
            <div className="abc-sheet-generator__col">
              <ScoreCanvas
                tune={tune}
                settings={settings}
                activeNoteId={activeNoteId}
                playing={playing}
                bpm={bpm}
                loop={loop}
                playbackProgress={playbackProgress}
                currentBeat={currentBeat}
                timbreIndex={timbreIndex}
                masterVolume={masterVolume}
                voiceVolumes={voiceVolumes}
                voiceMutes={voiceMutes}
                voiceSolos={voiceSolos}
                metronomeOn={metronomeOn}
                onBpmChange={handleBpmChange}
                onLoopChange={setLoop}
                onTogglePlay={handleTogglePlay}
                onPreviewNotes={handlePreviewNotes}
                onTimbreChange={setTimbreIndex}
                onMasterVolumeChange={setMasterVolume}
                onVoiceVolumeChange={(vIdx, v) => setVoiceVolumes((prev) => {
                  const copy = [...prev];
                  copy[vIdx] = v;
                  return copy;
                })}
                onVoiceMuteChange={(vIdx, v) => setVoiceMutes((prev) => {
                  const copy = [...prev];
                  copy[vIdx] = v;
                  return copy;
                })}
                onVoiceSoloChange={(vIdx, v) => setVoiceSolos((prev) => {
                  const copy = [...prev];
                  copy[vIdx] = v;
                  return copy;
                })}
                onMetronomeChange={setMetronomeOn}
                onSeekBeat={() => { void 0; }}
              onNoteClick={(info) => setFloatAnchor({ x: info.clientX, y: info.clientY })}
              onContextMenu={(info) => setCtxMenu(info)}
              />
            </div>
          </div>
        )}

        {/* Code 模式：默认左右分栏 + RenderSettings */}
        {mode === "code" && (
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
                onShare={handleShare}
                activeVoiceIndex={activeVoiceIndex}
                onActiveVoiceChange={setActiveVoiceIndex}
                mode={mode}
                onModeChange={setMode}
              floatAnchor={floatAnchor}
              onFloatAnchorChange={setFloatAnchor}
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
                playbackProgress={playbackProgress}
                currentBeat={currentBeat}
                timbreIndex={timbreIndex}
                masterVolume={masterVolume}
                voiceVolumes={voiceVolumes}
                voiceMutes={voiceMutes}
                voiceSolos={voiceSolos}
                metronomeOn={metronomeOn}
                onBpmChange={handleBpmChange}
                onLoopChange={setLoop}
                onTogglePlay={handleTogglePlay}
                onPreviewNotes={handlePreviewNotes}
                onTimbreChange={setTimbreIndex}
                onMasterVolumeChange={setMasterVolume}
                onVoiceVolumeChange={(vIdx, v) => setVoiceVolumes((prev) => {
                  const copy = [...prev];
                  copy[vIdx] = v;
                  return copy;
                })}
                onVoiceMuteChange={(vIdx, v) => setVoiceMutes((prev) => {
                  const copy = [...prev];
                  copy[vIdx] = v;
                  return copy;
                })}
                onVoiceSoloChange={(vIdx, v) => setVoiceSolos((prev) => {
                  const copy = [...prev];
                  copy[vIdx] = v;
                  return copy;
                })}
                onMetronomeChange={setMetronomeOn}
                onSeekBeat={() => { void 0; }}
              onNoteClick={(info) => setFloatAnchor({ x: info.clientX, y: info.clientY })}
              onContextMenu={(info) => setCtxMenu(info)}
              />
            </div>
          </div>
        )}
      </Content>
    </Layout>

    {/* 右键菜单（global fixed overlay） */}
    <CanvasContextMenu
      state={ctxMenu}
      tune={tune}
      onClose={() => setCtxMenu(null)}
    />
  </>
  );
};

export default AbcSheetGenerator;
