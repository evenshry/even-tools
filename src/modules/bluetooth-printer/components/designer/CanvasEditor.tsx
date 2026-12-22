// 纸带画布 - 编辑模式中央画布（所见即所得）
// 点选元素联动右侧属性面板；拖拽排序（插入线指示落点）；撤销/重做（Ctrl/Cmd+Z）
// 顶部工具栏：撤销/重做/清空 + 显眼的蓝牙打印主按钮 + 导出/导入（PNG/命令/模板）
// 渲染与 PrintElementRenderer 一致，替代旧的"元素列表 + 上移/下移"交互

import React, { useEffect, useRef, useState } from 'react';
import { Button, Dropdown, Empty, Modal, Popconfirm, Space, Tooltip, message } from 'antd';
import type { MenuProps } from 'antd';
import {
  UndoOutlined, RedoOutlined, ClearOutlined, DeleteOutlined,
  PrinterOutlined, DownOutlined, DownloadOutlined, UploadOutlined,
} from '@ant-design/icons';
import { usePrinterStore } from '../../store/usePrinterStore';
import { useDesignerPrint } from '../../hooks/useDesignerPrint';
import {
  exportLabelPng, exportCommandFile, exportTemplateJson, parseTemplateJson,
} from '../../utils/labelExport';
import PrintElementRenderer from './PrintElementRenderer';

// ESC/POS 字符单元为 12 点宽（与 PrintPreview 同源口径）
function paperWidthPx(chars: number): number {
  return chars * 12;
}

