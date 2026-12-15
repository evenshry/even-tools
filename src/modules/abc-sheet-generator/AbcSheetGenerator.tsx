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
import type { RenderSettings, ScoreCursor, SelectedNote, Tune } from "@/modules/abc-sheet-generator/types";
import ElementPropertiesPanel from "@/modules/abc-sheet-generator/components/ElementPropertiesPanel";
import { locateById, moveSelection } from "@/modules/abc-sheet-generator/utils/selectionNav";
import { ScorePlayer, TIMBRES, type PlayHandlers, type PlayOpts } from "@/modules/abc-sheet-generator/utils/playback";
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
  /** 谱面点击锚点：工具窗口跟过去的同时，插入位置也要跟过去 */
  const [scoreCursor, setScoreCursor] = useState<ScoreCursor | null>(null);
  const cursorSeqRef = useRef(0);
  const [ctxMenu, setCtxMenu] = useState<CanvasContextMenuState | null>(null);
  /** 当前选中的音符：左键点谱面置位，属性面板/方向键共用 */
  const [selected, setSelected] = useState<SelectedNote | null>(null);
  const [propsPanelOpen, setPropsPanelOpen] = useState(true);

  const playerRef = useRef<ScorePlayer | null>(null);
  const bpmRef = useRef(bpm);
  const loopRef = useRef(loop);
  const timbreRef = useRef(timbreIndex);
  const voiceVolumesRef = useRef(voiceVolumes);
  const voiceSolosRef = useRef(voiceSolos);
  const voiceMutesRef = useRef(voiceMutes);
  const metronomeOnRef = useRef(metronomeOn);
  const tuneRef = useRef(tune);
  /** 最近一次播放的 {tune, opts, handlers}，seek / 参数变化重播时复用 */
  const lastPlayRef = useRef<{ tune: Tune; opts: PlayOpts; handlers: PlayHandlers } | null>(null);
  /** 播放刚启动时跳过一次“参数变化重播”effect */
  const skipRestartRef = useRef(false);
  /** URL 分享恢复完成标记（优先级高于草稿弹窗） */
  const shareRestoredRef = useRef(false);
  /** 挂载时的 abcText（草稿与挂载内容相同则不弹恢复框） */
  const mountAbcRef = useRef(abcText);

  // ref 同步（每次 setState 时）
  useEffect(() => { bpmRef.current = bpm; }, [bpm]);
  useEffect(() => { loopRef.current = loop; }, [loop]);
  useEffect(() => { timbreRef.current = timbreIndex; }, [timbreIndex]);
  useEffect(() => { voiceVolumesRef.current = voiceVolumes; }, [voiceVolumes]);
  useEffect(() => { voiceSolosRef.current = voiceSolos; }, [voiceSolos]);
  useEffect(() => { voiceMutesRef.current = voiceMutes; }, [voiceMutes]);
  useEffect(() => { metronomeOnRef.current = metronomeOn; }, [metronomeOn]);
  useEffect(() => { tuneRef.current = tune; }, [tune]);

  // 属性修改会触发 UPDATE_TUNE → roundtrip 重排 note id。
  // 选中态以 id 为主键，id 还在就按最新位置刷新三元组；被删/被替换则清空。
  useEffect(() => {
    setSelected((prev) => (prev ? locateById(tune, prev.noteId) : null));
  }, [tune]);

  // 声部数量变化时，自动初始化音量数组（tune 切模板时）
  useEffect(() => {
    const n = tune.voices.length;
    if (voiceVolumes.length !== n) setVoiceVolumes(Array(n).fill(1));
    if (voiceMutes.length !== n) setVoiceMutes(Array(n).fill(false));
    if (voiceSolos.length !== n) setVoiceSolos(Array(n).fill(false));
  }, [tune.voices.length]);

  // master volume 实时传 player（不需要重播）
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

  const getPlayer = useCallback(() => {
    if (!playerRef.current) playerRef.current = new ScorePlayer();
    return playerRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    playerRef.current?.stop();
    setPlaying(false);
    setActiveNoteId(null);
    lastPlayRef.current = null;
  }, []);

  const handleShare = useCallback(() => {
    const url = buildShareUrl(abcText);
    if (url.length > 8000) {
      message.warning("曲谱内容较长，分享链接可能被部分聊天工具截断；建议改用「下载 .abc」分享文件", 4);
    }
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

  // —— 方向键导航选中音符（仅可视化模式 + 有选中 + 焦点不在输入框）——
  useEffect(() => {
    if (!selected || mode !== "inline") return;
    const onKey = (e: KeyboardEvent) => {
      const dir =
        e.key === "ArrowLeft" ? "left" :
        e.key === "ArrowRight" ? "right" :
        e.key === "ArrowUp" ? "up" :
        e.key === "ArrowDown" ? "down" : null;
      if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
      const next = moveSelection(tuneRef.current, selected, dir);
      if (next) {
        e.preventDefault();
        setSelected(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, mode]);

  // —— localStorage 草稿 ——
  const { hasDraft, draft, timeAgo, recover, discard } = useDraftStorage(
    abcText,
    templateId,
    useCallback((text) => {
      // 恢复的一定是「用户改过的文本」，不是重新加载模板原文。
      // 草稿里的 templateId 只标记来源；拿它去 loadTemplate 会把编辑内容整个丢掉。
      stopPlayback();
      updateAbc(text);
    }, [stopPlayback, updateAbc]),
  );

  // —— 启动时：URL hash 优先恢复曲谱（优先级高于草稿；先于草稿 effect 声明）——
  useEffect(() => {
    const shared = readShareUrl();
    if (shared != null) {
      shareRestoredRef.current = true;
      stopPlayback();
      updateAbc(shared);
      clearShareParam();
      message.success("已从分享链接恢复曲谱");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 启动时弹恢复 Modal（只第一次；分享恢复过、或草稿与挂载内容相同时不弹）
  useEffect(() => {
    if (shareRestoredRef.current) return;
    if (hasDraft && draft) {
      if (draft.abcText === mountAbcRef.current) {
        // 草稿就是当前初始内容（例如上次什么都没改），无需打扰用户
        discard();
        return;
      }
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

  useEffect(() => {
    setBpm(tune.tempo);
    bpmRef.current = tune.tempo;
  }, [tune.tempo]);

  useEffect(() => {
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, []);

  /** 用当前 UI 状态构造播放参数（可带起始 beat） */
  const buildPlayOpts = useCallback((startBeat: number | null): PlayOpts => {
    const t = tuneRef.current;
    return {
      bpm: bpmRef.current,
      timbre: TIMBRES[timbreRef.current] ?? TIMBRES[0],
      voiceVolumes: voiceVolumesRef.current,
      voiceSolos: voiceSolosRef.current,
      voiceMutes: voiceMutesRef.current,
      metronome: metronomeOnRef.current,
      metronomeVolume: 0.2,
      beatsPerMeasure: Math.round(((t.meterNumerator || 4) * 4) / (t.meterDenominator || 4)),
      range: startBeat != null ? { startBeat, endBeat: t.totalQuarters } : null,
    };
  }, []);

  /** 从指定 beat（默认 0）开始播放 */
  const startPlayback = useCallback(
    (startBeat = 0) => {
      const t = tuneRef.current;
      const hasNotes = t.voices.some((v) => v.notes.some((n) => !n.isRest && n.pitches.length > 0));
      if (!hasNotes) {
        message.warning("当前曲谱没有可播放的音符");
        return;
      }
      const player = getPlayer();
      const clampedStart = Math.max(0, Math.min(startBeat, t.totalQuarters));
      const handlers: PlayHandlers = {
        onTick: (id) => setActiveNoteId(id),
        onProgress: (progress, beat) => {
          setPlaybackProgress(progress);
          setCurrentBeat(Math.round(beat * 10) / 10);
        },
        onEnd: () => {
          if (loopRef.current) {
            const last = lastPlayRef.current;
            if (last) player.play(last.tune, last.opts, last.handlers);
          } else {
            setPlaying(false);
            setActiveNoteId(null);
          }
        },
      };
      lastPlayRef.current = { tune: t, opts: buildPlayOpts(null), handlers };
      skipRestartRef.current = true;
      setPlaying(true);
      player.play(t, buildPlayOpts(clampedStart > 0 ? clampedStart : null), handlers);
    },
    [buildPlayOpts, getPlayer],
  );

  /** seek：播放中 → 从新位置继续；未播放 → 从该位置开始播放 */
  const handleSeekBeat = useCallback(
    (beat: number) => {
      const player = playerRef.current;
      const t = tuneRef.current;
      const clamped = Math.max(0, Math.min(beat, t.totalQuarters));
      if (player && player.isPlaying() && lastPlayRef.current) {
        const last = lastPlayRef.current;
        lastPlayRef.current = { tune: t, opts: buildPlayOpts(null), handlers: last.handlers };
        player.play(t, buildPlayOpts(clamped), last.handlers);
      } else {
        startPlayback(clamped);
      }
    },
    [buildPlayOpts, startPlayback],
  );

  // —— 播放中修改 BPM / 音色 / 声部音量 / Mute / Solo / 节拍器 → 400ms 防抖后从当前位置重播生效 ——
  useEffect(() => {
    if (!playing) return;
    if (skipRestartRef.current) {
      skipRestartRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const player = playerRef.current;
      if (!player || !player.isPlaying() || !lastPlayRef.current) return;
      const { beat } = player.getProgress();
      const t = tuneRef.current;
      const clamped = Math.max(0, Math.min(beat, t.totalQuarters));
      const last = lastPlayRef.current;
      lastPlayRef.current = { tune: t, opts: buildPlayOpts(null), handlers: last.handlers };
      player.play(t, buildPlayOpts(clamped), last.handlers);
    }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm, timbreIndex, voiceVolumes, voiceMutes, voiceSolos, metronomeOn, playing]);

  const handleTogglePlay = () => {
    if (playing) {
      stopPlayback();
      return;
    }
    startPlayback(0);
  };

  const handlePreviewNotes = (midis: number[]) => {
    getPlayer().playPreview(midis);
  };

  const handleTextChange = (value: string) => {
    updateAbc(value);
    if (playing) stopPlayback();
  };

  const handleTemplateChange = (id: string) => {
    const tpl = scoreTemplates.find((t) => t.id === id);
    if (!tpl) return;
    const doLoad = () => {
      stopPlayback();
      loadTemplate(id);
    };
    if (abcText.trim() === tpl.abc.trim()) {
      doLoad();
      return;
    }
    Modal.confirm({
      title: "切换模板？",
      content: "当前曲谱将被模板内容替换，可用 Cmd/Ctrl+Z 撤销。",
      okText: "替换",
      cancelText: "取消",
      onOk: doLoad,
    });
  };

  const handleBpmChange = (value: number) => {
    setBpm(value);
    bpmRef.current = value;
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
    Modal.confirm({
      title: "清空曲谱？",
      content: "当前 ABC 文本将被清空，可用 Cmd/Ctrl+Z 撤销。",
      okText: "清空",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: () => {
        stopPlayback();
        updateAbc("");
      },
    });
  };

  const editorPanelProps = {
    value: abcText,
    tune,
    templateId,
    templates: scoreTemplates,
    onChange: handleTextChange,
    onTemplateChange: handleTemplateChange,
    onImport: handleImportFile,
    onDownload: handleDownloadAbc,
    onCopy: handleCopyAbc,
    onClear: handleClear,
    onShare: handleShare,
    onPreviewNotes: handlePreviewNotes,
    activeVoiceIndex,
    onActiveVoiceChange: setActiveVoiceIndex,
    mode,
    onModeChange: setMode,
    floatAnchor,
    onFloatAnchorChange: setFloatAnchor,
    scoreCursor,
  };

  const canvasProps = {
    tune,
    settings,
    activeNoteId,
    selectedNoteId: mode === "inline" ? (selected?.noteId ?? null) : null,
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
    onBpmChange: handleBpmChange,
    onLoopChange: setLoop,
    onTogglePlay: handleTogglePlay,
    onPreviewNotes: handlePreviewNotes,
    onTimbreChange: setTimbreIndex,
    onMasterVolumeChange: setMasterVolume,
    onVoiceVolumeChange: (vIdx: number, v: number) =>
      setVoiceVolumes((prev) => {
        const copy = [...prev];
        copy[vIdx] = v;
        return copy;
      }),
    onVoiceMuteChange: (vIdx: number, v: boolean) =>
      setVoiceMutes((prev) => {
        const copy = [...prev];
        copy[vIdx] = v;
        return copy;
      }),
    onVoiceSoloChange: (vIdx: number, v: boolean) =>
      setVoiceSolos((prev) => {
        const copy = [...prev];
        copy[vIdx] = v;
        return copy;
      }),
    onMetronomeChange: setMetronomeOn,
    onSeekBeat: handleSeekBeat,
    onNoteClick: (info: {
      noteId: number;
      measureIndex: number;
      voiceIndex: number;
      clientX: number;
      clientY: number;
    }) => {
      setFloatAnchor({ x: info.clientX, y: info.clientY });
      setActiveVoiceIndex(info.voiceIndex);
      // 点音符 → 置为选中（属性面板随后显示）；点空白 → 清空选中。
      if (info.noteId > 0) {
        const measure = tuneRef.current.voices[info.voiceIndex]?.measures[info.measureIndex];
        const idx = measure ? measure.notes.findIndex((n) => n.id === info.noteId) : -1;
        if (idx >= 0) {
          setSelected({ noteId: info.noteId, voiceIndex: info.voiceIndex, measureIndex: info.measureIndex, noteIndex: idx });
          setPropsPanelOpen(true);
        }
      } else {
        setSelected(null);
      }
      // 点音符 → 插到它后面；点空白 → 插到该小节末尾。
      // 旧实现只挪工具窗口，noteId/measureIndex/voiceIndex 全丢，插入永远落末尾。
      const measure = tuneRef.current.voices[info.voiceIndex]?.measures[info.measureIndex];
      const noteIndex =
        info.noteId > 0 && measure
          ? Math.max(0, measure.notes.findIndex((n) => n.id === info.noteId)) + 1
          : (measure?.notes.length ?? 0);
      setScoreCursor({
        voiceIndex: info.voiceIndex,
        measureIndex: info.measureIndex,
        noteId: info.noteId,
        noteIndex,
        seq: ++cursorSeqRef.current,
      });
    },
    onContextMenu: (info: CanvasContextMenuState) => setCtxMenu(info),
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
          <>
            <div className="abc-sheet-generator__grid abc-sheet-generator__grid--full">
              <AbcEditorPanel {...editorPanelProps} />
              <ScoreCanvas {...canvasProps} />
            </div>
            {selected && propsPanelOpen && (
              <ElementPropertiesPanel
                tune={tune}
                selected={selected}
                onSelect={setSelected}
                onClose={() => setPropsPanelOpen(false)}
              />
            )}
            {selected && !propsPanelOpen && (
              <button
                className="abc-element-props__reopen"
                onClick={() => setPropsPanelOpen(true)}
              >
                ⚙ 元素属性
              </button>
            )}
          </>
        )}

        {/* Timeline 模式：Timeline 三栏在上 + Canvas 预览在下（整行全宽） */}
        {mode === "timeline" && (
          <div className="abc-sheet-generator__stack">
            <AbcEditorPanel {...editorPanelProps} />
            <ScoreCanvas {...canvasProps} />
          </div>
        )}

        {/* Code 模式：默认左右分栏 + RenderSettings */}
        {mode === "code" && (
          <div className="abc-sheet-generator__grid">
            <div className="abc-sheet-generator__col">
              <AbcEditorPanel {...editorPanelProps} />
              <RenderSettingsPanel settings={settings} onChange={setSettings} />
            </div>
            <div className="abc-sheet-generator__col">
              <ScoreCanvas {...canvasProps} />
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
