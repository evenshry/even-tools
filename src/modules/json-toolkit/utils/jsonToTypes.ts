// JSON → TypeScript 类型定义生成器
// 核心策略（对齐主流 JSON→TS 工具的现代 TS 最佳实践）：
// - 对象生成 interface，嵌套对象按路径 PascalCase 命名
// - 数组内多对象合并形状：字段取并集，缺失字段标记可选（?）
// - 枚举样字符串自动推断为字面量联合类型
// - null 默认参与联合（T | null），可切换为忽略
// - 相同形状的 interface 自动去重复用；非法键名自动加引号
// - 支持属性排序（原序/字母序/必填优先）与 JSDoc 注释（根说明 + 字段示例值）

import { enumLikeStrings, formatObjectKey, pascalTypeName, sortProps, type PropOrder } from "./typeGenShared";

export interface JsonToTypesOptions {
  rootName: string; // 根类型名
  useNamespace: boolean; // 用 declare namespace 包裹（环境声明，不加 export），子类型不带根名前缀
  namespaceName: string; // namespace 名称（独立于根类型名，为空时回退根类型名）
  rootLevel: number; // 根类型取第 N 层数据（1 = 完整 JSON）
  exportTypes: boolean; // 是否带 export 关键字（namespace 本身永不带 export）
  readonlyProps: boolean; // 属性是否加 readonly
  optionalMode: "auto" | "all" | "none"; // 可选性：按数组合并自动推断 / 全部可选 / 全部必填
  literalUnions: boolean; // 枚举样字符串是否推断为字面量联合
  nullHandling: "union" | "strip"; // null：参与联合 / 直接忽略
  propOrder: PropOrder; // 属性排序
  withJsdoc: boolean; // 生成 JSDoc 注释
}

export const defaultJsonToTypesOptions: JsonToTypesOptions = {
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
};

export interface JsonToTypesResult {
  code: string;
  typeCount: number; // 生成的类型声明数量（interface + type alias）
}

// 类型/namespace 名称清洗：PascalCase + 合法标识符，供生成器与导出文件名共用
export const sanitizeTypeName = (name: string): string => pascalTypeName(name) || "RootObject";

interface PropDef {
  key: string; // 原始键名
  quotedKey: string; // 合法标识符或带引号形式
  type: string; // 类型表达式
  optional: boolean;
  example?: string; // 示例值预览（withJsdoc 时输出为注释）
}

interface InterfaceDef {
  name: string;
  props: PropDef[];
}

interface InferContext {
  registry: TypeRegistry;
  options: JsonToTypesOptions;
}

class TypeRegistry {
  readonly defs: InterfaceDef[] = [];
  private readonly byName = new Set<string>();
  private readonly byShape = new Map<string, InterfaceDef>();
  // 预留的名字：子类型命名时避让（根类型与 namespace 名称）
  private reserved = new Set<string>();

  reserveRoot(...names: string[]): void {
    names.forEach((name) => this.reserved.add(name));
  }

  // 子类型注册：名字与已有定义或根类型预留名冲突时追加序号；形状一致则复用已有定义
  acquire(name: string, props: PropDef[]): InterfaceDef {
    const shape = props.map((p) => `${p.key}\u0000${p.optional ? "1" : "0"}\u0000${p.type}`).join("\u0001");
    const existing = this.byShape.get(shape);
    if (existing) return existing;

    let finalName = name;
    let counter = 2;
    while (this.byName.has(finalName) || this.reserved.has(finalName)) {
      finalName = `${name}${counter}`;
      counter += 1;
    }
    const def: InterfaceDef = { name: finalName, props };
    this.defs.push(def);
    this.byName.add(finalName);
    this.byShape.set(shape, def);
    return def;
  }

  // 根类型注册：始终使用预留名（形状去重只针对子类型）
  claimRoot(name: string, props: PropDef[]): InterfaceDef {
    const def: InterfaceDef = { name, props };
    this.defs.push(def);
    this.byName.add(name);
    return def;
  }
}

// 示例值预览：JSON 序列化后截断，用于 JSDoc 注释
const previewValue = (value: unknown): string => {
  try {
    const text = JSON.stringify(value) ?? "null";
    return text.length > 48 ? `${text.slice(0, 48)}…` : text;
  } catch {
    return "…";
  }
};

