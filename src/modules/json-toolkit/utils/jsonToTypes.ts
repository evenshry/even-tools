// JSON → TypeScript 类型定义生成器
// 核心策略（对齐主流 JSON→TS 工具的现代 TS 最佳实践）：
// - 对象生成 interface，嵌套对象按路径 PascalCase 命名
// - 数组内多对象合并形状：字段取并集，缺失字段标记可选（?）
// - 枚举样字符串自动推断为字面量联合类型
// - null 默认参与联合（T | null），可切换为忽略
// - 相同形状的 interface 自动去重复用；非法键名自动加引号

export interface JsonToTypesOptions {
  rootName: string; // 根类型名
  exportTypes: boolean; // 是否带 export 关键字
  readonlyProps: boolean; // 属性是否加 readonly
  optionalMode: "auto" | "all" | "none"; // 可选性：按数组合并自动推断 / 全部可选 / 全部必填
  literalUnions: boolean; // 枚举样字符串是否推断为字面量联合
  nullHandling: "union" | "strip"; // null：参与联合 / 直接忽略
}

export const defaultJsonToTypesOptions: JsonToTypesOptions = {
  rootName: "RootObject",
  exportTypes: true,
  readonlyProps: false,
  optionalMode: "auto",
  literalUnions: true,
  nullHandling: "union",
};

export interface JsonToTypesResult {
  code: string;
  typeCount: number; // 生成的类型声明数量（interface + type alias）
}

interface PropDef {
  key: string; // 原始键名
  quotedKey: string; // 合法标识符或带引号形式
  type: string; // 类型表达式
  optional: boolean;
}

interface InterfaceDef {
  name: string;
  props: PropDef[];
}

// 字面量联合的最大 distinct 值数量，超过则退化为 string
const MAX_LITERAL_UNION = 5;

const isValidIdentifier = (key: string): boolean => /^[A-Za-z_$][\w$]*$/.test(key);

const formatPropKey = (key: string): string => (isValidIdentifier(key) ? key : JSON.stringify(key));

const pascalCase = (key: string): string => {
  const cleaned = key.replace(/[^\w$]+/g, " ").trim();
  if (!cleaned) return "";
  const joined = cleaned
    .split(/\s+/)
    .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
    .join("");
  return /^\d/.test(joined) ? `Type${joined}` : joined;
};

const sanitizeRootName = (name: string): string => pascalCase(name) || "RootObject";

interface InferContext {
  registry: TypeRegistry;
  options: JsonToTypesOptions;
}

class TypeRegistry {
  readonly defs: InterfaceDef[] = [];
  private readonly byName = new Set<string>();
  private readonly byShape = new Map<string, InterfaceDef>();

  acquire(name: string, props: PropDef[]): InterfaceDef {
    // 形状一致则复用已有 interface，避免输出重复定义
    const shape = props.map((p) => `${p.key}\u0000${p.optional ? "1" : "0"}\u0000${p.type}`).join("\u0001");
    const existing = this.byShape.get(shape);
    if (existing) return existing;

    let finalName = name;
    let counter = 2;
    while (this.byName.has(finalName)) {
      finalName = `${name}${counter}`;
      counter += 1;
    }
    const def: InterfaceDef = { name: finalName, props };
    this.defs.push(def);
    this.byName.add(finalName);
    this.byShape.set(shape, def);
    return def;
  }
}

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

const buildInterface = (obj: Record<string, unknown>, hint: string, ctx: InferContext): InterfaceDef => {
  const props: PropDef[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (ctx.options.nullHandling === "strip" && value === null) continue;
    const type = inferType(value, `${hint}${pascalCase(key) || "Field"}`, ctx);
    props.push({ key, quotedKey: formatPropKey(key), type, optional: ctx.options.optionalMode === "all" });
  }
  return ctx.registry.acquire(hint, props);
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
    const childHint = `${hint}${pascalCase(key) || "Field"}`;
    const type = present.length === 0 ? "null" : unionFromValues(present, childHint, ctx);
    const optional =
      options.optionalMode === "all" ? true : options.optionalMode === "none" ? false : present.length < objects.length;
    return { key, quotedKey: formatPropKey(key), type, optional };
  });

  return ctx.registry.acquire(hint, props);
};

const unionFromValues = (values: unknown[], hint: string, ctx: InferContext): string => {
  // 枚举样字符串：值有重复且种类少时推断为字面量联合
  if (ctx.options.literalUnions && values.length > 1 && values.every((v) => typeof v === "string")) {
    const distinct = [...new Set(values as string[])];
    if (distinct.length > 1 && distinct.length <= MAX_LITERAL_UNION && distinct.length < values.length) {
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

const renderInterface = (def: InterfaceDef, opts: JsonToTypesOptions): string => {
  const kw = opts.exportTypes ? "export interface" : "interface";
  if (def.props.length === 0) return `${kw} ${def.name} {}`;
  const lines = def.props.map(
    (p) => `  ${opts.readonlyProps ? "readonly " : ""}${p.quotedKey}${p.optional ? "?" : ""}: ${p.type};`
  );
  return [`${kw} ${def.name} {`, ...lines, "}"].join("\n");
};

export const jsonToTypes = (data: unknown, options: Partial<JsonToTypesOptions> = {}): JsonToTypesResult => {
  const opts: JsonToTypesOptions = { ...defaultJsonToTypesOptions, ...options };
  const registry = new TypeRegistry();
  const ctx: InferContext = { registry, options: opts };
  const rootHint = sanitizeRootName(opts.rootName);

  const segments: string[] = [];
  if (data !== null && typeof data === "object" && !Array.isArray(data)) {
    const rootDef = buildInterface(data as Record<string, unknown>, rootHint, ctx);
    segments.push(renderInterface(rootDef, opts));
    for (const def of registry.defs) {
      if (def !== rootDef) segments.push(renderInterface(def, opts));
    }
  } else {
    const expr = inferType(data, rootHint, ctx);
    segments.push(`${opts.exportTypes ? "export type" : "type"} ${rootHint} = ${expr};`);
    for (const def of registry.defs) {
      segments.push(renderInterface(def, opts));
    }
  }

  return { code: segments.join("\n\n"), typeCount: segments.length };
};
