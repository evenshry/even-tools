// JSON → JSON Schema (draft-07) 生成器
// - 根 schema 内联输出，嵌套对象形状进入 $defs 并以 $ref 引用
// - 数组内多对象合并形状，缺失字段不进 required
// - 枚举样字符串生成 enum，混合基础类型生成 type 数组，null 联合并入 type 数组

import { enumLikeStrings, type PropOrder } from "./typeGenShared";
import { sanitizeTypeName } from "./jsonToTypes";

export interface JsonToJsonSchemaOptions {
  rootName: string;
  rootLevel: number;
  optionalMode: "auto" | "all" | "none";
  literalUnions: boolean;
  nullHandling: "union" | "strip";
  propOrder: PropOrder;
}

export const defaultJsonToJsonSchemaOptions: JsonToJsonSchemaOptions = {
  rootName: "RootObject",
  rootLevel: 1,
  optionalMode: "auto",
  literalUnions: true,
  nullHandling: "union",
  propOrder: "original",
};

export interface JsonToJsonSchemaResult {
  code: string;
  defCount: number;
}

type SchemaNode = Record<string, unknown>;

// 对象形状的统一表达：普通对象为单值条目，合并形状为多值条目
interface ShapeEntry {
  key: string;
  values: unknown[]; // 该字段出现的所有值（合并形状）或单值（普通对象）
  total: number; // 对象总数（合并时为元素数，普通对象为 1）
}

class DefRegistry {
  readonly defs: Array<{ name: string; node: SchemaNode }> = [];
  private readonly byName = new Set<string>();
  private readonly byShape = new Map<string, SchemaNode>();
  private reserved = new Set<string>();

  reserve(...names: string[]): void {
    names.forEach((name) => this.reserved.add(name));
  }

  // 注册命名形状，返回 $ref 节点；相同形状直接复用
  acquire(name: string, node: SchemaNode): SchemaNode {
    const shape = JSON.stringify(node);
    const existing = this.byShape.get(shape);
    if (existing) return existing;

    let finalName = name;
    let counter = 2;
    while (this.byName.has(finalName) || this.reserved.has(finalName)) {
      finalName = `${name}${counter}`;
      counter += 1;
    }
    this.defs.push({ name: finalName, node });
    this.byName.add(finalName);
    this.byShape.set(shape, node);
    return { $ref: `#/$defs/${finalName}` };
  }
}

interface InferContext {
  registry: DefRegistry;
  options: JsonToJsonSchemaOptions;
}

const primitiveType = (value: unknown): string | null => {
  if (typeof value === "string") return "string";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return null;
};

// 子类型命名：父名 + 首字母大写的键名（非法字符剔除，空则回退 Field）
const childHint = (parent: string, key: string): string =>
  `${parent}${key.charAt(0).toUpperCase()}${key.slice(1).replace(/[^\w$]/g, "") || "Field"}`;

const inferNode = (value: unknown, hint: string, ctx: InferContext): SchemaNode => {
  if (value === null) return { type: "null" };
  const prim = primitiveType(value);
  if (prim) return { type: prim };

  if (Array.isArray(value)) {
    if (value.length === 0) return { type: "array", items: {} };
    return { type: "array", items: mergeItems(value, `${hint}Item`, ctx) };
  }

  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).length === 0) return { type: "object", properties: {} };
  // 普通对象：单值条目（除非 optionalMode=all，否则不产生可选）
  const entries: ShapeEntry[] = Object.entries(obj).map(([key, v]) => ({ key, values: [v], total: 1 }));
  return ctx.registry.acquire(hint, buildObjectNode(entries, ctx, hint));
};

// 合并数组内多个对象的形状：字段取并集
const mergeItems = (items: unknown[], hint: string, ctx: InferContext): SchemaNode => {
  const objects = items.filter(
    (it): it is Record<string, unknown> => it !== null && typeof it === "object" && !Array.isArray(it)
  );
  const others = items.filter((it) => it === null || typeof it !== "object" || Array.isArray(it));

  const parts: SchemaNode[] = [];
  if (objects.length > 0) {
    const map = new Map<string, unknown[]>();
    for (const obj of objects) {
      for (const [key, value] of Object.entries(obj)) {
        const vals = map.get(key);
        if (vals) vals.push(value);
        else map.set(key, [value]);
      }
    }
    const entries: ShapeEntry[] = [...map.entries()].map(([key, values]) => ({ key, values, total: objects.length }));
    parts.push(ctx.registry.acquire(hint, buildObjectNode(entries, ctx, hint)));
  }
  for (const it of others) {
    const node = inferNode(it, `${hint}Item`, ctx);
    if (!parts.some((p) => JSON.stringify(p) === JSON.stringify(node))) parts.push(node);
  }
  if (parts.length === 1) return parts[0];
  return { anyOf: parts };
};

