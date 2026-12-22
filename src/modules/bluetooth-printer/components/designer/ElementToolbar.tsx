// 元素库 - 编辑模式左栏：点击卡片添加元素 / 加载模板
// 旧版"添加元素 Dropdown"改为图标卡片网格，点击即入画布

import React from 'react';
import { Card, Select } from 'antd';
import {
  FileTextOutlined, MinusOutlined, QrcodeOutlined,
  BarcodeOutlined, TableOutlined, PictureOutlined,
  FolderOpenOutlined,
} from '@ant-design/icons';
import { usePrinterStore } from '../../store/usePrinterStore';
import type { PrintElement, ElementType } from '../../data/interface';

function genId(): string {
  return `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 创建元素工厂（默认值与旧版一致）
function createElement(type: ElementType): PrintElement {
  const id = genId();
  switch (type) {
    case 'text':
      return {
        id, type: 'text',
        content: '新文本',
        fontSize: 1, alignment: 'left', bold: false, underline: 0,
        lineSpacing: 30, wrap: false,
      };
    case 'divider':
      return { id, type: 'divider', char: '-' };
    case 'qrcode':
      return {
        id, type: 'qrcode',
        content: 'https://example.com',
        size: 6, errorLevel: 'M', alignment: 'center',
      };
    case 'barcode':
      return {
        id, type: 'barcode',
        barcodeType: 'CODE128',
        content: '1234567890',
        height: 80, width: 3, showText: true, alignment: 'center',
      };
    case 'table':
      return {
        id, type: 'table',
        columns: [
          { width: 2, header: '商品' },
          { width: 1, header: '数量' },
          { width: 1, header: '单价' },
        ],
        rows: [['商品 A', '1', '$5.00'], ['商品 B', '2', '$3.50']],
        alignment: 'left',
      };
    case 'image':
      return {
        id, type: 'image',
        src: '', alignment: 'center', dither: 'threshold',
      };
    default:
      throw new Error(`Unknown element type: ${type}`);
  }
}

const LIBRARY: { type: ElementType; label: string; icon: React.ReactNode }[] = [
  { type: 'text', label: '文本', icon: <FileTextOutlined /> },
  { type: 'qrcode', label: '二维码', icon: <QrcodeOutlined /> },
  { type: 'barcode', label: '条码', icon: <BarcodeOutlined /> },
  { type: 'divider', label: '分割线', icon: <MinusOutlined /> },
  { type: 'table', label: '表格', icon: <TableOutlined /> },
  { type: 'image', label: '图片', icon: <PictureOutlined /> },
];

const ElementToolbar: React.FC = () => {
  const addElement = usePrinterStore(s => s.addElement);
  const templates = usePrinterStore(s => s.templates);
  const loadTemplate = usePrinterStore(s => s.loadTemplate);
  const setElements = usePrinterStore(s => s.setElements);

  const handleLoadTemplate = (id: string) => {
    const els = loadTemplate(id);
    if (els) setElements(els);
  };

  return (
    <Card title="元素库" size="small" className="bp-lib-card">
      <div className="bp-lib-grid">
        {LIBRARY.map(item => (
          <button
            key={item.type}
            type="button"
            className="bp-lib-item"
            onClick={() => addElement(createElement(item.type))}
          >
            <span className="bp-lib-item__icon">{item.icon}</span>
            <span className="bp-lib-item__label">{item.label}</span>
          </button>
        ))}
      </div>
      <Select
        size="small"
        placeholder="加载模板"
        style={{ width: '100%', marginTop: 12 }}
        suffixIcon={<FolderOpenOutlined />}
        onChange={handleLoadTemplate}
        options={templates.map(t => ({
          value: t.id,
          label: `${t.name} (${t.elements.length} 元素)`,
        }))}
      />
    </Card>
  );
};

export default ElementToolbar;
