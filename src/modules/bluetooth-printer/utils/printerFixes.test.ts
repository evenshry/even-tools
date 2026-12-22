// 蓝牙打印模块缺陷修复的回归单测（纯逻辑，不依赖浏览器 canvas / 蓝牙硬件）
import { describe, it, expect, vi } from 'vitest';
import { EscPosEncoder, encodePrintElements } from './escPos/escPosEncoder';
import { cmdImage, cmdQrData, cmdBarcode, appendBytes } from './escPos/escPosCommands';
import { compileMnemonic } from './command/mnemonicCompiler';
import { encodePrintElementsTspl, DEFAULT_LABEL_CONFIG } from './tspl/tsplEncoder';
import { eanChecksum, upcAChecksum, validateBarcodeContent } from './barcodeValidate';
import { generateSelfTestBytes } from './testPage';
import { encodeGbk } from './gbkEncoder';
import { dividerRepeat, clampQrSize, padAlignedByWidth } from './textWidth';
import { BluetoothAdapter } from './bluetoothAdapter';
import { DEFAULT_PROFILE } from '../data/printerProfiles';
import type { BarcodeElement, DividerElement, TableElement, TextElement } from '../data/interface';

describe('ESC/POS 大数组与编译文本口径', () => {
  it('576x1944 位图（139968 字节）不触发参数展开栈溢出', () => {
    const data = new Array(139968).fill(0xaa);
    const bytes = cmdImage(576, 1944, data);
    expect(bytes.length).toBe(8 + 139968);
    expect(bytes.slice(0, 8)).toEqual([0x1d, 0x76, 0x30, 0x00, 72, 0, 0x98, 0x07]);

    const enc = new EscPosEncoder();
    expect(() => enc.image(576, 1944, data)).not.toThrow();
    expect(enc.getBytes().length).toBe(8 + 139968);

    expect(() => appendBytes([], new Uint8Array(200000).fill(1))).not.toThrow();
  });

  it('大条码与二维码数据也不触发栈溢出', () => {
    expect(cmdBarcode(73, new Array(250).fill(0x31)).length).toBe(4 + 250);
    const qr = cmdQrData(new Array(20000).fill(0x41));
    expect(qr.length).toBe(8 + 20000);
    expect(qr[3]).toBe((20003) & 0xff); // pL = (data.length+3) 低字节
    expect(qr[4]).toBe((20003 >> 8) & 0xff); // pH
  });

  it('cut / buzzer 的编译文本与真实字节一致', () => {
    const enc = new EscPosEncoder();
    enc.cut(true);
    expect(enc.getBytes()).toEqual([0x1d, 0x56, 0x00]);
    expect(enc.getText()).toBe('GS V 0');
    enc.buzzer(2, 3);
    expect(enc.getBytes().slice(3)).toEqual([0x1b, 0x42, 2, 3]);
    expect(enc.getText()).toBe('GS V 0ESC B 2,3');
  });

  it('分割线重复次数与字号/二维码尺寸统一到共同口径', () => {
    expect(dividerRepeat('-', 48)).toBe(48);
    expect(dividerRepeat('＝', 48)).toBe(24);
    expect(clampQrSize(16)).toBe(10);
    expect(clampQrSize(0)).toBe(1);
    expect(padAlignedByWidth('AB', 6, 'center')).toBe('  AB  ');
    expect(padAlignedByWidth('AB', 6, 'right')).toBe('    AB');

    const divider: DividerElement = { id: 'd', type: 'divider', char: '-' };
    const { text } = encodePrintElements([divider], 48);
    expect(text).toBe('ESC @' + '-'.repeat(48) + '\n');

    const enc = new EscPosEncoder();
    enc.qrcode('A', 16);
    const bytes = enc.getBytes();
    const sizeIdx = bytes.findIndex((b, i) => b === 0x1d && bytes[i + 1] === 0x28 && bytes[i + 2] === 0x6b && bytes[i + 5] === 0x31 && bytes[i + 6] === 0x43);
    expect(bytes[sizeIdx + 7]).toBe(10); // GS ( k ... 1 C 10
  });
});

