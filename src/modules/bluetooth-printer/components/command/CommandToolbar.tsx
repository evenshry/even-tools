// 指令工具栏 - 发送/编码选择

import React, { useState } from 'react';
import { Button, Select, InputNumber, Checkbox, Space, Tooltip, Segmented, Modal, Input } from 'antd';
import { PrinterOutlined, ClearOutlined, SaveOutlined } from '@ant-design/icons';
import { usePrinterStore } from '../../store/usePrinterStore';
import { useBluetoothPrinter } from '../../hooks/useBluetoothPrinter';
import type { CompileResult } from '../../hooks/useCommandCompiler';
import { usePrintQueue } from '../../hooks/usePrintQueue';
import type { PrintJob, CommandSyntax } from '../../data/interface';

const CommandToolbar: React.FC<{ compileResult: CompileResult }> = ({ compileResult }) => {
  const commandInput = usePrinterStore(s => s.commandInput);
  const setCommandInput = usePrinterStore(s => s.setCommandInput);
  const saveAsSnippet = usePrinterStore(s => s.saveAsSnippet);
  const connectedDevice = usePrinterStore(s => s.connectedDevice);

  const { connectionState } = useBluetoothPrinter();
  const { bytes, error } = compileResult;
  const { enqueue } = usePrintQueue();
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [snippetName, setSnippetName] = useState('');

  const canSend = connectionState === 'connected' && !!bytes && !error;

  const handleSend = () => {
    if (!bytes || error) return;
    const job: PrintJob = {
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      mode: 'command',
      commandInput: { ...commandInput },
      compiledBytes: bytes,
      compiledText: commandInput.raw,
      status: 'pending',
      progress: 0,
      createdAt: Date.now(),
      deviceId: connectedDevice?.id,
      deviceName: connectedDevice?.name,
    };
    enqueue(job);
  };

  const handleClear = () => {
    setCommandInput({ raw: '' });
  };

  const handleSaveSnippet = () => {
    setSnippetName('');
    setSnippetModalOpen(true);
  };

  const confirmSaveSnippet = () => {
    const name = snippetName.trim();
    if (!name) return;
    saveAsSnippet(name, commandInput);
    setSnippetModalOpen(false);
  };

  return (
    <Space wrap>
      <Segmented
        size="small"
        value={commandInput.syntax}
        onChange={(v) => setCommandInput({ syntax: v as CommandSyntax })}
        options={[
          { label: '纯文本', value: 'plaintext' },
          { label: 'Hex', value: 'hex' },
          { label: '助记符', value: 'mnemonic' },
        ]}
      />

      {(commandInput.syntax === 'plaintext' || commandInput.syntax === 'mnemonic') && (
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
      )}

      {commandInput.syntax === 'plaintext' && (
        <Checkbox
          checked={commandInput.appendNewline}
          onChange={(e) => setCommandInput({ appendNewline: e.target.checked })}
        >
          末尾换行
        </Checkbox>
      )}

      <Tooltip title="重复发送次数 (压力测试)">
        <Space size={4}>
          <span style={{ fontSize: 12 }}>重复:</span>
          <InputNumber
            size="small"
            min={1}
            max={100}
            value={commandInput.repeat}
            onChange={(v) => setCommandInput({ repeat: v || 1 })}
            style={{ width: 60 }}
          />
        </Space>
      </Tooltip>

      <Button size="small" icon={<ClearOutlined />} onClick={handleClear}>清空</Button>

      <Button size="small" icon={<SaveOutlined />} onClick={handleSaveSnippet}>存片段</Button>

      <Button
        type="primary"
        size="small"
        icon={<PrinterOutlined />}
        disabled={!canSend}
        onClick={handleSend}
      >
        发送打印
      </Button>

      <Modal
        title="保存指令片段"
        open={snippetModalOpen}
        okText="保存"
        cancelText="取消"
        onOk={confirmSaveSnippet}
        onCancel={() => setSnippetModalOpen(false)}
        okButtonProps={{ disabled: !snippetName.trim() }}
        destroyOnClose
      >
        <Input
          autoFocus
          maxLength={40}
          value={snippetName}
          placeholder="输入片段名称"
          onChange={e => setSnippetName(e.target.value)}
          onPressEnter={confirmSaveSnippet}
        />
      </Modal>
    </Space>
  );
};

export default CommandToolbar;
