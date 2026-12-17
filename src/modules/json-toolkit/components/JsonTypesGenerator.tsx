import { useMemo, useState } from "react";
import { Card, Segmented, Typography, Alert, Empty, Space, Tag, Input, Switch, Tooltip } from "antd";
import JsonOutput from "./JsonOutput";
import { jsonToTypes, type JsonToTypesOptions } from "../utils/jsonToTypes";

const { Text } = Typography;

interface JsonTypesGeneratorProps {
  data: unknown;
  dataValid: boolean;
}

const JsonTypesGenerator = ({ data, dataValid }: JsonTypesGeneratorProps) => {
  const [rootName, setRootName] = useState("RootObject");
  const [exportTypes, setExportTypes] = useState(true);
  const [readonlyProps, setReadonlyProps] = useState(false);
  const [optionalMode, setOptionalMode] = useState<"auto" | "all" | "none">("auto");
  const [literalUnions, setLiteralUnions] = useState(true);
  const [nullHandling, setNullHandling] = useState<"union" | "strip">("union");

  const options: JsonToTypesOptions = useMemo(
    () => ({ rootName, exportTypes, readonlyProps, optionalMode, literalUnions, nullHandling }),
    [rootName, exportTypes, readonlyProps, optionalMode, literalUnions, nullHandling]
  );

  const { result, warning } = useMemo(() => {
    if (!dataValid) {
      return { result: null, warning: "请先输入有效 JSON" };
    }
    try {
      return { result: jsonToTypes(data, options), warning: undefined };
    } catch (e) {
      return { result: null, warning: (e as Error).message };
    }
  }, [data, options, dataValid]);

  const lineCount = result ? result.code.split("\n").length : 0;

  return (
    <Card
      title={
        <Space>
          <Text strong>类型生成</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            JSON → TypeScript
          </Text>
        </Space>
      }
      className="json-types-generator"
      styles={{ body: { padding: 12 } }}
    >
      <div style={{ marginBottom: 12 }}>
        <Space wrap size={16}>
          <Space size={4}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              根类型名
            </Text>
            <Input size="small" style={{ width: 150 }} value={rootName} onChange={(e) => setRootName(e.target.value)} />
          </Space>
          <Segmented
            size="small"
            value={nullHandling}
            onChange={(v) => setNullHandling(v as "union" | "strip")}
            options={[
              { label: "含 null 联合", value: "union" },
              { label: "忽略 null", value: "strip" },
            ]}
          />
          <SwitchOption
            checked={exportTypes}
            onChange={setExportTypes}
            label="export"
            tip="是否在类型声明前加 export 关键字"
          />
          <SwitchOption
            checked={readonlyProps}
            onChange={setReadonlyProps}
            label="readonly"
            tip="所有属性加 readonly 修饰符"
          />
          <Tooltip title="可选性：自动 = 数组对象字段不一致时缺失字段标可选（?）；全部可选 / 全部必填 = 强制所有属性标 ? 或去掉 ?">
            <Space size={4}>
              <Text style={{ fontSize: 12 }}>可选性</Text>
              <Segmented
                size="small"
                value={optionalMode}
                onChange={(v) => setOptionalMode(v as "auto" | "all" | "none")}
                options={[
                  { label: "自动", value: "auto" },
                  { label: "全部可选", value: "all" },
                  { label: "全部必填", value: "none" },
                ]}
              />
            </Space>
          </Tooltip>
          <SwitchOption
            checked={literalUnions}
            onChange={setLiteralUnions}
            label="字面量联合"
            tip={'枚举样字符串（少量重复值）推断为字面量联合，如 "admin" | "user"'}
          />
        </Space>
      </div>

      {warning ? (
        <Alert type="warning" showIcon message={warning} style={{ marginBottom: 12 }} />
      ) : !result || !result.code ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="无输出" />
      ) : (
        <>
          <div style={{ marginBottom: 8 }}>
            <Tag color="blue">TypeScript</Tag>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {result.typeCount} 个类型 · {lineCount} 行
            </Text>
          </div>
          <JsonOutput
            title="TypeScript 类型定义"
            content={result.code}
            language="typescript"
            emptyText="无数据"
          />
        </>
      )}
    </Card>
  );
};

export default JsonTypesGenerator;

// 带悬停说明的开关选项
interface SwitchOptionProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  tip: string;
}

const SwitchOption = ({ checked, onChange, label, tip }: SwitchOptionProps) => (
  <Tooltip title={tip}>
    <Space size={4}>
      <Switch size="small" checked={checked} onChange={onChange} />
      <Text style={{ fontSize: 12 }}>{label}</Text>
    </Space>
  </Tooltip>
);
