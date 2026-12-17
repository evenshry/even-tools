import { useEffect, useMemo, useState } from "react";
import { Card, Segmented, Typography, Alert, Empty, Space, Tag, Input, InputNumber, Switch, Tooltip, Divider, Button, message } from "antd";
import { CopyOutlined, DownloadOutlined } from "@ant-design/icons";
import { Highlight, themes } from "prism-react-renderer";
import {
  jsonToTypes,
  sanitizeTypeName,
  collectTypeWarnings,
  type JsonToTypesOptions,
} from "../utils/jsonToTypes";
import { jsonToZod } from "../utils/jsonToZod";
import { jsonToJsonSchema } from "../utils/jsonToJsonSchema";
import { useThemeStore } from "@/store/useThemeStore";

const { Text } = Typography;

type TargetKind = "ts" | "zod" | "jsonSchema";
type OptionalMode = "auto" | "all" | "none";
type NullHandling = "union" | "strip";
type PropOrderKind = "original" | "alpha" | "requiredFirst";

// 工具栏配置持久化：localStorage 小体量键值，刷新/下次访问保留用户偏好
const CONFIG_KEY = "etools:json-types-generator:config";

interface SavedConfig {
  target?: unknown;
  rootName?: unknown;
  useNamespace?: unknown;
  namespaceName?: unknown;
  rootLevel?: unknown;
  exportTypes?: unknown;
  readonlyProps?: unknown;
  optionalMode?: unknown;
  literalUnions?: unknown;
  nullHandling?: unknown;
  propOrder?: unknown;
  withJsdoc?: unknown;
}

const loadSavedConfig = (): SavedConfig => {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as SavedConfig) : {};
  } catch {
    return {};
  }
};

const savedConfig = loadSavedConfig();

const asBool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
const asStr = (value: unknown, fallback: string): string => (typeof value === "string" ? value : fallback);
const asEnum = <T extends string>(value: unknown, allowed: T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const asLevel = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value) && value >= 1) return Math.min(10, Math.floor(value));
  return 1;
};

interface JsonTypesGeneratorProps {
  data: unknown;
  dataValid: boolean;
}