describe('条码校验位与自检页', () => {
  it('UPC-A 按前 11 位 3/1 权重计算校验位', () => {
    expect(upcAChecksum('01234567890')).toBe(5);
    expect(upcAChecksum('03600029145')).toBe(2);
    expect(validateBarcodeContent('UPC_A', '012345678905').ok).toBe(true);
    expect(validateBarcodeContent('UPC_A', '036000291452').ok).toBe(true);
    const bad = validateBarcodeContent('UPC_A', '012345678900');
    expect(bad.ok).toBe(false);
    expect(bad.message).toContain('末位应为 5');
  });

  it('EAN-13 校验位与自检页条码一致', () => {
    expect(eanChecksum('123456789012')).toBe(8);
    expect(validateBarcodeContent('EAN13', '1234567890128').ok).toBe(true);
    const bytes = generateSelfTestBytes(DEFAULT_PROFILE);
    const idx = bytes.findIndex((b, i) => b === 0x1d && bytes[i + 1] === 0x6b && bytes[i + 2] === 2);
    expect(idx).toBeGreaterThan(0);
    const code = Array.from(bytes.slice(idx + 3, idx + 16)).map(b => String.fromCharCode(b)).join('');
    expect(code).toBe('1234567890128');
    expect(bytes[idx + 16]).toBe(0x00); // GS k m <digits> NUL
  });
});

describe('助记符编译器', () => {
  it('TSPL @raw 保留双引号与内部空格', () => {
    const r = compileMnemonic('@raw TEXT 0,0,"1",0,1,1,"Hello World"\n@print 1', 'utf8', 'tspl');
    expect(r.lineErrors).toHaveLength(0);
    const text = new TextDecoder().decode(r.bytes);
    expect(text).toContain('TEXT 0,0,"1",0,1,1,"Hello World"\r\n');
  });

  it('TSPL @size WxH（≥10mm）覆盖标签尺寸，小数值仍按字号忽略', () => {
    const r = compileMnemonic('@size 60x40\n@text 10,10 "A"\n@print 1', 'utf8', 'tspl');
    expect(new TextDecoder().decode(r.bytes).startsWith('SIZE 60 mm,40 mm\r\n')).toBe(true);

    const small = compileMnemonic('@size 2x2\n@text 10,10 "A"\n@print 1', 'utf8', 'tspl');
    expect(new TextDecoder().decode(small.bytes).startsWith('SIZE 40 mm,30 mm\r\n')).toBe(true);
  });
});

describe('TSPL 编码口径', () => {
  it('条码 wide 不超过 TSPL 规范上限 10', () => {
    const el: BarcodeElement = {
      id: 'b', type: 'barcode', barcodeType: 'CODE128', content: 'ABC',
      height: 60, width: 6, showText: true, alignment: 'center',
    };
    const r = encodePrintElementsTspl([el], DEFAULT_LABEL_CONFIG);
    expect(r.text).toMatch(/BARCODE \d+,\d+,"128",60,1,0,6,10,"ABC"/);
  });

  it('表格按 alignment 定位，文本按 wrap 换行', () => {
    const table: TableElement = {
      id: 't', type: 'table',
      columns: [{ width: 1, header: 'A' }, { width: 1, header: 'B' }],
      rows: [['1', '2']],
      alignment: 'right',
    };
    const r = encodePrintElementsTspl([table], DEFAULT_LABEL_CONFIG);
    const headerLine = r.text.split('\r\n').find(l => l.startsWith('TEXT ') && l.includes('"A"'))!;
    const x = Number(headerLine.match(/TEXT (\d+),/)?.[1]);
    // 第二列起点为 labelWidthDots/2 = 158；右对齐时 A 应靠近列尾
    expect(x).toBeGreaterThan(130);

    const text: TextElement = {
      id: 'tx', type: 'text', content: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      fontSize: 1, alignment: 'left', bold: false, underline: 0, lineSpacing: 30, wrap: true,
    };
    const wrapped = encodePrintElementsTspl([text], DEFAULT_LABEL_CONFIG);
    const textLines = wrapped.text.split('\r\n').filter(l => l.startsWith('TEXT '));
    expect(textLines.length).toBeGreaterThan(1);
    expect(textLines[0]).toContain('"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABC"'); // 40mm@203dpi=319dots / 8 = 39列
  });
});