const CanvasEditor: React.FC = () => {
  const elements = usePrinterStore(s => s.elements);
  const selectedElementId = usePrinterStore(s => s.selectedElementId);
  const selectElement = usePrinterStore(s => s.selectElement);
  const removeElement = usePrinterStore(s => s.removeElement);
  const reorderElements = usePrinterStore(s => s.reorderElements);
  const setElements = usePrinterStore(s => s.setElements);
  const profile = usePrinterStore(s => s.profile);
  const undoElements = usePrinterStore(s => s.undoElements);
  const redoElements = usePrinterStore(s => s.redoElements);
  const pastCount = usePrinterStore(s => s.pastElements.length);
  const futureCount = usePrinterStore(s => s.futureElements.length);

  const { send, canSend } = useDesignerPrint();

  // 拖拽排序：dragIndex = 拖起元素；dropIndex = 插入缝隙位置（0..length）
  const dragIndexRef = useRef<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  // 发送/导出进行中标记（防重复点击）
  const [sending, setSending] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  // 撤销/重做快捷键（输入框内不拦截，让输入框自己处理）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      e.preventDefault();
      if (e.shiftKey) redoElements(); else undoElements();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undoElements, redoElements]);

  const canvasWidth = profile.protocol === 'tspl'
    ? Math.max(240, Math.round(profile.widthMm * 3.78))
    : Math.max(240, paperWidthPx(profile.paperWidth));

  // 目标元素上/下半区决定插入缝隙在其前/后；拖回自身区域不显示插入线
  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const gap = e.clientY > rect.top + rect.height / 2 ? index + 1 : index;
    const from = dragIndexRef.current;
    if (from !== null && (gap === from || gap === from + 1)) {
      setDropIndex(null);
      return;
    }
    setDropIndex(gap);
  };

  // reorderElements(from, to)：先移除再插入。缝隙 gap > from 时需 -1 补偿删除偏移
  const handleDrop = () => {
    const from = dragIndexRef.current;
    if (from !== null && dropIndex !== null && dropIndex !== from && dropIndex !== from + 1) {
      const to = dropIndex > from ? dropIndex - 1 : dropIndex;
      reorderElements(from, to);
    }
    dragIndexRef.current = null;
    setDropIndex(null);
  };

  const renderDropLine = (index: number) =>
    dropIndex === index ? <div className="bp-canvas__drop-line" /> : null;

  // ===== 发送蓝牙打印 =====
  const handleSend = async () => {
    if (sending) return;
    setSending(true);
    try {
      await send();
    } catch (e) {
      message.error(`编译失败: ${(e as Error).message}`);
      return;
    } finally {
      setSending(false);
    }
  };

  // ===== 导出 =====
  const runExport = async (action: () => Promise<string>) => {
    try {
      const filename = await action();
      message.success(`已导出 ${filename}`);
    } catch (e) {
      message.error(`导出失败: ${(e as Error).message}`);
    }
  };

  const handleExportPng = () => runExport(() => exportLabelPng(elements, profile));
  const handleExportTspl = () => runExport(() =>
    exportCommandFile(elements, profile, 'tspl', usePrinterStore.getState().commandInput.encoding));
  const handleExportEscpos = () => runExport(() =>
    exportCommandFile(elements, profile, 'escpos', usePrinterStore.getState().commandInput.encoding));
  const handleExportTemplate = () => runExport(() =>
    Promise.resolve(exportTemplateJson(elements)));

  // ===== 模板导入（替换画布，可撤销）=====
  const handleImportFile = (file: File) => {
    file.text()
      .then((text) => {
        const { name, elements: imported } = parseTemplateJson(text);
        Modal.confirm({
          title: `导入模板「${name}」`,
          content: `将用模板中的 ${imported.length} 个元素替换当前画布内容（可撤销恢复）。`,
          okText: '导入',
          cancelText: '取消',
          onOk: () => {
            setElements(imported);
            message.success(`已导入 ${imported.length} 个元素`);
          },
        });
      })
      .catch((e: Error) => message.error(`导入失败: ${e.message}`));
  };

  const exportMenu: MenuProps = {
    items: [
      { key: 'png', icon: <DownloadOutlined />, label: 'PNG 图片' },
      { key: 'tspl', icon: <DownloadOutlined />, label: 'TSPL 命令 (.prn)' },
      { key: 'escpos', icon: <DownloadOutlined />, label: 'ESC-POS 命令 (.prn)' },
      { key: 'tpl-export', icon: <DownloadOutlined />, label: '模板 JSON' },
      { type: 'divider' },
      { key: 'tpl-import', icon: <UploadOutlined />, label: '导入模板 JSON…' },
    ],
    onClick: ({ key }) => {
      if (key === 'tpl-import') {
        importInputRef.current?.click();
        return;
      }
      if (elements.length === 0) {
        message.warning('画布为空，先添加元素');
        return;
      }
      if (key === 'png') handleExportPng();
      else if (key === 'tspl') handleExportTspl();
      else if (key === 'escpos') handleExportEscpos();
      else if (key === 'tpl-export') handleExportTemplate();
    },
  };

  return (
    <div className="bp-canvas">
      <div className="bp-canvas__toolbar">
        <Tooltip title="撤销 (Ctrl+Z)">
          <Button size="small" icon={<UndoOutlined />} disabled={pastCount === 0} onClick={undoElements} />
        </Tooltip>
        <Tooltip title="重做 (Ctrl+Shift+Z)">
          <Button size="small" icon={<RedoOutlined />} disabled={futureCount === 0} onClick={redoElements} />
        </Tooltip>
        <span className="bp-canvas__count">{elements.length} 个元素</span>
        <Popconfirm
          title="确认清空所有元素？"
          okText="清空"
          cancelText="取消"
          onConfirm={() => setElements([])}
          disabled={elements.length === 0}
        >
          <Button size="small" danger icon={<ClearOutlined />} disabled={elements.length === 0}>
            清空
          </Button>
        </Popconfirm>

        <Space className="bp-canvas__actions" size={8}>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportFile(file);
              e.target.value = '';
            }}
          />
          <Dropdown menu={exportMenu}>
            <Button size="small">
              <Space size={4}>
                导出 / 导入
                <DownOutlined style={{ fontSize: 10 }} />
              </Space>
            </Button>
          </Dropdown>
          <Tooltip title={canSend ? '发送到已连接的蓝牙打印机' : '需先连接蓝牙打印机'}>
            <Button
              size="small"
              type="primary"
              icon={<PrinterOutlined />}
              disabled={!canSend}
              loading={sending}
              onClick={handleSend}
            >
              打印
            </Button>
          </Tooltip>
        </Space>
      </div>

      <div className="bp-canvas__scroll" onClick={() => selectElement(null)}>
        <div
          className="bp-canvas__paper"
          style={{ width: canvasWidth }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
          {elements.length === 0 ? (
            <div className="bp-canvas__empty">
              <Empty description="从左侧元素库点击添加元素" />
            </div>
          ) : (
            <>
              {renderDropLine(0)}
              {elements.map((el, i) => (
                <React.Fragment key={el.id}>
                  <div
                    className={`bp-canvas__item${el.id === selectedElementId ? ' is-selected' : ''}`}
                    draggable
                    onDragStart={() => { dragIndexRef.current = i; }}
                    onDragOver={(e) => handleDragOver(e, i)}
                    onDrop={handleDrop}
                    onDragEnd={handleDrop}
                    onClick={(e) => { e.stopPropagation(); selectElement(el.id); }}
                  >
                    <PrintElementRenderer element={el} paperWidth={profile.paperWidth} />
                    <Tooltip title="删除">
                      <Button
                        className="bp-canvas__item-del"
                        size="small"
                        danger
                        type="text"
                        icon={<DeleteOutlined />}
                        onClick={(e) => { e.stopPropagation(); removeElement(el.id); }}
                      />
                    </Tooltip>
                  </div>
                  {renderDropLine(i + 1)}
                </React.Fragment>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CanvasEditor;