const JsonTypesGenerator = ({ data, dataValid }: JsonTypesGeneratorProps) => {
  const mode = useThemeStore((s) => s.mode);
  const [target, setTarget] = useState<TargetKind>(() => asEnum(savedConfig.target, ["ts", "zod", "jsonSchema"], "ts"));
  const [rootName, setRootName] = useState(() => asStr(savedConfig.rootName, "RootObject"));
  const [useNamespace, setUseNamespace] = useState(() => asBool(savedConfig.useNamespace, true));
  const [namespaceName, setNamespaceName] = useState(() => asStr(savedConfig.namespaceName, "NS"));
  const [rootLevel, setRootLevel] = useState(() => asLevel(savedConfig.rootLevel));
  const [exportTypes, setExportTypes] = useState(() => asBool(savedConfig.exportTypes, false));
  const [readonlyProps, setReadonlyProps] = useState(() => asBool(savedConfig.readonlyProps, false));
  const [optionalMode, setOptionalMode] = useState<OptionalMode>(() =>
    asEnum(savedConfig.optionalMode, ["auto", "all", "none"], "all")
  );
  const [literalUnions, setLiteralUnions] = useState(() => asBool(savedConfig.literalUnions, false));
  const [nullHandling, setNullHandling] = useState<NullHandling>(() => asEnum(savedConfig.nullHandling, ["union", "strip"], "union"));
  const [propOrder, setPropOrder] = useState<PropOrderKind>(() =>
    asEnum(savedConfig.propOrder, ["original", "alpha", "requiredFirst"], "original")
  );
  const [withJsdoc, setWithJsdoc] = useState(() => asBool(savedConfig.withJsdoc, false));

  // 配置变化时写入 localStorage（隐私模式等异常静默忽略）
  useEffect(() => {
    try {
      localStorage.setItem(
        CONFIG_KEY,
        JSON.stringify({
          target,
          rootName,
          useNamespace,
          namespaceName,
          rootLevel,
          exportTypes,
          readonlyProps,
          optionalMode,
          literalUnions,
          nullHandling,
          propOrder,
          withJsdoc,
        })
      );
    } catch {
      // ignore
    }
  }, [target, rootName, useNamespace, namespaceName, rootLevel, exportTypes, readonlyProps, optionalMode, literalUnions, nullHandling, propOrder, withJsdoc]);

  const isTsTarget = target === "ts";

  const tsOptions: JsonToTypesOptions = useMemo(
    () => ({ rootName, useNamespace, namespaceName, rootLevel, exportTypes, readonlyProps, optionalMode, literalUnions, nullHandling, propOrder, withJsdoc }),
    [rootName, useNamespace, namespaceName, rootLevel, exportTypes, readonlyProps, optionalMode, literalUnions, nullHandling, propOrder, withJsdoc]
  );

  const genOptions = useMemo(
    () => ({ rootName, rootLevel, optionalMode, literalUnions, nullHandling, propOrder }),
    [rootName, rootLevel, optionalMode, literalUnions, nullHandling, propOrder]
  );

  const { result, warning } = useMemo(() => {
    if (!dataValid) {
      return { result: null, warning: "请先输入有效 JSON" };
    }
    try {
      if (target === "zod") return { result: jsonToZod(data, genOptions), warning: undefined };
      if (target === "jsonSchema") return { result: jsonToJsonSchema(data, genOptions), warning: undefined };
      return { result: jsonToTypes(data, tsOptions), warning: undefined };
    } catch (e) {
      return { result: null, warning: (e as Error).message };
    }
  }, [data, dataValid, target, tsOptions, genOptions]);

  // 质量提示：类型冲突、长精度数值（随根层级解包后的数据收集）
  const warnings = useMemo(() => (dataValid ? collectTypeWarnings(data, rootLevel) : []), [data, dataValid, rootLevel]);

  const targetMeta = {
    ts: { tag: "TypeScript", language: "typescript", countLabel: "个类型" },
    zod: { tag: "Zod", language: "typescript", countLabel: "个 Schema" },
    jsonSchema: { tag: "JSON Schema", language: "json", countLabel: "个定义" },
  }[target];

  const count = result ? ("typeCount" in result ? result.typeCount : "schemaCount" in result ? result.schemaCount : result.defCount) : 0;
  const lineCount = result ? result.code.split("\n").length : 0;
  const hasCode = !!result?.code;

  // 导出文件名：TS 目标用 d.ts；namespace 开启时优先 ns 名（空则回退根类型名）
  const exportBaseName = sanitizeTypeName(isTsTarget && useNamespace ? namespaceName.trim() || rootName : rootName);
  const exportFileName =
    target === "ts" ? `${exportBaseName}.d.ts` : target === "zod" ? `${exportBaseName}.ts` : `${exportBaseName}.schema.json`;

  const handleCopy = () => {
    if (!hasCode) {
      message.warning("内容为空");
      return;
    }
    navigator.clipboard?.writeText(result!.code);
    message.success("已复制到剪贴板");
  };

  const handleExport = () => {
    if (!hasCode) {
      message.warning("内容为空");
      return;
    }
    const blob = new Blob([result!.code], {
      type: target === "jsonSchema" ? "application/json;charset=utf-8" : "text/typescript;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName;
    link.click();
    URL.revokeObjectURL(url);
    message.success(`已导出 ${exportFileName}`);
  };

  return (
    <Card
      title={
        <Space>
          <Text strong>类型生成</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            JSON → TypeScript / Zod / JSON Schema
          </Text>
        </Space>
      }
      extra={
        <Space size={8}>
          <Button size="small" icon={<CopyOutlined />} onClick={handleCopy} disabled={!hasCode}>
            复制
          </Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={handleExport} disabled={!hasCode}>
            导出
          </Button>
        </Space>
      }
      className="json-types-generator"
      styles={{ body: { padding: 12 } }}
    >
      <div style={{ marginBottom: 12 }}>
        <Space wrap size={[16, 8]}>
          {/* 输出目标 */}
          <ToolbarItem label="输出目标">
            <Segmented
              size="small"
              value={target}
              onChange={(v) => setTarget(v as TargetKind)}
              options={[
                { label: "TS 类型", value: "ts" },
                { label: "Zod", value: "zod" },
                { label: "JSON Schema", value: "jsonSchema" },
              ]}
            />
          </ToolbarItem>

          <Divider type="vertical" style={{ height: 18 }} />

          {/* 命名 */}
          <ToolbarItem label="根类型名">
            <Input size="small" style={{ width: 130 }} value={rootName} onChange={(e) => setRootName(e.target.value)} />
          </ToolbarItem>
          <ToolbarItem
            label="根层级"
            tip="根类型取第 N 层数据（1 = 完整 JSON）。向下深入时对象层取第一个对象/数组字段（跳过 code、message 等标量包装），数组层取第一个元素；超出深度停在最深对象层"
          >
            <InputNumber
              size="small"
              min={1}
              max={10}
              style={{ width: 56 }}
              value={rootLevel}
              onChange={(v) => setRootLevel(typeof v === "number" ? Math.max(1, Math.floor(v)) : 1)}
            />
          </ToolbarItem>

          <Divider type="vertical" style={{ height: 18 }} />

          {/* TS 输出选项 */}
          <ToolbarItem
            label="命名空间"
            tip="生成 declare namespace 包裹（环境声明，不加 export），子类型命名不带根名前缀（仅 TS 目标）"
          >
            <Switch size="small" checked={useNamespace} onChange={setUseNamespace} disabled={!isTsTarget} />
          </ToolbarItem>
          {isTsTarget && useNamespace && (
            <ToolbarItem label="ns 名" tip="namespace 名称，独立于根类型名；为空时回退根类型名">
              <Input size="small" style={{ width: 110 }} value={namespaceName} onChange={(e) => setNamespaceName(e.target.value)} />
            </ToolbarItem>
          )}
          <ToolbarItem label="export" tip="是否在类型声明前加 export 关键字（namespace 本身永不加 export，仅 TS 目标）">
            <Switch size="small" checked={exportTypes} onChange={setExportTypes} disabled={!isTsTarget} />
          </ToolbarItem>
          <ToolbarItem label="readonly" tip="所有属性加 readonly 修饰符（仅 TS 目标）">
            <Switch size="small" checked={readonlyProps} onChange={setReadonlyProps} disabled={!isTsTarget} />
          </ToolbarItem>

          <Divider type="vertical" style={{ height: 18 }} />

          {/* 类型推断 */}
          <ToolbarItem
            label="可选性"
            tip="自动 = 数组对象字段不一致时缺失字段标可选（?）；全部可选 / 全部必填 = 强制所有属性标 ? 或去掉 ?"
          >
            <Segmented
              size="small"
              value={optionalMode}
              onChange={(v) => setOptionalMode(v as OptionalMode)}
              options={[
                { label: "自动", value: "auto" },
                { label: "全部可选", value: "all" },
                { label: "全部必填", value: "none" },
              ]}
            />
          </ToolbarItem>
          <ToolbarItem label="null" tip="null 处理：联合 = 生成 T | null / .nullable()；忽略 = 不生成对应字段">
            <Segmented
              size="small"
              value={nullHandling}
              onChange={(v) => setNullHandling(v as NullHandling)}
              options={[
                { label: "联合", value: "union" },
                { label: "忽略", value: "strip" },
              ]}
            />
          </ToolbarItem>
          <ToolbarItem label="字面量联合" tip={'枚举样字符串（少量重复值）推断为字面量联合，如 "admin" | "user" / z.enum'}>
            <Switch size="small" checked={literalUnions} onChange={setLiteralUnions} />
          </ToolbarItem>

          <Divider type="vertical" style={{ height: 18 }} />

          {/* 生成格式 */}
          <ToolbarItem label="字段排序" tip="原序 = JSON 首次出现顺序；字母序；必填优先 = 可选字段沉底">
            <Segmented
              size="small"
              value={propOrder}
              onChange={(v) => setPropOrder(v as PropOrderKind)}
              options={[
                { label: "原序", value: "original" },
                { label: "字母", value: "alpha" },
                { label: "必填优先", value: "requiredFirst" },
              ]}
            />
          </ToolbarItem>
          <ToolbarItem label="JSDoc" tip="为根类型与字段生成 JSDoc 注释（字段注释含示例值，仅 TS 目标）">
            <Switch size="small" checked={withJsdoc} onChange={setWithJsdoc} disabled={!isTsTarget} />
          </ToolbarItem>
        </Space>
      </div>

      {warning ? (
        <Alert type="warning" showIcon message={warning} style={{ marginBottom: 12 }} />
      ) : !result || !result.code ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="无输出" />
      ) : (
        <>
          {warnings.length > 0 && (
            <Alert
              type="warning"
              showIcon
              message="质量提示"
              description={
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              }
              style={{ marginBottom: 12 }}
            />
          )}
          <div style={{ marginBottom: 8 }}>
            <Tag color="blue">{targetMeta.tag}</Tag>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {count} {targetMeta.countLabel} · {lineCount} 行
            </Text>
          </div>
          <Highlight code={result.code} language={targetMeta.language} theme={mode === "dark" ? themes.vsDark : themes.vsLight}>
            {({ className, style, tokens, getLineProps, getTokenProps }) => (
              <pre
                className={className}
                style={{
                  ...style,
                  margin: 0,
                  padding: 12,
                  borderRadius: 6,
                  maxHeight: 480,
                  overflow: "auto",
                  fontSize: 13,
                }}
              >
                {tokens.map((line, i) => (
                  <div key={i} {...getLineProps({ line })}>
                    {line.map((token, key) => (
                      <span key={key} {...getTokenProps({ token })} />
                    ))}
                  </div>
                ))}
              </pre>
            )}
          </Highlight>
        </>
      )}
    </Card>
  );
};

export default JsonTypesGenerator;

// 工具栏统一「标签 + 控件」条目，可选悬停说明
interface ToolbarItemProps {
  label: string;
  tip?: string;
  children: React.ReactNode;
}

const ToolbarItem = ({ label, tip, children }: ToolbarItemProps) => {
  const item = (
    <Space size={4}>
      <Text type="secondary" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
        {label}
      </Text>
      {children}
    </Space>
  );
  return tip ? <Tooltip title={tip}>{item}</Tooltip> : item;
};
