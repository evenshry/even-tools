// 打印机设置面板
// 连接成功后，协议和纸宽会根据设备自动推断；这里允许用户手动微调。

import React, { useEffect, useState } from "react";
import { Card, Select, Form, Space, Typography, Input } from "antd";
import { SettingOutlined } from "@ant-design/icons";
import { usePrinterStore } from "../store/usePrinterStore";

const { Text } = Typography;

// 纸宽字符数 -> 实际毫米宽度，保持 TSPL 排版与所选纸宽一致
const PAPER_WIDTH_MM: Record<number, number> = { 32: 58, 48: 80, 72: 72 };

type UuidField = 'serviceUuid' | 'writeCharacteristicUuid' | 'notifyCharacteristicUuid';
const BASE_UUID_SUFFIX = '-0000-1000-8000-00805f9b34fb';

/** 将 4/8/128 位 UUID 统一规范化为小写 128 位；空串视为自动发现；非法返回 null */
function normalizeUuid(input: string): string | null {
  const v = input.trim().toLowerCase();
  if (!v) return '';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) return v;
  if (/^[0-9a-f]{4}$/.test(v)) return `0000${v}${BASE_UUID_SUFFIX}`;
  if (/^[0-9a-f]{8}$/.test(v)) return `${v}${BASE_UUID_SUFFIX}`;
  return null;
}

