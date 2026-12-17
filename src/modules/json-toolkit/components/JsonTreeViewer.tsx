import { useMemo, useState, useEffect, useLayoutEffect, useRef } from "react";
import { Tree, Input, Tag, Typography, Empty, Tooltip, message, Button, Space, Popover } from "antd";
import {
  CopyOutlined,
  SearchOutlined,
  TagOutlined,
  NumberOutlined,
  NodeIndexOutlined,
  UpOutlined,
  DownOutlined,
  CloseCircleOutlined,
  BulbOutlined,
  SettingOutlined,
  ColumnHeightOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
} from "@ant-design/icons";
import type { JsonToolkitTypes } from "../data/interface";
import { buildTree } from "../utils/jsonUtils";
import { useThemeStore } from "@/store/useThemeStore";
import { semanticColors } from "@/styles/themeColors";

const { Text } = Typography;

interface JsonTreeViewerProps {
  data: unknown;
  onPathClick?: (path: string, value: unknown) => void;
  pathErrors?: Record<string, JsonToolkitTypes.JsonDiagnosticError[]>;
  errorNodes?: JsonToolkitTypes.JsonErrorMap;
  nodeOffsets?: Record<string, number>;
}

// 各类型的值文本颜色
const typeValueColor: Record<string, string> = {
  object: "#9244ff",
  array: "#37d3d3",
  string: "#4dc41b",
  number: "#f68e1f",
  boolean: "#eb2f96",
  null: "#8c8c8c",
  undefined: "#bfbfbf",
};

// 类型标签使用的 antd Tag 颜色
const typeTagColor: Record<string, string> = {
  object: "purple",
  array: "cyan",
  string: "green",
  number: "orange",
  boolean: "magenta",
  null: "default",
  undefined: "default",
};

type AntdTreeNode = {
  key: string;
  title: React.ReactNode;
  path?: string;
  children?: AntdTreeNode[];
};

// 模块级缓存：跨组件重挂载保留滚动与展开状态
// 场景：切换浏览器 Tab 回来 / 热更新后，虚拟列表 scrollTop 归零、展开状态重置
const cachedViewState: { scrollTop: number; expandedKeys: string[] | null } = {
  scrollTop: 0,
  expandedKeys: null,
};

interface DisplayOptions {
  showType: boolean;
  showIndex: boolean;
  showPath: boolean;
  showCount: boolean;
  currentMatchKey: string | null; // 当前高亮匹配节点 key
}

// 判断节点是否为数组下标项（keyName 为纯数字字符串）
const isArrayItem = (node: JsonToolkitTypes.TreeNode) => /^\d+$/.test(node.keyName);

// 渲染节点的值部分（按类型上色）
const renderValueText = (node: JsonToolkitTypes.TreeNode, showCount: boolean) => {
  let text = node.valueText;
  if (!showCount && (node.type === "object" || node.type === "array")) {
    text = stripCountFromValueText(text);
  }
  const color = typeValueColor[node.type];
  return <span style={{ color, fontFamily: '"Monaco","Menlo","Consolas",monospace', fontSize: 12 }}>{text}</span>;
};

// 判断节点是否匹配关键字
const nodeMatches = (node: JsonToolkitTypes.TreeNode, lowerKeyword: string) => {
  return (
    node.keyName.toLowerCase().includes(lowerKeyword) ||
    node.valueText.toLowerCase().includes(lowerKeyword) ||
    node.path.toLowerCase().includes(lowerKeyword)
  );
};