describe('GBK 编码', () => {
  it('GBK 扩充汉字可正确编码并回读，不再退化为 ?', () => {
    const s = '镕喆〇琞中文';
    const bytes = encodeGbk(s);
    expect(bytes.length).toBe(s.length * 2);
    expect(new TextDecoder('gb18030').decode(bytes)).toBe(s);
    expect(Array.from(bytes)).not.toContain(0x3f);
  });
});

describe('BluetoothAdapter 监听目标与写模式', () => {
  function makeFakeChar() {
    const listeners: Record<string, Set<(e: unknown) => void>> = {};
    const calls: { withResponse: number[]; withoutResponse: number[] } = { withResponse: [], withoutResponse: [] };
    let failFirstWithResponse: Error | null = null;
    const char = {
      uuid: '00002af9-0000-1000-8000-00805f9b34fb',
      properties: { write: true, writeWithoutResponse: true, notify: true, indicate: false, read: false },
      writeValueWithResponse: async (buf: BufferSource) => {
        calls.withResponse.push(buf.byteLength);
        if (failFirstWithResponse) {
          const e = failFirstWithResponse;
          failFirstWithResponse = null;
          throw e;
        }
      },
      writeValueWithoutResponse: async (buf: BufferSource) => { calls.withoutResponse.push(buf.byteLength); },
      startNotifications: async () => char,
      addEventListener: (t: string, l: (e: unknown) => void) => { (listeners[t] ??= new Set()).add(l); },
      removeEventListener: (t: string, l: (e: unknown) => void) => { listeners[t]?.delete(l); },
      listenerCount: (t: string) => listeners[t]?.size ?? 0,
      fire: (t: string, e: unknown = {}) => { listeners[t]?.forEach(l => l(e)); },
      setFailFirstWithResponse: (e: Error | null) => { failFirstWithResponse = e; },
      calls,
    };
    return char;
  }

  function makeFakeDevice(id: string, char: ReturnType<typeof makeFakeChar>) {
    const listeners: Record<string, Set<(e: unknown) => void>> = {};
    const service = {
      uuid: '000018f0-0000-1000-8000-00805f9b34fb',
      getCharacteristics: async () => [char],
      getCharacteristic: async () => char,
    };
    const server = {
      connected: true,
      connect: async () => server,
      disconnect: () => { server.connected = false; },
      getPrimaryServices: async () => [service],
      getPrimaryService: async () => service,
    };
    return {
      id, name: id, gatt: server,
      addEventListener: (t: string, l: (e: unknown) => void) => { (listeners[t] ??= new Set()).add(l); },
      removeEventListener: (t: string, l: (e: unknown) => void) => { listeners[t]?.delete(l); },
      listenerCount: (t: string) => listeners[t]?.size ?? 0,
      fire: (t: string) => { listeners[t]?.forEach(l => l({ type: t })); },
    };
  }

  it('换机重连时摘除旧设备监听，不会误报旧设备断开', async () => {
    const adapter = new BluetoothAdapter();
    const charA = makeFakeChar();
    const charB = makeFakeChar();
    const devA = makeFakeDevice('A', charA);
    const devB = makeFakeDevice('B', charB);
    const events: string[] = [];
    adapter.onDisconnected = (d) => events.push(d.id);

    await adapter.connect(devA as never, DEFAULT_PROFILE);
    await adapter.subscribeStatus(() => {});
    expect(devA.listenerCount('gattserverdisconnected')).toBe(1);
    expect(charA.listenerCount('characteristicvaluechanged')).toBe(1);

    await adapter.connect(devB as never, DEFAULT_PROFILE);
    await adapter.subscribeStatus(() => {});
    expect(devA.listenerCount('gattserverdisconnected')).toBe(0);
    expect(charA.listenerCount('characteristicvaluechanged')).toBe(0);
    expect(devB.listenerCount('gattserverdisconnected')).toBe(1);
    expect(charB.listenerCount('characteristicvaluechanged')).toBe(1);

    expect(adapter.getWriteServiceUuid()).toBe('000018f0-0000-1000-8000-00805f9b34fb');
    devA.fire('gattserverdisconnected');
    expect(events).toEqual([]);
    devB.fire('gattserverdisconnected');
    expect(events).toEqual(['B']);
    await adapter.disconnect();
  });

  it('仅在 MTU/长度错误时降级到 20 字节，超时异常不重发首片', async () => {
    const char = makeFakeChar();
    const dev = makeFakeDevice('C', char);
    const adapter = new BluetoothAdapter();
    await adapter.connect(dev as never, DEFAULT_PROFILE);

    char.setFailFirstWithResponse(Object.assign(new Error('invalid length'), { name: 'NotSupportedError' }));
    await adapter.write(new Uint8Array(25), 'withResponse');
    expect(char.calls.withResponse).toEqual([25, 20, 5]); // 首片 25 失败后才降级 20

    char.calls.withResponse.length = 0;
    char.setFailFirstWithResponse(new Error('timeout'));
    await expect(adapter.write(new Uint8Array(25), 'withResponse')).rejects.toThrow('timeout');
    expect(char.calls.withResponse).toEqual([25]);
    await adapter.disconnect();
  });

  it('queryStatus 遵循用户设置的写模式', async () => {
    const char = makeFakeChar();
    const dev = makeFakeDevice('D', char);
    const adapter = new BluetoothAdapter();
    await adapter.connect(dev as never, DEFAULT_PROFILE);

    await adapter.queryStatus('escpos', 'withoutResponse');
    expect(char.calls.withoutResponse).toEqual([[0x10, 0x04, 0x01].length]);
    expect(char.calls.withResponse).toEqual([]);

    await adapter.queryStatus('tspl', 'withResponse');
    expect(char.calls.withResponse).toEqual(['STATUS\r\n'.length]);
    await adapter.disconnect();
  });
});

