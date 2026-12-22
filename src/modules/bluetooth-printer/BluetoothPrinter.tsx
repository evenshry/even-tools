// 蓝牙打印机工具 - 主组件
// 双模式：指令模式 (command) / 编辑模式 (designer)
// 编辑模式为三栏标签设计器布局：左元素库 / 中纸带画布 / 右属性+打印

import React from 'react';
import { Layout, Card } from 'antd';
import ModuleHeader from '@/components/ModuleHeader';
import { usePrinterStore } from './store/usePrinterStore';
import { useCommandCompiler } from './hooks/useCommandCompiler';

// 共享组件
import ModeSwitcher from './components/ModeSwitcher';
import DeviceConnectionPanel from './components/DeviceConnectionPanel';
import PrinterSettings from './components/PrinterSettings';
import SnippetLibrary from './components/command/SnippetLibrary';

// 指令模式组件
import CommandEditor from './components/command/CommandEditor';
import HexPreview from './components/command/HexPreview';
import CommandToolbar from './components/command/CommandToolbar';
import PrintHistory from './components/PrintHistory';

// 编辑模式组件
import ElementToolbar from './components/designer/ElementToolbar';
import CanvasEditor from './components/designer/CanvasEditor';
import PropertyPanel from './components/designer/PropertyPanel';
import PrintPreview from './components/designer/PrintPreview';
import PrintElementRenderer from './components/designer/PrintElementRenderer';

import './BluetoothPrinter.scss';

const { Content } = Layout;

// 指令模式布局
const CommandMode: React.FC = () => {
  // 工具栏与字节预览共用一次编译结果，避免同一输入编译两遍
  const commandInput = usePrinterStore(s => s.commandInput);
  const compileResult = useCommandCompiler(commandInput);
  return (
    <div className="bp-mode-panel bp-command-mode">
      <div className="bp-toolbar-row">
        <CommandToolbar compileResult={compileResult} />
      </div>
      <div className="bp-command-grid">
        <Card size="small" className="bp-editor-card" title="指令编辑" styles={{ body: { padding: 8, height: 'calc(100% - 40px)', overflow: 'auto' } }}>
          <CommandEditor />
        </Card>
        <div className="bp-preview-stack">
          <HexPreview compileResult={compileResult} />
        </div>
        <div className="bp-snippet-stack">
          <PrintHistory />
        </div>
      </div>
    </div>
  );
};

// 编辑模式布局：左（元素库）/ 中（画布）/ 右（属性 + 打印）
const DesignerMode: React.FC = () => (
  <div className="bp-mode-panel bp-designer-mode">
    <div className="bp-designer-grid">
      <aside className="bp-designer-left">
        <ElementToolbar />
      </aside>
      <section className="bp-designer-center">
        <CanvasEditor />
      </section>
      <aside className="bp-designer-right">
        <PropertyPanel />
        <PrintPreview />
        <PrintHistory />
      </aside>
    </div>
  </div>
);

// 系统打印专用纸面：屏幕上隐藏，@media print 时只显示它（见 SCSS 末尾）
// 复用 PrintElementRenderer，与画布所见即所得同源；物理尺寸≈预览 px（96dpi 近似）
const PrintSheet: React.FC = () => {
  const elements = usePrinterStore(s => s.elements);
  const profile = usePrinterStore(s => s.profile);
  if (elements.length === 0) return null;
  const width = profile.protocol === 'tspl'
    ? Math.max(240, Math.round(profile.widthMm * 3.78))
    : Math.max(240, profile.paperWidth * 12);
  return (
    <div className="bp-print-root" aria-hidden="true">
      <div className="bp-print-root__paper" style={{ width }}>
        {elements.map(el => (
          <PrintElementRenderer key={el.id} element={el} paperWidth={profile.paperWidth} />
        ))}
      </div>
    </div>
  );
};

const BluetoothPrinter: React.FC = () => {
  const mode = usePrinterStore(s => s.mode);

  return (
    <Layout className="bluetooth-printer">
      <ModuleHeader
        title="蓝牙打印机"
        center={<ModeSwitcher />}
      />
      <Content className="bluetooth-printer__content">
        <div className="bluetooth-printer__layout">
          {/* 左侧 - 共享面板 */}
          <aside className="bluetooth-printer__sidebar">
            <DeviceConnectionPanel />
            <PrinterSettings />
            <SnippetLibrary />
          </aside>

          {/* 右侧 - 模式面板 */}
          <main className="bluetooth-printer__main">
            {mode === 'command' ? <CommandMode /> : <DesignerMode />}
          </main>
        </div>
      </Content>

      {/* 系统打印专用（屏幕隐藏，打印时仅显示此节点） */}
      <PrintSheet />
    </Layout>
  );
};

export default BluetoothPrinter;