const PrinterSettings: React.FC = () => {
  const profile = usePrinterStore((s) => s.profile);
  const setProfile = usePrinterStore((s) => s.setProfile);
  const connectedDevice = usePrinterStore((s) => s.connectedDevice);

  const isConnected = !!connectedDevice;

  const [uuidDrafts, setUuidDrafts] = useState<Record<UuidField, string>>({
    serviceUuid: profile.serviceUuid,
    writeCharacteristicUuid: profile.writeCharacteristicUuid ?? '',
    notifyCharacteristicUuid: profile.notifyCharacteristicUuid ?? '',
  });
  const [uuidErrors, setUuidErrors] = useState<Partial<Record<UuidField, string>>>({});

  useEffect(() => {
    setUuidDrafts({
      serviceUuid: profile.serviceUuid,
      writeCharacteristicUuid: profile.writeCharacteristicUuid ?? '',
      notifyCharacteristicUuid: profile.notifyCharacteristicUuid ?? '',
    });
    setUuidErrors({});
  }, [profile.serviceUuid, profile.writeCharacteristicUuid, profile.notifyCharacteristicUuid]);

  const handleUuidChange = (field: UuidField, value: string) => {
    setUuidDrafts(prev => ({ ...prev, [field]: value }));
    const normalized = normalizeUuid(value);
    if (normalized === null) {
      setUuidErrors(prev => ({ ...prev, [field]: 'UUID 格式不正确（支持 4/8 位短 UUID 或完整 128 位）' }));
      return;
    }
    setUuidErrors(prev => ({ ...prev, [field]: undefined }));
    setProfile({ ...profile, [field]: normalized });
  };

  const handleUuidBlur = (field: UuidField) => {
    if (!uuidErrors[field]) return;
    setUuidDrafts(prev => ({ ...prev, [field]: profile[field] ?? '' }));
    setUuidErrors(prev => ({ ...prev, [field]: undefined }));
  };

  return (
    <Card
      title={
        <Space>
          <SettingOutlined />
          打印机设置
        </Space>
      }
      size="small"
    >
      <Form layout="vertical" size="small">
        <Form.Item label="连接状态：" style={{ marginBottom: 5 }}>
          <Text type={isConnected ? "success" : "secondary"}>
            {isConnected ? `已连接 - ${connectedDevice.name}` : "未连接"}
          </Text>
        </Form.Item>

        <Form.Item label="协议：" style={{ marginBottom: 5 }}>
          <Select
            value={profile.protocol}
            onChange={(protocol) => {
              setProfile({ ...profile, protocol });
            }}
            options={[
              { value: "escpos", label: "ESC/POS (热敏小票)" },
              { value: "tspl", label: "TSPL (标签条码)" },
            ]}
          />
        </Form.Item>

        <Form.Item label="纸张宽度：" style={{ marginBottom: 5 }}>
          <Select
            value={profile.paperWidth}
            onChange={(paperWidth) => {
              setProfile({
                ...profile,
                paperWidth,
                widthMm: PAPER_WIDTH_MM[paperWidth] ?? profile.widthMm,
              });
            }}
            options={[
              { value: 32, label: "58mm (32列)" },
              { value: 48, label: "80mm (48列)" },
              { value: 72, label: "标签纸 (72mm)" },
            ]}
          />
        </Form.Item>

        {profile.protocol === "tspl" && (
          <Form.Item label="分辨率：" style={{ marginBottom: 5 }}>
            <Select
              value={profile.dpi}
              onChange={(dpi) => {
                setProfile({ ...profile, dpi });
              }}
              options={[
                { value: 203, label: "203 DPI" },
                { value: 300, label: "300 DPI" },
              ]}
            />
          </Form.Item>
        )}

        <Form.Item label="写模式：" style={{ marginBottom: 5 }}>
          <Select
            value={profile.writeMode}
            onChange={(writeMode) => {
              setProfile({ ...profile, writeMode });
            }}
            options={[
              { value: "withResponse", label: "withResponse (等待响应)" },
              { value: "withoutResponse", label: "withoutResponse (快速发送)" },
            ]}
          />
        </Form.Item>

        {connectedDevice?.actualWriteCharacteristicUuid && (
          <Form.Item label="实际写入特征：" style={{ marginBottom: 5 }}>
            <Text code style={{ fontSize: 11, wordBreak: "break-all" }}>
              {connectedDevice.actualWriteCharacteristicUuid}
            </Text>
          </Form.Item>
        )}

        <Form.Item
          label="服务 UUID（可选，留空自动发现）"
          style={{ marginBottom: 5 }}
          tooltip="设备无法自动发现可写特征时，手动指定打印服务"
        >
          <Input
            value={uuidDrafts.serviceUuid}
            onChange={(e) => handleUuidChange('serviceUuid', e.target.value)}
            onBlur={() => handleUuidBlur('serviceUuid')}
            status={uuidErrors.serviceUuid ? 'error' : undefined}
            placeholder="000018f0-0000-1000-8000-00805f9b34fb"
            style={{ fontSize: 12 }}
          />
          {uuidErrors.serviceUuid && <Text type="danger" style={{ fontSize: 11 }}>{uuidErrors.serviceUuid}</Text>}
        </Form.Item>

        <Form.Item label="写特征 UUID（可选）" style={{ marginBottom: 5 }}>
          <Input
            value={uuidDrafts.writeCharacteristicUuid}
            onChange={(e) => handleUuidChange('writeCharacteristicUuid', e.target.value)}
            onBlur={() => handleUuidBlur('writeCharacteristicUuid')}
            status={uuidErrors.writeCharacteristicUuid ? 'error' : undefined}
            placeholder="00002af9-0000-1000-8000-00805f9b34fb"
            style={{ fontSize: 12 }}
          />
          {uuidErrors.writeCharacteristicUuid && <Text type="danger" style={{ fontSize: 11 }}>{uuidErrors.writeCharacteristicUuid}</Text>}
        </Form.Item>

        <Form.Item label="通知特征 UUID（可选）" style={{ marginBottom: 5 }}>
          <Input
            value={uuidDrafts.notifyCharacteristicUuid}
            onChange={(e) => handleUuidChange('notifyCharacteristicUuid', e.target.value)}
            onBlur={() => handleUuidBlur('notifyCharacteristicUuid')}
            status={uuidErrors.notifyCharacteristicUuid ? 'error' : undefined}
            placeholder="留空自动发现（用于状态推送）"
            style={{ fontSize: 12 }}
          />
          {uuidErrors.notifyCharacteristicUuid && <Text type="danger" style={{ fontSize: 11 }}>{uuidErrors.notifyCharacteristicUuid}</Text>}
        </Form.Item>
      </Form>
    </Card>
  );
};

export default PrinterSettings;