const inferType = (value: unknown, hint: string, ctx: InferContext): string => {
  if (value === null) return "null";
  switch (typeof value) {
    case "string":
      return "string";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "object": {
      if (Array.isArray(value)) return inferArrayType(value, hint, ctx);
      const obj = value as Record<string, unknown>;
      if (Object.keys(obj).length === 0) return "Record<string, unknown>";
      return buildInterface(obj, hint, ctx).name;
    }
    default:
      return "unknown";
  }
};

// 收集对象属性的类型定义（base 为子类型命名前缀，namespace 模式下为空）
const buildProps = (obj: Record<string, unknown>, base: string, ctx: InferContext): PropDef[] => {
  const { options } = ctx;
  const props: PropDef[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (options.nullHandling === "strip" && value === null) continue;
    const type = inferType(value, `${base}${pascalTypeName(key) || "Field"}`, ctx);
    props.push({
      key,
      quotedKey: formatObjectKey(key),
      type,
      optional: options.optionalMode === "all",
      example: options.withJsdoc ? previewValue(value) : undefined,
    });
  }
  return sortProps(props, options.propOrder);
};

const buildInterface = (obj: Record<string, unknown>, hint: string, ctx: InferContext, childBase?: string): InterfaceDef => {
  return ctx.registry.acquire(hint, buildProps(obj, childBase ?? hint, ctx));
};

const inferArrayType = (items: unknown[], hint: string, ctx: InferContext): string => {
  if (items.length === 0) return "unknown[]";

  const objects: Record<string, unknown>[] = [];
  const otherTypes: string[] = [];
  for (const item of items) {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      objects.push(item as Record<string, unknown>);
    } else {
      const t = inferType(item, `${hint}Item`, ctx);
      if (!otherTypes.includes(t)) otherTypes.push(t);
    }
  }

  const parts: string[] = [];
  if (objects.length > 0) {
    parts.push(mergeObjects(objects, `${hint}Item`, ctx).name);
  }
  for (const t of otherTypes) parts.push(t);

  if (parts.length === 1) return `${parts[0]}[]`;
  return `(${parts.join(" | ")})[]`;
};

// 合并数组内多个对象的形状：字段取并集，缺失字段标可选
const mergeObjects = (objects: Record<string, unknown>[], hint: string, ctx: InferContext): InterfaceDef => {
  const { options } = ctx;
  const keys: string[] = [];
  const valuesByKey = new Map<string, unknown[]>();
  for (const obj of objects) {
    for (const [key, value] of Object.entries(obj)) {
      let vals = valuesByKey.get(key);
      if (!vals) {
        vals = [];
        valuesByKey.set(key, vals);
        keys.push(key);
      }
      vals.push(value);
    }
  }

  const props: PropDef[] = keys.map((key) => {
    const raw = valuesByKey.get(key)!;
    const present = options.nullHandling === "strip" ? raw.filter((v) => v !== null) : raw;
    const childHint = `${hint}${pascalTypeName(key) || "Field"}`;
    const type = present.length === 0 ? "null" : unionFromValues(present, childHint, ctx);
    const optional =
      options.optionalMode === "all" ? true : options.optionalMode === "none" ? false : present.length < objects.length;
    return {
      key,
      quotedKey: formatObjectKey(key),
      type,
      optional,
      example: options.withJsdoc && present.length > 0 ? previewValue(present[0]) : undefined,
    };
  });

  return ctx.registry.acquire(hint, sortProps(props, options.propOrder));
};

const unionFromValues = (values: unknown[], hint: string, ctx: InferContext): string => {
  // 枚举样字符串：值有重复且种类少时推断为字面量联合
  if (ctx.options.literalUnions) {
    const distinct = enumLikeStrings(values);
    if (distinct) {
      return distinct.map((s) => JSON.stringify(s)).join(" | ");
    }
  }
  const types: string[] = [];
  for (const v of values) {
    const t = inferType(v, hint, ctx);
    if (!types.includes(t)) types.push(t);
  }
  return types.length > 0 ? types.join(" | ") : "null";
};

const renderInterface = (def: InterfaceDef, opts: JsonToTypesOptions, isRoot = false): string => {
  const kw = opts.exportTypes ? "export interface" : "interface";
  const head: string[] = [];
  if (opts.withJsdoc && isRoot) head.push("/** 根类型：由 JSON 示例生成 */");
  if (def.props.length === 0) return [...head, `${kw} ${def.name} {}`].join("\n");
  const lines = def.props.map((p) => {
    const doc = opts.withJsdoc && p.example !== undefined ? `  /** 示例：${p.example} */\n` : "";
    return `${doc}  ${opts.readonlyProps ? "readonly " : ""}${p.quotedKey}${p.optional ? "?" : ""}: ${p.type};`;
  });
  return [...head, `${kw} ${def.name} {`, ...lines, "}"].join("\n");
};

