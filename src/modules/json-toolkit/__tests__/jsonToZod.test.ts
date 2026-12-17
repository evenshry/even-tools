import { describe, expect, it } from "vitest";
import { jsonToZod } from "../utils/jsonToZod";

describe("jsonToZod 基础推断", () => {
  it("标量字段生成 z.object 与 z.infer 类型别名", () => {
    const { code, schemaCount } = jsonToZod({ name: "a", age: 1, active: true });
    expect(code).toContain('import { z } from "zod";');
    expect(code).toContain("export const RootObjectSchema = z.object({");
    expect(code).toContain("  name: z.string(),");
    expect(code).toContain("  age: z.number(),");
    expect(code).toContain("  active: z.boolean(),");
    expect(code).toContain("export type RootObject = z.infer<typeof RootObjectSchema>;");
    expect(schemaCount).toBe(1);
  });

  it("嵌套对象生成命名 Schema 并引用", () => {
    const { code } = jsonToZod({ user: { city: "x" } });
    expect(code).toContain("user: RootObjectUserSchema,");
    expect(code).toContain("export const RootObjectUserSchema = z.object({");
    expect(code).toContain("export type RootObjectUser = z.infer<typeof RootObjectUserSchema>;");
  });

  it("空数组 z.array(z.unknown())，空对象 z.record(z.unknown())", () => {
    const { code } = jsonToZod({ arr: [], obj: {} });
    expect(code).toContain("arr: z.array(z.unknown()),");
    expect(code).toContain("obj: z.record(z.unknown()),");
  });

  it("null 生成 z.null()，可选字段 .optional()", () => {
    const { code } = jsonToZod({ users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] });
    expect(code).toContain("users: z.array(RootObjectUsersItemSchema),");
    expect(code).toContain("name: z.string().optional(),");
    expect(code).toContain("email: z.string().optional(),");
    expect(code).toContain("id: z.number(),");
  });

  it("null 联合生成 .nullable()", () => {
    const { code } = jsonToZod({ items: [{ a: null }, { a: 1 }] });
    expect(code).toContain("a: z.number().nullable(),");
  });

  it("nullHandling=strip 忽略 null 字段", () => {
    const { code } = jsonToZod({ a: null, b: 1 }, { nullHandling: "strip" });
    expect(code).not.toContain("a:");
    expect(code).toContain("b: z.number(),");
  });
});

describe("jsonToZod 枚举与联合", () => {
  it("枚举样字符串生成 z.enum", () => {
    const { code } = jsonToZod({ roles: [{ role: "admin" }, { role: "user" }, { role: "admin" }] });
    expect(code).toContain('role: z.enum(["admin", "user"]),');
  });

  it("混合类型生成 z.union", () => {
    const { code } = jsonToZod({ items: [{ v: 1 }, { v: "s" }] });
    expect(code).toContain("v: z.union([z.number(), z.string()]),");
  });

  it("对象与标量混合数组生成 z.union 数组", () => {
    const { code } = jsonToZod({ mixed: [{ x: 1 }, "s", 2] });
    expect(code).toContain("mixed: z.array(z.union([RootObjectMixedItemSchema, z.string(), z.number()])),");
  });

  it("字面量联合超过上限退化为 z.string()", () => {
    const values = ["a", "b", "c", "d", "e", "f", "a"];
    const { code } = jsonToZod({ items: values.map((v) => ({ k: v })) });
    expect(code).toContain("k: z.string(),");
  });
});

describe("jsonToZod 选项", () => {
  it("optionalMode=all 全部 optional，none 全部必填", () => {
    const data = { users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] };
    const all = jsonToZod(data, { optionalMode: "all" });
    expect(all.code).toContain("id: z.number().optional(),");
    const none = jsonToZod(data, { optionalMode: "none" });
    expect(none.code).toContain("email: z.string(),");
    expect(none.code).not.toContain(".optional()");
  });

  it("propOrder=alpha 按字母排序", () => {
    const { code } = jsonToZod({ b: 1, a: 2 }, { propOrder: "alpha" });
    const indexB = code.indexOf("b: z.number()");
    const indexA = code.indexOf("a: z.number()");
    expect(indexA).toBeGreaterThan(-1);
    expect(indexA).toBeLessThan(indexB);
  });

  it("rootLevel 解包包装层", () => {
    const resp = { code: 0, message: "ok", data: { list: [{ a: 1 }] } };
    const { code } = jsonToZod(resp, { rootLevel: 2 });
    expect(code).toContain("list:");
    expect(code).not.toContain("code: z.number()");
  });

  it("根层级名称自动避让根 Schema 保留名", () => {
    const { code } = jsonToZod({ rootObject: { x: 1 } });
    expect(code).toContain("rootObject: RootObjectRootObjectSchema,");
    expect(code).toContain("export const RootObjectSchema = z.object({");
  });
});
