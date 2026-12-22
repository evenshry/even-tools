// labelExport 纯逻辑部分的单测：模板 JSON 导入校验
// （PNG/命令导出依赖浏览器 canvas，由真机验证覆盖）

import { describe, it, expect } from 'vitest';
import { parseTemplateJson } from './labelExport';
import type { PrintElement } from '../data/interface';

const makeText = (content: string): PrintElement => ({
  id: `t-${content}`,
  type: 'text',
  content,
  fontSize: 2,
  alignment: 'left',
  bold: false,
  underline: 0,
  lineSpacing: 1,
  wrap: true,
});

describe('parseTemplateJson', () => {
  it('接受本工具导出的合法模板', () => {
    const elements = [makeText('hello'), makeText('world')];
    const json = JSON.stringify({
      kind: 'even-tools.label-template',
      version: 1,
      name: '测试模板',
      elements,
    });
    const parsed = parseTemplateJson(json);
    expect(parsed.name).toBe('测试模板');
    expect(parsed.elements).toHaveLength(2);
    expect(parsed.elements[0].type).toBe('text');
  });

  it('拒绝非 JSON 内容', () => {
    expect(() => parseTemplateJson('not json {{{')).toThrow('JSON');
  });

  it('拒绝 kind 不符的文件', () => {
    const json = JSON.stringify({ kind: 'other-tool.export', elements: [] });
    expect(() => parseTemplateJson(json)).toThrow('标签模板');
  });

  it('拒绝缺少 elements 的文件', () => {
    const json = JSON.stringify({ kind: 'even-tools.label-template', version: 1 });
    expect(() => parseTemplateJson(json)).toThrow('elements');
  });

  it('拒绝元素结构不完整的数据', () => {
    const json = JSON.stringify({
      kind: 'even-tools.label-template',
      elements: [{ type: 'text', content: '缺 id' }],
    });
    expect(() => parseTemplateJson(json)).toThrow('不完整');
  });
});

describe('exportTemplateJson / parseTemplateJson 往返', () => {
  it('导出再导入，元素原样还原', () => {
    // exportTemplateJson 会触发下载（document），仅在存在 DOM 的环境运行；
    // node 环境下跳过，用与导出相同的 JSON 结构手工构造往返
    const elements = [makeText('roundtrip')];
    const payload = {
      kind: 'even-tools.label-template',
      version: 1,
      name: '往返',
      exportedAt: new Date().toISOString(),
      elements,
    };
    const parsed = parseTemplateJson(JSON.stringify(payload));
    expect(parsed.elements).toEqual(elements);
    expect(parsed.name).toBe('往返');
  });
});