// 根层级解包：从第 1 层向下深入 N-1 层
// 对象层取第一个对象/数组字段（跳过 code、message 等标量包装），数组层取第一个元素；无复合字段或超出深度时停止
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

const indentBlock = (code: string): string =>
  code
    .split("\n")
    .map((line) => (line ? `  ${line}` : line))
    .join("\n");

export const jsonToTypes = (data: unknown, options: Partial<JsonToTypesOptions> = {}): JsonToTypesResult => {
  const opts: JsonToTypesOptions = { ...defaultJsonToTypesOptions, ...options };
  const registry = new TypeRegistry();
  const ctx: InferContext = { registry, options: opts };
  const rootHint = sanitizeTypeName(opts.rootName);
  // namespace 名称独立设置，为空时回退根类型名
  const nsName = opts.namespaceName.trim() ? sanitizeTypeName(opts.namespaceName.trim()) : rootHint;
  const target = unwrapToLevel(data, Math.max(1, Math.floor(opts.rootLevel)));

  // namespace 模式下子类型命名不带根名前缀
  const childBase = opts.useNamespace ? "" : rootHint;
  registry.reserveRoot(rootHint, nsName);

  const segments: string[] = [];
  if (target !== null && typeof target === "object" && !Array.isArray(target)) {
    const rootDef = registry.claimRoot(rootHint, buildProps(target as Record<string, unknown>, childBase, ctx));
    segments.push(renderInterface(rootDef, opts, true));
    for (const def of registry.defs) {
      if (def !== rootDef) segments.push(renderInterface(def, opts));
    }
  } else {
    const expr = inferType(target, childBase, ctx);
    segments.push(`${opts.exportTypes ? "export type" : "type"} ${rootHint} = ${expr};`);
    for (const def of registry.defs) {
      segments.push(renderInterface(def, opts));
    }
  }

  const inner = segments.join("\n\n");
  const code = opts.useNamespace ? `declare namespace ${nsName} {\n${indentBlock(inner)}\n}` : inner;
  return { code, typeCount: segments.length };
};

// 质量警告收集：独立遍历原始 JSON（不影响生成结果）
// - 数组内多对象同字段出现不同基础类型 → 提示统一
// - 数值超出 JS 安全整数范围（±2^53-1）→ 提示改用 string
export const collectTypeWarnings = (data: unknown, rootLevel = 1, maxCount = 10): string[] => {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const push = (message: string) => {
    if (warnings.length >= maxCount || seen.has(message)) return;
    seen.add(message);
    warnings.push(message);
  };

  const walk = (value: unknown, path: string) => {
    if (warnings.length >= maxCount) return;
    if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      push(`字段 ${path} 的数值超出 JS 安全整数范围（±2^53-1），可能丢失精度，建议后端改为 string`);
      return;
    }
    if (value === null || typeof value !== "object") return;

    if (Array.isArray(value)) {
      const objects = value.filter(
        (it): it is Record<string, unknown> => it !== null && typeof it === "object" && !Array.isArray(it)
      );
      if (objects.length > 1) {
        // 按字段收集出现的基础类型种类（忽略 null）
        const kindsByKey = new Map<string, Set<string>>();
        for (const obj of objects) {
          for (const [k, v] of Object.entries(obj)) {
            if (v === null) continue;
            const kind = typeof v === "object" ? (Array.isArray(v) ? "array" : "object") : typeof v;
            let set = kindsByKey.get(k);
            if (!set) {
              set = new Set();
              kindsByKey.set(k, set);
            }
            set.add(kind);
          }
        }
        for (const [k, kinds] of kindsByKey) {
          if (kinds.size > 1) {
            push(`数组 ${path} 内字段 "${k}" 类型不一致：${[...kinds].join(" / ")}（已生成联合类型，建议统一）`);
          }
        }
      }
      value.forEach((it, i) => walk(it, `${path}[${i}]`));
      return;
    }

    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      walk(v, path ? `${path}.${k}` : k);
    }
  };

  walk(unwrapToLevel(data, Math.max(1, rootLevel)), "$");
  return warnings;
};
