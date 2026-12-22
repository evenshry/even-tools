// 打印预览 - 编译状态卡片
// 蓝牙「发送打印」主入口已上移至画布工具栏（显眼位置），本卡片只显示编译状态与模板操作

import React, { useEffect, useState } from 'react';
import { Card, Space, Button, Select, Empty, Typography, Tag, Alert, Modal, Input } from 'antd';
import {
  PrinterOutlined, SaveOutlined,
} from '@ant-design/icons';
import { usePrinterStore } from '../../store/usePrinterStore';
import { useDesignerPrint } from '../../hooks/useDesignerPrint';
import type { PrintElement } from '../../data/interface';

const { Text } = Typography;

// 输入防抖，避免属性面板每敲一个字就重新编码整页
const COMPILE_DEBOUNCE = 200;

const PrintPreview: React.FC = () => {
  const elements = usePrinterStore(s => s.elements);
  const profile = usePrinterStore(s => s.profile);
  const commandInput = usePrinterStore(s => s.commandInput);
  const setCommandInput = usePrinterStore(s => s.setCommandInput);
  const saveAsTemplate = usePrinterStore(s => s.saveAsTemplate);

  const { compile, canSend } = useDesignerPrint();

  const [debouncedElements, setDebouncedElements] = useState<PrintElement[]>(elements);
  const [compileResultBytes, setCompileResultBytes] = useState<number | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');

  useEffect(() => {
    if (elements.length === 0) {
      setDebouncedElements(elements);
      return;
    }
    const timer = setTimeout(() => setDebouncedElements(elements), COMPILE_DEBOUNCE);
    return () => clearTimeout(timer);
  }, [elements]);

  useEffect(() => {
    let cancelled = false;
    setIsCompiling(debouncedElements.some(el => el.type === 'image' && el.src));
    compile(debouncedElements)
      .then((result) => {
        if (cancelled) return;
        setCompileResultBytes(result?.bytes.length ?? null);
        setCompileError(null);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setCompileResultBytes(null);
        setCompileError(e.message || '编译失败');
      })
      .finally(() => {
        if (!cancelled) setIsCompiling(false);
      });
    return () => { cancelled = true; };
  }, [debouncedElements, compile]);

  const hasPendingChanges = debouncedElements !== elements;

  const handleSaveTemplate = () => {
    setTemplateName('');
    setTemplateModalOpen(true);
  };

  const confirmSaveTemplate = () => {
    const name = templateName.trim();
    if (!name) return;
    saveAsTemplate(name, elements);
    setTemplateModalOpen(false);
  };

  return (
    <Card
      title={
        <Space>
          <PrinterOutlined />
          编译状态
          {profile.protocol === 'tspl' ? (
            <Tag color="default" style={{ fontSize: 11 }}>
              {profile.widthMm}mm / {profile.dpi}dpi
            </Tag>
          ) : (
            <Tag color="default" style={{ fontSize: 11 }}>
              {profile.paperWidth}字符 / {profile.dpi}dpi
            </Tag>
          )}
        </Space>
      }
      size="small"
      extra={
        <Space size={6} wrap>
          <Select
            size="small"
            value={commandInput.encoding}
            onChange={(v) => setCommandInput({ encoding: v })}
            options={[
              { value: 'utf8', label: 'UTF-8' },
              { value: 'gbk', label: 'GBK' },
            ]}
            style={{ width: 90 }}
          />
          <Button
            size="small"
            icon={<SaveOutlined />}
            onClick={handleSaveTemplate}
            disabled={elements.length === 0}
          >
            存模板
          </Button>
        </Space>
      }
      style={{ overflow: 'auto' }}
    >
      {elements.length === 0 ? (
        <Empty description="添加元素后将显示编译状态" />
      ) : (
        <>
          {compileError && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="编译失败"
              description={compileError}
            />
          )}
          {compileResultBytes !== null && !compileError && (
            <Text type="secondary" style={{ fontSize: 11 }}>
              {isCompiling ? '正在编译…' : `编译完成：${compileResultBytes} 字节 / ${elements.length} 元素`}
              {hasPendingChanges ? '（正在重新编译…）' : ''}
              {canSend ? '' : '（未连接打印机，连接后可在画布上方发送）'}
            </Text>
          )}
        </>
      )}
      <Modal
        title="保存标签模板"
        open={templateModalOpen}
        okText="保存"
        cancelText="取消"
        onOk={confirmSaveTemplate}
        onCancel={() => setTemplateModalOpen(false)}
        okButtonProps={{ disabled: !templateName.trim() }}
        destroyOnClose
      >
        <Input
          autoFocus
          maxLength={40}
          value={templateName}
          placeholder="输入模板名称"
          onChange={e => setTemplateName(e.target.value)}
          onPressEnter={confirmSaveTemplate}
        />
      </Modal>
    </Card>
  );
};

export default PrintPreview;
