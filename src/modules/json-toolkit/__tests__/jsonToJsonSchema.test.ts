import { describe, expect, it } from "vitest";
import { jsonToJsonSchema } from "../utils/jsonToJsonSchema";

const parse = (code: string): Record<string, any> => JSON.parse(code);

describe("jsonToJsonSchema 基础推断", () => {
  it("根 schema 内联输出，含 $schema 与 title", () => {
    const { code, defCount } = jsonToJsonSchema({ name: "a", age: 1 });
    const schema = parse(code);
    expect(schema.$schema).toBe("http://json-schema.org/draft-07/schema#");
    expect(schema.title).toBe("RootObject");
    expect(schema.type).toBe("object");
    expect(schema.properties.name).toEqual({ type: "string" });
    expect(schema.required).toEqual(["name", "age"]);
    expect(defCount).toBe(0);
  });

  it("嵌套对象进入 $defs 并以 $ref 引用", () => {
    const { code } = jsonToJsonSchema({ user: { city: "x" } });
    const schema = parse(code);
    expect(schema.properties.user).toEqual({ $ref: "#/$defs/RootObjectUser" });
    expect(schema.$defs.RootObjectUser).toEqual({
      type: "object",
      properties: { city: { type: "string" } },
      required: ["city"],
    });
  });

  it("数组合并形状：缺失字段不进 required", () => {
    const { code } = jsonToJsonSchema({ users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] });
    const schema = parse(code);
    expect(schema.properties.users).toEqual({ type: "array", items: { $ref: "#/$defs/RootObjectUsersItem" } });
    expect(schema.$defs.RootObjectUsersItem.required).toEqual(["id"]);
    expect(schema.$defs.RootObjectUsersItem.properties.name).toEqual({ type: "string" });
  });

  it("null 联合并入 type 数组", () => {
    const { code } = jsonToJsonSchema({ items: [{ a: null }, { a: 1 }] });
    const schema = parse(code);
    expect(schema.$defs.RootObjectItemsItem.properties.a).toEqual({ type: ["number", "null"] });
  });

  it("nullHandling=strip 忽略 null 字段", () => {
    const { code } = jsonToJsonSchema({ a: null, b: 1 }, { nullHandling: "strip" });
    const schema = parse(code);
    expect(schema.properties.a).toBeUndefined();
    expect(schema.properties.b).toEqual({ type: "number" });
  });
});

describe("jsonToJsonSchema 枚举与联合", () => {
  it("枚举样字符串生成 enum", () => {
    const { code } = jsonToJsonSchema({ roles: [{ role: "admin" }, { role: "user" }, { role: "admin" }] });
    const schema = parse(code);
    expect(schema.$defs.RootObjectRolesItem.properties.role).toEqual({ type: "string", enum: ["admin", "user"] });
  });

  it("混合基础类型生成 type 数组", () => {
    const { code } = jsonToJsonSchema({ items: [{ v: 1 }, { v: "s" }] });
    const schema = parse(code);
    expect(schema.$defs.RootObjectItemsItem.properties.v).toEqual({ type: ["number", "string"] });
  });

  it("复杂对象混合生成 anyOf", () => {
    const { code } = jsonToJsonSchema({ items: [{ v: { x: 1 } }, { v: 2 }] });
    const schema = parse(code);
    expect(schema.$defs.RootObjectItemsItem.properties.v.anyOf).toBeDefined();
  });

  it("字面量联合超过上限退化为 string", () => {
    const values = ["a", "b", "c", "d", "e", "f", "a"];
    const { code } = jsonToJsonSchema({ items: values.map((v) => ({ k: v })) });
    const schema = parse(code);
    expect(schema.$defs.RootObjectItemsItem.properties.k).toEqual({ type: "string" });
  });
});

describe("jsonToJsonSchema 选项", () => {
  it("optionalMode=all 无 required，none 全部必填", () => {
    const data = { users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] };
    const all = parse(jsonToJsonSchema(data, { optionalMode: "all" }).code);
    expect(all.$defs.RootObjectUsersItem.required).toBeUndefined();
    const none = parse(jsonToJsonSchema(data, { optionalMode: "none" }).code);
    expect(none.$defs.RootObjectUsersItem.required).toEqual(["id", "name", "email"]);
  });

  it("propOrder=alpha 排序 properties 键", () => {
    const { code } = jsonToJsonSchema({ b: 1, a: 2 }, { propOrder: "alpha" });
    const schema = parse(code);
    expect(Object.keys(schema.properties)).toEqual(["a", "b"]);
  });

  it("rootLevel 解包包装层", () => {
    const resp = { code: 0, message: "ok", data: { list: [{ a: 1 }] } };
    const { code } = jsonToJsonSchema(resp, { rootLevel: 2 });
    const schema = parse(code);
    expect(schema.properties.list).toBeDefined();
    expect(schema.properties.code).toBeUndefined();
  });

  it("空数组 items 为空 schema，空对象 properties 为空", () => {
    const { code } = jsonToJsonSchema({ arr: [], obj: {} });
    const schema = parse(code);
    expect(schema.properties.arr).toEqual({ type: "array", items: {} });
    expect(schema.properties.obj).toEqual({ type: "object", properties: {} });
  });
});
