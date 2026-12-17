import { describe, expect, it } from "vitest";
import { jsonToTypes, collectTypeWarnings } from "../utils/jsonToTypes";

describe("jsonToTypes 属性排序", () => {
  it("propOrder=alpha 按字母排序", () => {
    const { code } = jsonToTypes({ zebra: 1, apple: 2, mango: { b: 1, a: 2 } }, { propOrder: "alpha" });
    const rootBlock = code.slice(code.indexOf("interface RootObject"), code.indexOf("interface Mango"));
    const indexApple = rootBlock.indexOf("apple:");
    const indexZebra = rootBlock.indexOf("zebra:");
    expect(indexApple).toBeLessThan(indexZebra);
    expect(rootBlock.indexOf("a:")).toBeLessThan(rootBlock.indexOf("b:"));
  });

  it("propOrder=requiredFirst 可选字段沉底", () => {
    const { code } = jsonToTypes({ items: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] }, { propOrder: "requiredFirst" });
    const itemBlock = code.slice(code.indexOf("interface RootObjectItemsItem"));
    const indexId = itemBlock.indexOf("id:");
    const indexName = itemBlock.indexOf("name?:");
    const indexEmail = itemBlock.indexOf("email?:");
    expect(indexId).toBeLessThan(indexName);
    expect(indexName).toBeLessThan(indexEmail);
  });

  it("默认 original 保持首次出现顺序", () => {
    const { code } = jsonToTypes({ zebra: 1, apple: 2 });
    expect(code.indexOf("zebra:")).toBeLessThan(code.indexOf("apple:"));
  });
});

describe("jsonToTypes JSDoc 注释", () => {
  it("根类型与字段生成注释（字段含示例值）", () => {
    const { code } = jsonToTypes({ name: "张三", tags: ["x"] }, { withJsdoc: true });
    expect(code).toContain("/** 根类型：由 JSON 示例生成 */");
    expect(code).toContain("/** 示例：\"张三\" */");
    expect(code).toContain('name: string;');
  });

  it("withJsdoc=false 无注释", () => {
    const { code } = jsonToTypes({ name: "张三" });
    expect(code).not.toContain("/**");
  });

  it("长示例值截断", () => {
    const { code } = jsonToTypes({ text: "a".repeat(80) }, { withJsdoc: true });
    expect(code).toContain("…");
    expect(code).not.toContain("a".repeat(80));
  });
});

describe("collectTypeWarnings 质量提示", () => {
  it("数组内同字段类型不一致生成警告", () => {
    const warnings = collectTypeWarnings({ list: [{ v: 1 }, { v: "s" }] });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('"v"');
    expect(warnings[0]).toContain("number / string");
  });

  it("超出安全整数范围生成警告", () => {
    const unsafe = Number.MAX_SAFE_INTEGER + 1; // 2^53，运行时已丢失精度
    const warnings = collectTypeWarnings({ id: unsafe });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("安全整数");
  });

  it("正常数据无警告", () => {
    expect(collectTypeWarnings({ a: 1, b: "x", c: [{ d: true }] })).toHaveLength(0);
  });

  it("rootLevel 解包后按目标层收集", () => {
    const resp = { code: Number.MAX_SAFE_INTEGER + 1, data: { id: 1 } };
    expect(collectTypeWarnings(resp, 1)).toHaveLength(1);
    expect(collectTypeWarnings(resp, 2)).toHaveLength(0);
  });

  it("相同警告去重且数量有上限", () => {
    const list = Array.from({ length: 30 }, () => ({ v: 1 }));
    const warnings = collectTypeWarnings({ list, list2: [{ v: "s" }, { v: 2 }] }, 1, 3);
    expect(warnings.length).toBeLessThanOrEqual(3);
  });
});
