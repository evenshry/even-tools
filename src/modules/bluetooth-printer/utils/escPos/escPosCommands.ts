// ESC/POS 指令常量表
// 参考: https://escpos.readthedocs.io/

export const ESC = 0x1b;
export const GS = 0x1d;
export const LF = 0x0a;

// 大数组（如 576×2048 位图可达 147456 字节）不能用 push(...data) 展开，
// 否则超过 JS 引擎参数上限会抛 RangeError: Maximum call stack size exceeded
const APPEND_CHUNK = 8192;
export function appendBytes(target: number[], data: readonly number[] | Uint8Array): void {
  for (let i = 0; i < data.length; i += APPEND_CHUNK) {
    const end = Math.min(i + APPEND_CHUNK, data.length);
    for (let j = i; j < end; j++) target.push(data[j]);
  }
}

// 初始化打印机
export const CMD_INIT = [ESC, 0x40];

// 对齐 n=0左/1中/2右
export const cmdAlign = (n: 0 | 1 | 2): number[] => [ESC, 0x61, n];

// 加粗 n=0关/1开
export const cmdBold = (n: 0 | 1): number[] => [ESC, 0x45, n];

// 下划线 n=0关/1单线/2双线
export const cmdUnderline = (n: 0 | 1 | 2): number[] => [ESC, 0x2d, n];

// 字号 w/h 0-7，高4位宽低4位高
export const cmdFontSize = (w: number, h: number): number[] => [GS, 0x21, ((w & 0x0f) << 4) | (h & 0x0f)];

// 行间距 n 点数 (0-255)
export const cmdLineSpacing = (n: number): number[] => [ESC, 0x33, n & 0xff];

// 默认行间距
export const CMD_DEFAULT_LINE_SPACING = [ESC, 0x32];

// 走纸 n 行
export const cmdFeed = (n: number): number[] => [ESC, 0x64, n & 0xff];

// 走纸 n 点
export const cmdFeedDots = (n: number): number[] => [GS, 0x4a, n & 0xff];

// 切纸 0=全切 1=半切
export const cmdCut = (full: boolean = true): number[] => [GS, 0x56, full ? 0x00 : 0x01];

// 蜂鸣 n 次数 t 时长(×100ms)
export const cmdBuzzer = (times: number, duration: number): number[] =>
  [ESC, 0x42, times & 0xff, duration & 0xff];

// 一维条码
// m: 0=UPC-A 2=EAN13 73=CODE128 4=CODE39 5=ITF
export const BARCODE_TYPE_MAP = {
  UPC_A: 0,
  EAN13: 2,
  CODE39: 4,
  ITF: 5,
  CODE128: 73,
} as const;

// Function A（UPC-A / EAN13）格式为 GS k m d1..dk NUL，不带长度字节；
// Function B（CODE39 / ITF / CODE128）格式为 GS k m n d1..dn
const BARCODE_FUNCTION_A = new Set<number>([BARCODE_TYPE_MAP.UPC_A, BARCODE_TYPE_MAP.EAN13]);

// 条码高度 (点)
export const cmdBarcodeHeight = (n: number): number[] => [GS, 0x68, n & 0xff];

// 条码宽度 2-6
export const cmdBarcodeWidth = (n: number): number[] => [GS, 0x77, n & 0xff];

// 是否打印条码下方文字 n=0不打印 1打印
export const cmdBarcodeText = (n: 0 | 1): number[] => [GS, 0x48, n];

// 打印条码
export const cmdBarcode = (m: number, data: number[]): number[] => {
  if (!BARCODE_FUNCTION_A.has(m) && data.length > 255) {
    throw new Error('条码内容超过 255 字节，无法用单条 ESC/POS 指令打印');
  }
  const isFunctionA = BARCODE_FUNCTION_A.has(m);
  const out = isFunctionA ? [GS, 0x6b, m] : [GS, 0x6b, m, data.length];
  appendBytes(out, data);
  if (isFunctionA) out.push(0x00);
  return out;
};

// 二维码相关 (GS ( k)
// 设置 QR 模型: 1=Model1 2=Model2
export const cmdQrModel = (n: 1 | 2): number[] => [GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, n];

// 设置 QR 纠错级别 n=48(L) 49(M) 50(Q) 51(H)
export const QR_LEVEL_MAP = { L: 48, M: 49, Q: 50, H: 51 } as const;
export const cmdQrLevel = (n: number): number[] => [GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, n];

// 设置 QR 模块大小 n=1-16
export const cmdQrSize = (n: number): number[] => [GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, n & 0xff];

// 存储 QR 数据 (pL pH ...数据)
export const cmdQrData = (data: number[]): number[] => {
  const len = data.length + 3;
  const pL = len & 0xff;
  const pH = (len >> 8) & 0xff;
  const out = [GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30];
  appendBytes(out, data);
  return out;
};

// 打印存储的 QR
export const CMD_QR_PRINT = [GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30];

// 位图 GS v 0 m xL xH yL yH d1...dk
// xL/xH = 每行字节数 (bytes per line = ceil(width/8))
// yL/yH = 位图高度（点）
// m=0 正常模式, m=1 倍宽, m=2 倍高, m=3 倍宽倍高
export const cmdImage = (width: number, height: number, data: number[]): number[] => {
  const bytesPerLine = Math.ceil(width / 8);
  const expectedLength = bytesPerLine * height;
  if (data.length !== expectedLength) {
    // 数据长度不匹配会产生错位乱码，直接报错而不是发送畸形指令
    throw new Error(
      `位图数据长度不匹配: 期望 ${expectedLength}, 实际 ${data.length} ` +
      `(width=${width}, height=${height}, bytesPerLine=${bytesPerLine})`
    );
  }
  const xL = bytesPerLine & 0xff;
  const xH = (bytesPerLine >> 8) & 0xff;
  const yL = height & 0xff;
  const yH = (height >> 8) & 0xff;
  const out = [GS, 0x76, 0x30, 0x00, xL, xH, yL, yH];
  appendBytes(out, data);
  return out;
};
