import { describe, expect, it } from "vitest";
import { jsonToTypes, defaultJsonToTypesOptions } from "../utils/jsonToTypes";

describe("jsonToTypes 基础类型推断", () => {
  it("标量字段生成 interface", () => {
    const { code } = jsonToTypes({ name: "a", age: 1, active: true });
    expect(code).toContain("export interface RootObject {");
    expect(code).toContain("  name: string;");
    expect(code).toContain("  age: number;");
    expect(code).toContain("  active: boolean;");
  });

  it("嵌套对象按路径生成命名 interface", () => {
    const { code } = jsonToTypes({ user: { city: "x" } });
    expect(code).toContain("user: RootObjectUser;");
    expect(code).toContain("export interface RootObjectUser {");
    expect(code).toContain("  city: string;");
  });

  it("空数组推断为 unknown[]，空对象推断为 Record<string, unknown>", () => {
    const { code } = jsonToTypes({ arr: [], obj: {} });
    expect(code).toContain("arr: unknown[];");
    expect(code).toContain("obj: Record<string, unknown>;");
  });

  it("null 默认参与联合（T | null）", () => {
    const { code } = jsonToTypes({ a: null, b: 1 });
    expect(code).toContain("a: null;");
    expect(code).toContain("b: number;");
  });

  it("strip 模式忽略 null 字段", () => {
    const { code } = jsonToTypes({ a: null, b: 1 }, { nullHandling: "strip" });
    expect(code).not.toContain("a:");
    expect(code).toContain("b: number;");
  });
});

describe("jsonToTypes 数组合并", () => {
  it("数组内多对象字段取并集，缺失字段标记可选", () => {
    const { code } = jsonToTypes({ users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] });
    expect(code).toContain("users: RootObjectUsersItem[];");
    expect(code).toContain("export interface RootObjectUsersItem {");
    expect(code).toContain("  id: number;");
    expect(code).toContain("  name?: string;");
    expect(code).toContain("  email?: string;");
  });

  it("对象与标量混合数组生成 union 数组", () => {
    const { code } = jsonToTypes({ mixed: [{ x: 1 }, "s", 2] });
    expect(code).toContain("mixed: (RootObjectMixedItem | string | number)[];");
    expect(code).toContain("  x: number;");
  });

  it("嵌套数组合并生成嵌套 interface", () => {
    const { code } = jsonToTypes({ list: [[{ y: 1 }, { y: 2 }]] });
    expect(code).toContain("list: RootObjectListItemItem[][];");
    expect(code).toContain("export interface RootObjectListItemItem {");
    expect(code).toContain("y: number;");
  });
});

describe("jsonToTypes 字面量联合", () => {
  it("枚举样字符串推断为字面量联合", () => {
    const { code } = jsonToTypes({ roles: [{ role: "admin" }, { role: "user" }, { role: "admin" }] });
    expect(code).toContain('role: "admin" | "user";');
  });

  it("全部唯一字符串保持 string 类型", () => {
    const { code } = jsonToTypes({ items: [{ n: "a" }, { n: "b" }] });
    expect(code).toContain("n: string;");
  });

  it("关闭 literalUnions 后保持 string", () => {
    const { code } = jsonToTypes(
      { roles: [{ role: "admin" }, { role: "user" }, { role: "admin" }] },
      { literalUnions: false }
    );
    expect(code).toContain("role: string;");
  });

  it("字面量联合超过上限退化为 string", () => {
    const values = ["a", "b", "c", "d", "e", "f", "a"];
    const { code } = jsonToTypes({ items: values.map((v) => ({ k: v })) });
    expect(code).toContain("k: string;");
  });
});

describe("jsonToTypes 命名与渲染选项", () => {
  it("非法键名自动加引号", () => {
    const { code } = jsonToTypes({ "2a": 1, "full name": "x", ok_key: 1 });
    expect(code).toContain('"2a": number;');
    expect(code).toContain('"full name": string;');
    expect(code).toContain("ok_key: number;");
  });

  it("exportTypes=false 时无 export 关键字", () => {
    const { code } = jsonToTypes({ a: 1 }, { exportTypes: false });
    expect(code).toContain("interface RootObject {");
    expect(code).not.toContain("export");
  });

  it("optionalMode=none 时全部属性强制必填", () => {
    const { code } = jsonToTypes({ users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] }, { optionalMode: "none" });
    expect(code).toContain("name: string;");
    expect(code).toContain("email: string;");
    expect(code).not.toContain("?:");
  });

  it("optionalMode=all 时全部属性强制可选", () => {
    const { code } = jsonToTypes({ users: [{ id: 1, name: "a" }, { id: 2, email: "x@y" }] }, { optionalMode: "all" });
    expect(code).toContain("id?: number;");
    expect(code).toContain("name?: string;");
    expect(code).toContain("email?: string;");
  });

  it("optionalMode=all 同时作用于普通对象属性", () => {
    const { code } = jsonToTypes({ user: { city: "x" } }, { optionalMode: "all" });
    expect(code).toContain("city?: string;");
  });

  it("readonlyProps=true 时属性带 readonly", () => {
    const { code } = jsonToTypes({ a: 1 }, { readonlyProps: true });
    expect(code).toContain("  readonly a: number;");
  });

  it("rootName 自动 PascalCase 清洗", () => {
    const { code } = jsonToTypes({ a: 1 }, { rootName: "my api-resp" });
    expect(code).toContain("interface MyApiResp {");
  });

  it("数字开头的 rootName 加前缀", () => {
    const { code } = jsonToTypes({ a: 1 }, { rootName: "2nd" });
    expect(code).toContain("interface Type2nd {");
  });
});