describe('usePrinterStore 持久化与配置同步', () => {
  it('恢复 mnemonic 语法、快速关页 flush 落盘、拒绝非法 savedDevices，并同步已连接设备配置', async () => {
    const data = new Map<string, string>();
    const flushHandlers: Array<() => void> = [];
    vi.stubGlobal('localStorage', {
      get length() { return data.size; },
      clear: () => data.clear(),
      getItem: (k: string) => data.get(k) ?? null,
      key: (i: number) => Array.from(data.keys())[i] ?? null,
      removeItem: (k: string) => { data.delete(k); },
      setItem: (k: string, v: string) => { data.set(k, String(v)); },
    });
    vi.stubGlobal('window', {
      addEventListener: (_t: string, fn: () => void) => { flushHandlers.push(fn); },
    });

    vi.resetModules();
    const { usePrinterStore } = await import('../store/usePrinterStore');
    usePrinterStore.getState().setCommandInput({ syntax: 'mnemonic', raw: '@init\n@cut' });
    expect(JSON.parse(data.get('bluetooth-printer-command')!).syntax).toBe('mnemonic');

    usePrinterStore.getState().addElement({ id: 'e1', type: 'divider', char: '-' });
    expect(data.has('bluetooth-printer-elements')).toBe(false); // 300ms 防抖窗口内
    flushHandlers.forEach(fn => fn());
    expect(JSON.parse(data.get('bluetooth-printer-elements')!)).toHaveLength(1);

    usePrinterStore.setState({ connectedDevice: { id: 'x', name: 'X', profile: DEFAULT_PROFILE } });
    usePrinterStore.getState().setProfile({ ...DEFAULT_PROFILE, paperWidth: 48 });
    expect(usePrinterStore.getState().connectedDevice?.profile.paperWidth).toBe(48);

    data.set('bluetooth-printer-saved-devices', '{"not":"array"}');
    vi.resetModules();
    const reloaded = await import('../store/usePrinterStore');
    expect(reloaded.usePrinterStore.getState().commandInput.syntax).toBe('mnemonic');
    expect(reloaded.usePrinterStore.getState().savedDevices).toEqual([]);
    expect(reloaded.usePrinterStore.getState().elements).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