// 将业务树节点转为 antd Tree 所需结构
const convertNode = (
  node: JsonToolkitTypes.TreeNode,
  keyword: string,
  opts: DisplayOptions,
  handleCopyPath: (e: React.MouseEvent, path: string) => void,
  pathErrors: Record<string, JsonToolkitTypes.JsonDiagnosticError[]>,
  mode: 'light' | 'dark',
  isRoot = false,
): AntdTreeNode => {
  const lowerKeyword = keyword.toLowerCase();
  const matchesKeyword = !keyword || nodeMatches(node, lowerKeyword);
  const isCurrentMatch = opts.currentMatchKey === node.uid;

  const typeTag = opts.showType ? (
    <Tag color={typeTagColor[node.type]} style={{ marginInlineEnd: 4, fontSize: 11, lineHeight: "18px" }}>
      {node.type}
    </Tag>
  ) : null;

  const indexTag =
    opts.showIndex && isArrayItem(node) ? (
      <Tag color="blue" style={{ marginInlineEnd: 4, fontSize: 11, lineHeight: "18px" }}>
        #{node.keyName}
      </Tag>
    ) : null;

  const pathTag = opts.showPath ? (
    <Tooltip title="点击复制路径">
      <Tag
        className="json-tree-viewer__path-tag"
        onClick={(e) => handleCopyPath(e, node.path)}
        style={{ marginInlineEnd: 0, fontSize: 11, cursor: "pointer", lineHeight: "18px" }}
      >
        {node.path}
        <CopyOutlined style={{ marginInlineStart: 4 }} />
      </Tag>
    </Tooltip>
  ) : null;

  let keyPart: React.ReactNode = null;
  if (!isRoot) {
    if (isArrayItem(node)) {
      keyPart = null;
    } else {
      keyPart = (
        <span
          className="json-tree-viewer__key"
          style={{ color: semanticColors.info[mode], fontFamily: '"Monaco","Menlo","Consolas",monospace', fontSize: 12, fontWeight: 500 }}
        >
          {node.keyName}
        </span>
      );
    }
  }

  // 错误节点单独渲染
  if (node.isError) {
    const individualErrors = node.errors || [];
    const hasMultiple = individualErrors.length > 1;
    const count = individualErrors.length;

    // 构建 hover 详情（每个错误单独列出）
    const detailContent = (
      <div style={{ maxWidth: 360 }}>
        {hasMultiple && (
          <div style={{ color: semanticColors.error[mode], fontWeight: 500, marginBottom: 6 }}>
            <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />共 {count} 处问题
          </div>
        )}
        {individualErrors.length > 0 ? (
          individualErrors.map((e, i) => (
            <div
              key={i}
              style={{
                padding: "4px 0",
                borderBottom: i < individualErrors.length - 1 ? "1px solid #303030" : "none",
              }}
            >
              <div style={{ color: semanticColors.error2[mode], fontSize: 12, fontWeight: 500 }}>
                <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />
                {e.message}
              </div>
              <div style={{ color: semanticColors.warning[mode], fontSize: 12, marginTop: 2 }}>
                <BulbOutlined style={{ marginInlineEnd: 4 }} />
                {e.suggestion}
              </div>
              <div style={{ color: semanticColors.gray8c[mode], fontSize: 11, marginTop: 2 }}>
                第 {e.line} 行，第 {e.column} 列
              </div>
            </div>
          ))
        ) : (
          <>
            <div style={{ color: semanticColors.error2[mode], fontSize: 12, fontWeight: 500 }}>
              <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />
              {node.errorMessage}
            </div>
            {node.errorSuggestion && (
              <div style={{ color: semanticColors.warning[mode], fontSize: 12, marginTop: 2 }}>
                <BulbOutlined style={{ marginInlineEnd: 4 }} />
                {node.errorSuggestion}
              </div>
            )}
          </>
        )}
      </div>
    );

    // 补全建议的 hover 内容
    const allSuggestions =
      individualErrors.length > 0
        ? individualErrors.map((e) => e.suggestion).filter(Boolean)
        : node.errorSuggestion
          ? [node.errorSuggestion]
          : [];

    const suggestionContent =
      allSuggestions.length > 0 ? (
        <div style={{ maxWidth: 320 }}>
          <div style={{ color: semanticColors.warning[mode], fontWeight: 500, marginBottom: 4 }}>
            <BulbOutlined style={{ marginInlineEnd: 4 }} />
            修复建议
          </div>
          {allSuggestions.map((s, i) => (
            <div key={i} style={{ color: "#fff", fontSize: 12, marginTop: 2 }}>
              {i + 1}. {s}
            </div>
          ))}
        </div>
      ) : null;

    return {
      key: node.uid,
      title: (
        <span className={`json-tree-viewer__node json-tree-viewer__node--error ${matchesKeyword ? "" : "is-dim"}`}>
          <span className="json-tree-viewer__main">
            {!isRoot && keyPart !== null && (
              <>
                {keyPart}
                <span className="json-tree-viewer__colon" style={{ marginInlineEnd: 6, color: semanticColors.gray8c[mode] }}>
                  :
                </span>
              </>
            )}
            {/* 显示原始值（从源文本提取，可能包含原始错误格式）*/}
            {node.errorOriginalValue && <span className="json-tree-viewer__error-original-value">{node.errorOriginalValue}</span>}
            {/* 错误消息（hover 展示详情） */}
            <Tooltip title={detailContent}>
              <span className="json-tree-viewer__error-box">
                <span className="json-tree-viewer__error-msg">
                  <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />
                  {node.errorMessage}
                </span>
              </span>
            </Tooltip>
            {/* 修复建议（hover 查看所有补全建议） */}
            {suggestionContent && (
              <Tooltip title={suggestionContent}>
                <span className="json-tree-viewer__error-suggest-tag">
                  <BulbOutlined style={{ marginInlineEnd: 4 }} />
                  补全
                </span>
              </Tooltip>
            )}
          </span>
        </span>
      ),
      path: node.path,
    };
  }

  const nodeErrors = pathErrors[node.path];
  const errorInline =
    nodeErrors && nodeErrors.length > 0 ? (
      <span className="json-tree-viewer__error-inline">
        {(() => {
          const hasMultiple = nodeErrors.length > 1;
          const primaryErr = nodeErrors[0];
          const count = nodeErrors.length;
          const summary = hasMultiple ? `${primaryErr.message} 等 ${count} 处问题` : primaryErr.message;

          // 构建 hover 详情
          const detailContent = (
            <div style={{ maxWidth: 360 }}>
              {hasMultiple && (
                <div style={{ color: semanticColors.error[mode], fontWeight: 500, marginBottom: 6 }}>
                  <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />共 {count} 处问题
                </div>
              )}
              {nodeErrors.map((e, i) => (
                <div
                  key={i}
                  style={{
                    padding: "4px 0",
                    borderBottom: i < nodeErrors.length - 1 ? "1px solid #303030" : "none",
                  }}
                >
                  <div style={{ color: semanticColors.error2[mode], fontSize: 12, fontWeight: 500 }}>
                    <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />
                    {e.message}
                  </div>
                  <div style={{ color: semanticColors.warning[mode], fontSize: 12, marginTop: 2 }}>
                    <BulbOutlined style={{ marginInlineEnd: 4 }} />
                    {e.suggestion}
                  </div>
                  <div style={{ color: semanticColors.gray8c[mode], fontSize: 11, marginTop: 2 }}>
                    第 {e.line} 行，第 {e.column} 列
                  </div>
                </div>
              ))}
            </div>
          );

          // 合并修复建议
          const allSuggestions = nodeErrors.map((e) => e.suggestion).filter(Boolean);
          const suggestionContent = (
            <div style={{ maxWidth: 320 }}>
              <div style={{ color: semanticColors.warning[mode], fontWeight: 500, marginBottom: 4 }}>
                <BulbOutlined style={{ marginInlineEnd: 4 }} />
                修复建议
              </div>
              {allSuggestions.map((s, i) => (
                <div key={i} style={{ color: "#fff", fontSize: 12, marginTop: 2 }}>
                  {i + 1}. {s}
                </div>
              ))}
            </div>
          );

          return (
            <>
              <Tooltip title={detailContent}>
                <span className="json-tree-viewer__error-box">
                  <span className="json-tree-viewer__error-msg">
                    <CloseCircleOutlined style={{ marginInlineEnd: 4 }} />
                    {summary}
                  </span>
                </span>
              </Tooltip>
              <Tooltip title={suggestionContent}>
                <span className="json-tree-viewer__error-suggest-tag">
                  <BulbOutlined style={{ marginInlineEnd: 4 }} />
                  补全
                </span>
              </Tooltip>
            </>
          );
        })()}
      </span>
    ) : null;

  const title = (
    <span className={`json-tree-viewer__node ${matchesKeyword ? "" : "is-dim"} ${isCurrentMatch ? "is-current-match" : ""}`}>
      <span className="json-tree-viewer__main">
        {indexTag}
        {keyPart}
        {!isRoot && keyPart !== null && (
          <span className="json-tree-viewer__colon" style={{ marginInlineEnd: 6, color: semanticColors.gray8c[mode] }}>
            :
          </span>
        )}
        {renderValueText(node, opts.showCount)}
        {errorInline}
      </span>
      <span className="json-tree-viewer__meta">
        {typeTag}
        {pathTag}
      </span>
    </span>
  );

  return {
    key: node.uid,
    title,
    path: node.path,
    children: node.children?.map((c) => convertNode(c, keyword, opts, handleCopyPath, pathErrors, mode)),
  };
};

