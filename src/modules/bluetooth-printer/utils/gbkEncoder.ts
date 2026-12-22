import encodeToGb2312 from 'encode-gb2312';

// GBK 不支持时的替代字节（?）：避免把 UTF-8 字节混入 GBK 流导致整行乱码
const FALLBACK_BYTE = 0x3f;

// GBK/GB18030 双字节区反查表：首次使用时由 TextDecoder('gb18030') 一次性构建
// 覆盖 GB2312 全部汉字及 GBK 扩充汉字（如 镕/喆/〇），避免界面标 GBK 却只编码 GB2312
let gbkReverseMap: Map<number, number> | null = null;

function getGbkReverseMap(): Map<number, number> | null {
  if (gbkReverseMap) return gbkReverseMap;
  try {
    const decoder = new TextDecoder('gb18030');
    const pairs: [number, number][] = [];
    for (let b1 = 0x81; b1 <= 0xfe; b1++) {
      for (let b2 = 0x40; b2 <= 0xfe; b2++) {
        if (b2 === 0x7f) continue;
        pairs.push([b1, b2]);
      }
    }
    const bytes = new Uint8Array(pairs.length * 2);
    for (let i = 0; i < pairs.length; i++) {
      bytes[i * 2] = pairs[i][0];
      bytes[i * 2 + 1] = pairs[i][1];
    }
    const chars = decoder.decode(bytes);
    // GB18030 双字节区与字符一一对应；不等则说明解码器不兼容，退回 GB2312
    if (chars.length !== pairs.length) return null;
    const map = new Map<number, number>();
    for (let i = 0; i < pairs.length; i++) {
      const cp = chars.codePointAt(i);
      if (cp === undefined || cp === 0xfffd) continue;
      if (!map.has(cp)) map.set(cp, (pairs[i][0] << 8) | pairs[i][1]);
    }
    gbkReverseMap = map;
    return map;
  } catch {
    return null;
  }
}

export function encodeGbk(text: string): Uint8Array {
  const bytes: number[] = [];
  const map = getGbkReverseMap();

  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;

    if (code < 0x80) {
      bytes.push(code);
      continue;
    }

    const pair = map?.get(code);
    if (pair !== undefined) {
      bytes.push(pair >> 8, pair & 0xff);
      continue;
    }

    // 兜底：运行环境不支持 gb18030 解码器时至少覆盖 GB2312 子集
    let hex = '';
    try {
      hex = encodeToGb2312(char);
    } catch {
      hex = '';
    }

    if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
      bytes.push(FALLBACK_BYTE);
      continue;
    }

    for (let i = 0; i < hex.length; i += 2) {
      bytes.push(parseInt(hex.slice(i, i + 2), 16));
    }
  }

  return new Uint8Array(bytes);
}

export function encodeText(text: string, encoding: 'gbk' | 'utf8'): Uint8Array {
  if (encoding === 'gbk') {
    return encodeGbk(text);
  }
  return new TextEncoder().encode(text);
}
