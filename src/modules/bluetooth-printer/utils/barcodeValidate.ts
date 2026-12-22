// 条码内容校验 - 按码制的字符集/位数规则在设计期实时校验
// 背景：打印机固件（TSPL/ESC-POS 的 BARCODE 指令）遇到非法输入时可能打出
// 空白条或废标签，不会报错。这里提前拦截，避免浪费标签纸。

import bwipjs from 'bwip-js/browser';
import type { BarcodeType } from '../data/interface';

/** BarcodeType -> bwip-js bcid 映射（预览渲染与宽度估算共用） */
export const BARCODE_BCID: Record<BarcodeType, string> = {
  UPC_A: 'upca',
  EAN13: 'ean13',
  CODE128: 'code128',
  CODE39: 'code39',
  ITF: 'interleaved2of5',
};

export interface BarcodeValidation {
  ok: boolean;
  /** 不 ok 时为错误原因；ok 时可能带温和提示（如"将按大写编码"） */
  message?: string;
}

/** EAN-13 校验位（前 12 位权重 1,3 交替，模 10 取补） */
export function eanChecksum(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

/** UPC-A 校验位（前 11 位权重 3,1 交替，模 10 取补；UPC-A = EAN-13 首位补 0） */
export function upcAChecksum(digits11: string): number {
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    sum += Number(digits11[i]) * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function validateBarcodeContent(
  type: BarcodeType,
  content: string,
): BarcodeValidation {
  const value = content.trim();
  if (!value) return { ok: false, message: '内容为空' };

  switch (type) {
    case 'UPC_A': {
      if (!/^\d+$/.test(value)) return { ok: false, message: 'UPC-A 仅支持数字' };
      if (value.length === 12) {
        const expect = upcAChecksum(value.slice(0, 11));
        if (Number(value[11]) !== expect) {
          return { ok: false, message: `校验位不符：末位应为 ${expect}（输入 11 位可自动计算）` };
        }
        return { ok: true };
      }
      if (value.length !== 11) {
        return { ok: false, message: `UPC-A 需 11 位（自动补校验位）或 12 位，当前 ${value.length} 位` };
      }
      return { ok: true };
    }
    case 'EAN13': {
      if (!/^\d+$/.test(value)) return { ok: false, message: 'EAN-13 仅支持数字' };
      if (value.length === 13) {
        const expect = eanChecksum(value.slice(0, 12));
        if (Number(value[12]) !== expect) {
          return { ok: false, message: `校验位不符：末位应为 ${expect}（输入 12 位可自动计算）` };
        }
        return { ok: true };
      }
      if (value.length !== 12) {
        return { ok: false, message: `EAN-13 需 12 位（自动补校验位）或 13 位，当前 ${value.length} 位` };
      }
      return { ok: true };
    }
    case 'CODE128': {
      if (!/^[\x20-\x7e]+$/.test(value)) {
        return { ok: false, message: 'CODE128 仅支持英文、数字与符号（不支持中文）' };
      }
      if (value.length > 48) {
        return { ok: false, message: `内容过长（${value.length}/48），条码密度过高将无法扫码` };
      }
      return { ok: true };
    }
    case 'CODE39': {
      if (!/^[0-9A-Z\-. $/+%]+$/.test(value.toUpperCase())) {
        return { ok: false, message: 'CODE39 仅支持大写字母、数字、空格与 - . $ / + %' };
      }
      if (/[a-z]/.test(value)) {
        return { ok: true, message: '含小写字母，将按大写编码' };
      }
      return { ok: true };
    }
    case 'ITF': {
      if (!/^\d+$/.test(value)) return { ok: false, message: 'ITF 仅支持数字' };
      if (value.length % 2 !== 0) {
        return { ok: false, message: `ITF 需偶数位数字（两位一组交叉编码），当前 ${value.length} 位` };
      }
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}

/**
 * 用 bwip-js 计算条码的总模块数（不含静区），用于估算打印占宽。
 * 内容非法时返回 null（调用方回退到旧估算公式）。
 */
export function barcodeModuleCount(type: BarcodeType, content: string): number | null {
  try {
    const svg = bwipjs.toSVG({
      bcid: BARCODE_BCID[type],
      text: content.trim(),
      scale: 1,
      padding: 0,
      includetext: false,
    });
    const m = svg.match(/viewBox="0 0 (\d+)/);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}