const buildObjectNode = (entries: ShapeEntry[], ctx: InferContext, childBase: string): SchemaNode => {
  const { options } = ctx;
  const properties: Record<string, SchemaNode> = {};
  const required: string[] = [];

  for (const entry of entries) {
    const present = options.nullHandling === "strip" ? entry.values.filter((v) => v !== null) : entry.values;
    if (present.length === 0) continue; // strip 后无值，跳过字段
    const optional =
      options.optionalMode === "all" ? true : options.optionalMode === "none" ? false : present.length < entry.total;
    properties[entry.key] = valuesNode(present, childHint(childBase, entry.key), ctx);
    if (!optional) required.push(entry.key);
  }

  const node: SchemaNode = { type: "object", properties };
  if (required.length > 0 && options.optionalMode !== "all") node.required = required;
  return node;
};

// 字段值列表 → schema 节点：处理字面量枚举、混合类型与 null 联合
const valuesNode = (values: unknown[], hint: string, ctx: InferContext): SchemaNode => {
  const { options } = ctx;
  const hasNull = values.some((v) => v === null);
  const present = values.filter((v) => v !== null);
  if (present.length === 0) return { type: "null" };

  let node: SchemaNode;
  const distinct = options.literalUnions ? enumLikeStrings(present) : null;
  if (distinct) {
    node = { type: "string", enum: distinct };
  } else {
    node = unionNode(present, hint, ctx);
  }

  // null 联合并入 type 数组，复杂结构时用 anyOf 包裹
  if (hasNull) {
    const type = node.type;
    if (typeof type === "string") return { ...node, type: [type, "null"] };
    if (Array.isArray(type)) return { ...node, type: [...type, "null"] };
    return { anyOf: [node, { type: "null" }] };
  }
  return node;
};

// 值列表的联合节点：同种基础类型合并 type 数组，否则 anyOf
const unionNode = (values: unknown[], hint: string, ctx: InferContext): SchemaNode => {
  const hasComplex = values.some((v) => v !== null && typeof v === "object");
  if (!hasComplex) {
    const types = [...new Set(values.map((v) => primitiveType(v)).filter((t): t is string => t !== null))];
    if (types.length === 1) return { type: types[0] };
    return { type: types };
  }

  const parts: SchemaNode[] = [];
  for (const v of values) {
    const node = inferNode(v, hint, ctx);
    if (!parts.some((p) => JSON.stringify(p) === JSON.stringify(node))) parts.push(node);
  }
  if (parts.length === 1) return parts[0];
  return { anyOf: parts };
};

// 与 jsonToTypes 保持一致的根层级解包规则
const unwrapToLevel = (value: unknown, level: number): unknown => {
  let current = value;
  for (let depth = 1; depth < level; depth++) {
    if (Array.isArray(current)) {
      if (current.length === 0) break;
      current = current[0];
    } else if (current !== null && typeof current === "object") {
      const compound = Object.entries(current as Record<string, unknown>).find(
        ([, v]) => v !== null && typeof v === "object"
      );
      if (!compound) break;
      current = compound[1];
    } else {
      break;
    }
  }
  return current;
};

// properties 键排序：alpha 字母序 / requiredFirst 必填优先（依赖 required 列表）
const sortObjectKeys = (node: SchemaNode, order: PropOrder): SchemaNode => {
  const properties = node.properties as Record<string, SchemaNode> | undefined;
  if (!properties || order === "original") return node;
  const required = (node.required as string[] | undefined) ?? [];
  const keys = Object.keys(properties);
  let sorted = keys;
  if (order === "alpha") {
    sorted = keys.sort((a, b) => a.localeCompare(b));
  } else {
    sorted = [...keys.filter((k) => required.includes(k)), ...keys.filter((k) => !required.includes(k))];
  }
  const sortedProps: Record<string, SchemaNode> = {};
  for (const k of sorted) sortedProps[k] = properties[k];
  return { ...node, properties: sortedProps };
};

export const jsonToJsonSchema = (data: unknown, options: Partial<JsonToJsonSchemaOptions> = {}): JsonToJsonSchemaResult => {
  const opts: JsonToJsonSchemaOptions = { ...defaultJsonToJsonSchemaOptions, ...options };
  const registry = new DefRegistry();
  const ctx: InferContext = { registry, options: opts };
  const rootName = sanitizeTypeName(opts.rootName);
  const target = unwrapToLevel(data, Math.max(1, Math.floor(opts.rootLevel)));

  registry.reserve(rootName);
  // 根 schema 内联输出（不走 $def 注册）；仅非对象根走 inferNode
  let rootNode: SchemaNode;
  if (target !== null && typeof target === "object" && !Array.isArray(target)) {
    const obj = target as Record<string, unknown>;
    const entries: ShapeEntry[] = Object.entries(obj).map(([key, value]) => ({ key, values: [value], total: 1 }));
    rootNode = sortObjectKeys(buildObjectNode(entries, ctx, rootName), opts.propOrder);
  } else {
    rootNode = sortObjectKeys(inferNode(target, rootName, ctx), opts.propOrder);
  }

  const root: SchemaNode = {
    $schema: "http://json-schema.org/draft-07/schema#",
    title: rootName,
    ...rootNode,
  };
  if (registry.defs.length > 0) {
    root.$defs = Object.fromEntries(registry.defs.map((d) => [d.name, d.node]));
  }

  return {
    code: JSON.stringify(root, null, 2),
    defCount: registry.defs.length,
  };
};