// 收集所有可展开节点的 key（与 antd onExpand 返回的语义保持一致）
const collectAllKeys = (node: JsonToolkitTypes.TreeNode, out: string[] = []): string[] => {
  if (node.expandable) out.push(node.uid);
  if (node.children) {
    node.children.forEach((c) => collectAllKeys(c, out));
  }
  return out;
};

// 获取指定节点 key 的所有祖先节点 key（不含自身），从根到直接父级排列
const getAncestorKeys = (targetKey: string, root: JsonToolkitTypes.TreeNode): string[] => {
  const ancestors: string[] = [];
  if (targetKey === root.uid) return ancestors;
  const walk = (node: JsonToolkitTypes.TreeNode): boolean => {
    if (!node.children) return false;
    for (const child of node.children) {
      if (child.uid === targetKey) {
        ancestors.push(node.uid);
        return true;
      }
      if (walk(child)) {
        ancestors.push(node.uid);
        return true;
      }
    }
    return false;
  };
  walk(root);
  return ancestors.reverse();
};

// 收集所有匹配关键字的节点 key
const collectMatchKeys = (node: JsonToolkitTypes.TreeNode, lowerKeyword: string, out: string[] = []): string[] => {
  if (nodeMatches(node, lowerKeyword)) {
    out.push(node.uid);
  }
  if (node.children) {
    node.children.forEach((c) => collectMatchKeys(c, lowerKeyword, out));
  }
  return out;
};