describe("jsonToTypes 去重与非对象根", () => {
  it("相同形状的 interface 自动去重复用", () => {
    const { code } = jsonToTypes({ a: { x: 1 }, b: { x: 2 } });
    expect(code).toContain("a: RootObjectA;");
    expect(code).toContain("b: RootObjectA;");
    expect(code.match(/interface RootObjectA/g)?.length).toBe(1);
    expect(code).not.toContain("RootObjectB");
  });

  it("同名不同形状的 interface 追加序号", () => {
    const { code } = jsonToTypes({ "user-info": { x: 1 }, "user info": { y: 2 } });
    expect(code).toContain("interface RootObjectUserInfo {");
    expect(code).toContain("interface RootObjectUserInfo2 {");
  });

  it("对象数组根生成 type alias + 元素 interface", () => {
    const { code } = jsonToTypes([{ x: 1 }]);
    expect(code).toContain("export type RootObject = RootObjectItem[];");
    expect(code).toContain("export interface RootObjectItem {");
    expect(code).toContain("  x: number;");
  });

  it("标量根生成 type alias", () => {
    const { code } = jsonToTypes("hello");
    expect(code).toContain("export type RootObject = string;");
  });

  it("null 根生成 type alias", () => {
    const { code } = jsonToTypes(null);
    expect(code).toContain("export type RootObject = null;");
  });
});

describe("jsonToTypes 命名空间", () => {
  const data = { users: [{ id: 1, tags: [{ name: "x" }] }] };

  it("useNamespace 生成 declare namespace，名称独立于根类型名，子类型不带根名前缀", () => {
    const { code } = jsonToTypes(data, { useNamespace: true, rootName: "ApiResp", namespaceName: "Models" });
    expect(code).toContain("declare namespace Models {");
    expect(code).not.toContain("export namespace");
    expect(code).not.toContain("  namespace ");
    expect(code).toContain("export interface ApiResp {");
    expect(code).toContain("users: UsersItem[];");
    expect(code).toContain("interface UsersItem {");
    expect(code).toContain("tags: UsersItemTagsItem[];");
    expect(code).not.toContain("ApiRespUsersItem");
  });

  it("namespace 内部成员仍按 exportTypes 输出", () => {
    const { code } = jsonToTypes({ a: 1 }, { useNamespace: true, namespaceName: "NS", exportTypes: false });
    expect(code).toContain("declare namespace NS {");
    expect(code).not.toContain("export");
  });

  it("namespaceName 为空时回退根类型名", () => {
    const { code } = jsonToTypes({ a: 1 }, { useNamespace: true, rootName: "ApiResp", namespaceName: "  " });
    expect(code).toContain("declare namespace ApiResp {");
  });

  it("namespace 内子类型与根同名时自动避让，根类型保留原名", () => {
    const { code } = jsonToTypes({ apiResp: { x: 1 } }, { useNamespace: true, rootName: "ApiResp", namespaceName: "Models" });
    expect(code).toContain("namespace Models {");
    expect(code).toContain("export interface ApiResp {");
    expect(code).toContain("apiResp: ApiResp2;");
    expect(code).toContain("export interface ApiResp2 {");
  });

  it("namespace + 数组根生成无前缀的元素类型", () => {
    const { code } = jsonToTypes([{ x: 1 }], { useNamespace: true, rootName: "List", namespaceName: "Models" });
    expect(code).toContain("declare namespace Models {");
    expect(code).toContain("export type List = Item[];");
    expect(code).toContain("export interface Item {");
  });
});

describe("jsonToTypes 根层级", () => {
  it("rootLevel=2 跳过标量包装字段", () => {
    const resp = { code: 0, message: "ok", data: { list: [{ a: 1 }] } };
    const { code } = jsonToTypes(resp, { rootLevel: 2 });
    expect(code).toContain("list:");
    expect(code).not.toContain("code:");
    expect(code).not.toContain("message:");
  });

  it("rootLevel 深入数组取第一个元素", () => {
    const { code } = jsonToTypes([[{ x: 1 }, { y: 2 }]], { rootLevel: 2 });
    expect(code).toContain("export type RootObject = RootObjectItem[];");
    expect(code).toContain("x?: number;");
    expect(code).toContain("y?: number;");
  });

  it("rootLevel 超出深度时停在最深对象层", () => {
    const { code } = jsonToTypes({ a: { b: 1 } }, { rootLevel: 5 });
    expect(code).toContain("b: number;");
  });

  it("rootLevel=1 保持默认行为", () => {
    const { code } = jsonToTypes({ code: 0, data: { a: 1 } });
    expect(code).toContain("code: number;");
    expect(code).toContain("data: RootObjectData;");
  });
});

describe("jsonToTypes 默认选项", () => {
  it("默认选项符合预期", () => {
    expect(defaultJsonToTypesOptions).toEqual({
      rootName: "RootObject",
      useNamespace: false,
      namespaceName: "NS",
      rootLevel: 1,
      exportTypes: true,
      readonlyProps: false,
      optionalMode: "auto",
      literalUnions: true,
      nullHandling: "union",
      propOrder: "original",
      withJsdoc: false,
    });
  });

  it("typeCount 统计生成的类型声明数量", () => {
    const r1 = jsonToTypes({ a: { x: 1 } });
    expect(r1.typeCount).toBe(2);
    const r2 = jsonToTypes("s");
    expect(r2.typeCount).toBe(1);
  });
});
