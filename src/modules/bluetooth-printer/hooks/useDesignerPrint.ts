// 设计器打印 hook - 编译当前元素并投递打印队列
// 从 PrintPreview 抽出，画布上方工具栏与右侧预览卡共用同一套编译口径

import { useCallback } from 'react';
import { usePrinterStore } from '../store/usePrinterStore';
import { useBluetoothPrinter } from './useBluetoothPrinter';
import { usePrintQueue } from './usePrintQueue';
import { encodePrintElements, encodePrintElementsAsync, type EscPosCompileResult } from '../utils/escPos/escPosEncoder';
import {
  encodePrintElementsTspl, encodePrintElementsTsplAsync,
  DEFAULT_LABEL_CONFIG, type TsplLabelConfig, type TsplCompileResult,
} from '../utils/tspl/tsplEncoder';
import type { PrintElement, PrintJob } from '../data/interface';

export type DesignerCompileResult = EscPosCompileResult | TsplCompileResult;

// 输入防抖窗口之外，属性面板每敲一个字都会触发整页重编码；编译放 hook 内部做
export function useDesignerPrint() {
  const elements = usePrinterStore(s => s.elements);
  const profile = usePrinterStore(s => s.profile);
  const commandInput = usePrinterStore(s => s.commandInput);
  const connectedDevice = usePrinterStore(s => s.connectedDevice);

  const { connectionState } = useBluetoothPrinter();
  const { enqueue } = usePrintQueue();

  const compile = useCallback(async (list: PrintElement[]): Promise<DesignerCompileResult> => {
    if (list.length === 0) return null as unknown as DesignerCompileResult;
    const hasImage = list.some(el => el.type === 'image' && el.src);
    if (profile.protocol === 'tspl') {
      const labelConfig: TsplLabelConfig = {
        ...DEFAULT_LABEL_CONFIG,
        widthMm: profile.widthMm,
        dpi: profile.dpi,
      };
      return hasImage
        ? encodePrintElementsTsplAsync(list, labelConfig, commandInput.encoding)
        : encodePrintElementsTspl(list, labelConfig, commandInput.encoding);
    }
    return hasImage
      ? encodePrintElementsAsync(list, profile.paperWidth, commandInput.encoding)
      : encodePrintElements(list, profile.paperWidth, commandInput.encoding);
  }, [profile.protocol, profile.widthMm, profile.dpi, profile.paperWidth, commandInput.encoding]);

  const canSend = connectionState === 'connected' && elements.length > 0;

  // 用最新元素编译并投递队列（不走防抖，避免发送旧内容）；编译异常交由调用方展示
  const send = useCallback(async (): Promise<boolean> => {
    if (elements.length === 0) return false;
    const result = await compile(elements);
    if (!result) return false;

    const job: PrintJob = {
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      mode: 'designer',
      elements: JSON.parse(JSON.stringify(elements)),
      compiledBytes: result.bytes,
      compiledText: result.text,
      status: 'pending',
      progress: 0,
      createdAt: Date.now(),
      deviceId: connectedDevice?.id,
      deviceName: connectedDevice?.name,
    };
    enqueue(job);
    return true;
  }, [elements, compile, connectedDevice, enqueue]);

  return { compile, send, canSend, connectionState };
}