// 构建 key -> 层级、层级 -> 可展开节点 key 的索引，避免每次渲染都遍历整棵树
const buildTreeIndex = (root: JsonToolkitTypes.TreeNode) => {
  const depthOf = new Map<string, number>();
  const keysByDepth = new Map<number, string[]>();
  const walk = (node: JsonToolkitTypes.TreeNode) => {
    depthOf.set(node.uid, node.depth);
    if (node.expandable) {
      const keys = keysByDepth.get(node.depth);
      if (keys) keys.push(node.uid);
      else keysByDepth.set(node.depth, [node.uid]);
    }
    node.children?.forEach(walk);
  };
  walk(root);
  return { depthOf, keysByDepth };
};

// 从 valueText 中提取不含计数的文本（如 "{} (3 项)" → "{}"）
const stripCountFromValueText = (valueText: string): string => {
  return valueText.replace(/\s*\(\d+[^\)]*\)/, "").trim();
};

const JsonTreeViewer = ({ data, onPathClick, pathErrors = {}, errorNodes, nodeOffsets }: JsonTreeViewerProps) => {
  const mode = useThemeStore((s) => s.mode);
  const [search, setSearch] = useState("");
  const [showType, setShowType] = useState(true);
  const [showIndex, setShowIndex] = useState(true);
  const [showPath, setShowPath] = useState(false);
  const [showCount, setShowCount] = useState(true);
  const [expandedKeys, setExpandedKeys] = useState<string[]>(cachedViewState.expandedKeys ?? []);
  const [treeHeight, setTreeHeight] = useState(() => window.innerHeight - 240);
  const [matchIndex, setMatchIndex] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 标记需要滚动的目标节点 + 待展开的祖先 key
  const [pendingScroll, setPendingScroll] = useState<{
    key: string;
    ancestors: string[];
  } | null>(null);
  const treeRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // 响应窗口 resize
  useLayoutEffect(() => {
    const onResize = () => setTreeHeight(window.innerHeight - 240);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // 高度变化后虚拟列表会重算布局，下一帧恢复滚动位置
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const holder = containerRef.current?.querySelector(".ant-tree-list-holder") as HTMLElement | null;
      if (holder) holder.scrollTop = cachedViewState.scrollTop;
    });
    return () => cancelAnimationFrame(raf);
  }, [treeHeight]);

  // 滚动位置恢复：事件委托（capture 阶段）监听容器内所有滚动，
  // 即使虚拟列表 DOM 被重建也能持续缓存；挂载、页面重新可见、窗口聚焦、高度变化时恢复
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const getHolder = () => container.querySelector(".ant-tree-list-holder") as HTMLElement | null;
    const onScroll = () => {
      const holder = getHolder();
      if (holder) cachedViewState.scrollTop = holder.scrollTop;
    };
    const restore = () => {
      const holder = getHolder();
      if (holder) holder.scrollTop = cachedViewState.scrollTop;
    };
    // 延迟二次恢复：兜底虚拟列表在恢复可见后异步重算导致的复位
    const restoreLater = () => {
      restore();
      setTimeout(restore, 120);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") restoreLater();
    };
    const onFocus = () => restoreLater();

    container.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    restore();
    return () => {
      container.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const handleCopyPath = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(path);
    message.success(`已复制路径：${path}`);
    onPathClick?.(path, undefined);
  };

  const root = useMemo(() => {
    if (data === undefined) return null;
    return buildTree(data, errorNodes, nodeOffsets);
  }, [data, errorNodes, nodeOffsets]);

  // 计算匹配列表
  const matchKeys = useMemo(() => {
    if (!root || !search.trim()) return [];
    return collectMatchKeys(root, search.trim().toLowerCase());
  }, [root, search]);

  // search 变化时重置 matchIndex
  useEffect(() => {
    setMatchIndex(0);
  }, [search]);

  // 当前高亮的匹配节点 key
  const currentMatchKey = matchKeys.length > 0 ? matchKeys[matchIndex] : null;

  // 树索引：key -> 层级 / 层级 -> 可展开节点，避免渲染时反复遍历
  const { depthOf, keysByDepth } = useMemo(() => {
    if (!root) return { depthOf: new Map<string, number>(), keysByDepth: new Map<number, string[]>() };
    return buildTreeIndex(root);
  }, [root]);

  // 计算树的有效深度层级（只统计有可展开节点的层级）
  const effectiveDepths = useMemo(
    () => Array.from(keysByDepth.keys()).sort((a, b) => a - b),
    [keysByDepth],
  );

  const treeData = useMemo(() => {
    if (!root) return [];
    return [convertNode(root, search, { showType, showIndex, showPath, showCount, currentMatchKey }, handleCopyPath, pathErrors, mode, true)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, search, showType, showIndex, showPath, showCount, currentMatchKey, pathErrors, mode]);

  // 首次载入时全展开（有缓存则恢复缓存的展开状态）；后续编辑仅保留仍然存在的节点，避免用户收起的节点被反复展开
  const allKeys = useMemo(() => (root ? collectAllKeys(root) : []), [root]);
  const hasInitializedExpansion = useRef(false);
  useEffect(() => {
    if (!root) {
      setExpandedKeys([]);
      hasInitializedExpansion.current = false;
      return;
    }
    if (!hasInitializedExpansion.current) {
      hasInitializedExpansion.current = true;
      if (cachedViewState.expandedKeys !== null) {
        // 恢复缓存的展开状态（过滤已不存在的节点；空缓存表示用户主动全收起）
        const available = new Set(allKeys);
        setExpandedKeys(cachedViewState.expandedKeys.filter((key) => available.has(key)));
      } else {
        setExpandedKeys(allKeys);
      }
      return;
    }
    const available = new Set(allKeys);
    setExpandedKeys((prev) => prev.filter((key) => available.has(key)));
  }, [root, allKeys]);

  // 展开状态变化时写入缓存
  useEffect(() => {
    if (hasInitializedExpansion.current) {
      cachedViewState.expandedKeys = expandedKeys;
    }
  }, [expandedKeys]);

  // 触发定位：先收集需要展开的祖先，再请求滚动
  useEffect(() => {
    if (!currentMatchKey) return;
    if (matchKeys.length < 2) return; // 只有一项无需滚动定位
    if (!root) return;

    const ancestorKeys = getAncestorKeys(currentMatchKey, root);
    const expandedSet = new Set(expandedKeys);
    const toExpand = ancestorKeys.filter((k) => !expandedSet.has(k));
    if (toExpand.length > 0) {
      setExpandedKeys((prev) => Array.from(new Set([...prev, ...toExpand])));
    }
    // 始终设置 pendingScroll，让下面的 effect 在 expandedKeys 提交后再滚动
    setPendingScroll({ key: currentMatchKey, ancestors: ancestorKeys });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMatchKey, matchKeys.length]);

  // 真正执行滚动：等 expandedKeys 完成 commit、DOM 全部展开后再滚动
  useEffect(() => {
    if (!pendingScroll) return;
    const { key, ancestors } = pendingScroll;
    // 确保目标节点的所有祖先都已展开
    const expandedSet = new Set(expandedKeys);
    const allReady = ancestors.every((k) => expandedSet.has(k));
    if (!allReady) return; // 等待下一轮 expandedKeys 更新

    // 清除 pendingScroll
    setPendingScroll(null);

    // 多帧延迟：等虚拟列表、布局、滚动条全部稳定
    const scroll = () => {
      if (treeRef.current?.scrollTo) {
        try {
          treeRef.current.scrollTo({ key, align: "top" });
          return;
        } catch {
          // fallback to DOM query
        }
      }
      const holders = document.querySelectorAll(".ant-tree-list-holder");
      holders.forEach((holderEl) => {
        const holder = holderEl as HTMLElement;
        const target = holder.querySelector(
          `[data-key="${CSS.escape(key)}"]`,
        ) as HTMLElement | null;
        if (target) {
          holder.scrollTop = target.offsetTop;
        }
      });
    };

    // 3 帧 rAF + 一次 setTimeout 兜底，应对 antd Tree 内部虚拟列表的异步渲染
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          scroll();
          // 兜底：再次执行滚动，应对 antd Tree 内部的虚拟列表异步渲染
          setTimeout(scroll, 50);
        });
      });
    });
  }, [pendingScroll, expandedKeys]);

  const handlePrev = () => {
    if (matchKeys.length === 0) return;
    setMatchIndex((i) => (i - 1 + matchKeys.length) % matchKeys.length);
  };

  const handleNext = () => {
    if (matchKeys.length === 0) return;
    setMatchIndex((i) => (i + 1) % matchKeys.length);
  };

  // 根据 UI 层级序号获取实际树深度
  const getDepthForLevel = (level: number): number => {
    return effectiveDepths[level - 1] ?? 0;
  };

  const expandedSet = useMemo(() => new Set(expandedKeys), [expandedKeys]);

  // 每个层级是否已全部展开（一次性计算，避免 Popover 内循环里反复遍历）
  const fullyExpandedLevels = useMemo(
    () =>
      effectiveDepths.map((depth) => {
        const keysAtDepth = keysByDepth.get(depth) ?? [];
        return keysAtDepth.length === 0 || keysAtDepth.every((k) => expandedSet.has(k));
      }),
    [effectiveDepths, keysByDepth, expandedSet],
  );

  // 判断指定 UI 层级的所有可展开节点是否全部在 expandedKeys 中
  const isLevelFullyExpanded = (level: number): boolean => fullyExpandedLevels[level - 1] ?? true;

  // 判断所有节点是否全部展开
  const isAllExpanded = useMemo(
    () => allKeys.length === 0 || allKeys.every((k) => expandedSet.has(k)),
    [allKeys, expandedSet],
  );

  // 全展开/全收起 切换
  const handleToggleAll = () => {
    if (!root) return;
    setExpandedKeys(isAllExpanded ? [] : allKeys);
  };

  // 逐层展开/收起 切换（使用有效深度映射）
  const handleToggleLevel = (level: number) => {
    if (!root) return;
    const targetDepth = getDepthForLevel(level);
    if (isLevelFullyExpanded(level)) {
      // 该层已展开：收起该层及所有更深层级
      setExpandedKeys(expandedKeys.filter((key) => (depthOf.get(key) ?? Infinity) < targetDepth));
    } else {
      // 该层未展开：展开该层及所有祖先层级
      const newKeys = new Set(expandedKeys);
      for (const d of effectiveDepths) {
        if (d <= targetDepth) {
          (keysByDepth.get(d) ?? []).forEach((k) => newKeys.add(k));
        }
      }
      setExpandedKeys(Array.from(newKeys));
    }
  };

  if (data === undefined) {
    return <Empty description="尚未载入有效 JSON" image={Empty.PRESENTED_IMAGE_SIMPLE} />;
  }

  return (
    <div className="json-tree-viewer" ref={containerRef}>
      <div className="json-tree-viewer__search-row">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="高亮匹配：键名 / 值 / 路径"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1 }}
          onPressEnter={handleNext}
        />
        {search.trim() && matchKeys.length > 0 && (
          <Space size={4} className="json-tree-viewer__search-nav">
            <Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
              {matchIndex + 1}/{matchKeys.length}
            </Text>
            <Button size="small" icon={<UpOutlined />} onClick={handlePrev} title="上一个" />
            <Button size="small" icon={<DownOutlined />} onClick={handleNext} title="下一个" />
          </Space>
        )}
        {search.trim() && matchKeys.length === 0 && (
          <Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap", marginInlineStart: 8 }}>
            无匹配
          </Text>
        )}
      </div>
      <div className="json-tree-viewer__toolbar">
        <Space size={4} wrap>
          <Button size="small" type={showIndex ? "primary" : "default"} icon={<NumberOutlined />} onClick={() => setShowIndex((v) => !v)}>
            序号
          </Button>
          <Button
            size="small"
            type={showCount ? "primary" : "default"}
            icon={<ColumnHeightOutlined />}
            onClick={() => setShowCount((v) => !v)}
          >
            数量
          </Button>
          <Button size="small" type={showType ? "primary" : "default"} icon={<TagOutlined />} onClick={() => setShowType((v) => !v)}>
            类型
          </Button>
          <Button size="small" type={showPath ? "primary" : "default"} icon={<NodeIndexOutlined />} onClick={() => setShowPath((v) => !v)}>
            路径
          </Button>

          <span className="json-tree-viewer__divider" />

          <Button
            size="small"
            icon={isAllExpanded ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
            type={isAllExpanded ? "primary" : "default"}
            onClick={handleToggleAll}
            title={isAllExpanded ? "收起全部" : "展开全部"}
          >
            {isAllExpanded ? "全收起" : "全展开"}
          </Button>

          {/* 逐层展开/收起控制 */}
          <Popover
            forceRender
            content={
              <div className="json-tree-viewer__level-popover">
                <div className="json-tree-viewer__level-popover-title">
                  <ColumnHeightOutlined /> 层级控制（共 {effectiveDepths.length} 层）
                </div>
                <div className="json-tree-viewer__level-buttons">
                  {effectiveDepths.length === 0 && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      当前无可嵌套的层级
                    </Text>
                  )}
                  {effectiveDepths.map((_, idx) => {
                    const level = idx + 1;
                    const expanded = isLevelFullyExpanded(level);
                    // 第 1 层始终可用；第 N 层只有当前面所有层都展开时才可用
                    const prevAllExpanded =
                      level === 1 || fullyExpandedLevels.slice(0, level - 1).every(Boolean);
                    const disabled = !prevAllExpanded;
                    return (
                      <div key={level} className="json-tree-viewer__level-row">
                        <span className={`json-tree-viewer__level-label ${disabled ? "is-disabled" : ""}`}>第 {level} 层</span>
                        <Button
                          size="small"
                          type={expanded ? "primary" : "default"}
                          icon={expanded ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                          disabled={disabled}
                          onClick={() => handleToggleLevel(level)}
                          title={disabled ? "请先展开上层" : expanded ? `收起第 ${level} 层` : `展开第 ${level} 层`}
                          style={{ minWidth: 72 }}
                        >
                          {expanded ? "收起" : "展开"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            }
            title={null}
            trigger="click"
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
          >
            <Button size="small" icon={<SettingOutlined />}>
              层级
            </Button>
          </Popover>
        </Space>
      </div>
      <Tree
        ref={treeRef}
        virtual
        showLine
        height={treeHeight}
        expandedKeys={expandedKeys}
        onExpand={(keys) => setExpandedKeys(keys as string[])}
        treeData={treeData}
        selectedKeys={currentMatchKey ? [currentMatchKey] : []}
        onSelect={(_keys, info) => {
          const node = info.node as unknown as { path?: string };
          if (node?.path) {
            onPathClick?.(node.path, undefined);
          }
        }}
        className="json-tree-viewer__tree"
      />
    </div>
  );
};

export default JsonTreeViewer;
