// JSON → Zod Schema 生成器
// 生成 z.object 形式的运行时校验 Schema + z.infer 类型别名（前端校验最优解）：
// - 数组内多对象合并形状，缺失字段 .optional()
// - 枚举样字符串生成 z.enum([...])，混合类型生成 z.union([...])
// - null 参与联合时输出 .nullable()，忽略时直接去除字段
// 仅生成文本，运行时不依赖 zod 包

import { enumLikeStrings, formatObjectKey, pascalTypeName, sortProps, type PropOrder } from "./typeGenShared";
import { sanitizeTypeName } from "./jsonToTypes";

export interface JsonToZodOptions {
  rootName: string;
  rootLevel: number;
  optionalMode: "auto" | "all" | "none";
  literalUnions: boolean;
  nullHandling: "union" | "strip";
  propOrder: PropOrder;
}

export const defaultJsonToZodOptions: JsonToZodOptions = {
  rootName: "RootObject",
  rootLevel: 1,
  optionalMode: "auto",
  literalUnions: true,
  nullHandling: "union",
  propOrder: "original",
};

export interface JsonToZodResult {
  code: string;
  schemaCount: number;
}

interface ZodProp {
  key: string;
  quotedKey: string;
  expr: string; // zod 表达式（不含 optional/nullable 后缀）
  optional: boolean;
  nullable: boolean;
}

interface SchemaDef {
  name: string; // 不含 Schema 后缀的 base 名
  props: ZodProp[];
}

class ZodRegistry {
  readonly defs: SchemaDef[] = [];
  private readonly byName = new Set<string>();
  private readonly byShape = new Map<string, SchemaDef>();
  private reserved = new Set<string>();

  reserve(...names: string[]): void {
    names.forEach((name) => this.reserved.add(name));
  }

  acquire(name: string, props: ZodProp[]): SchemaDef {
    const shape = props.map((p) => `${p.key}\u0000${p.optional ? "1" : "0"}\u0000${p.nullable ? "1" : "0"}\u0000${p.expr}`).join("\u0001");
    const existing = this.byShape.get(shape);
    if (existing) return existing;

    let finalName = name;
    let counter = 2;
    while (this.byName.has(finalName) || this.reserved.has(finalName)) {
      finalName = `${name}${counter}`;
      counter += 1;
    }
    const def: SchemaDef = { name: finalName, props };
    this.defs.push(def);
    this.byName.add(finalName);
    this.byShape.set(shape, def);
    return def;
  }

  claimRoot(name: string, props: ZodProp[]): SchemaDef {
    const def: SchemaDef = { name, props };
    this.defs.push(def);
    this.byName.add(name);
    return def;
  }
}

interface InferContext {
  registry: ZodRegistry;
  options: JsonToZodOptions;
}

const rootSchemaName = (base: string): string => `${base}Schema`;
const refName = (base: string): string => `${base}Schema`;

const inferZodExpr = (value: unknown, hint: string, ctx: InferContext): string => {
  if (value === null) return "z.null()";
  switch (typeof value) {
    case "string":
      return "z.string()";
    case "number":
      return "z.number()";
    case "boolean":
      return "z.boolean()";
    case "object": {
      if (Array.isArray(value)) return inferArrayExpr(value, hint, ctx);
      const obj = value as Record<string, unknown>;
      if (Object.keys(obj).length === 0) return "z.record(z.unknown())";
      return `${refName(buildSchema(obj, hint, ctx).name)}`;
    }
    default:
      return "z.unknown()";
  }
};

const buildProps = (obj: Record<string, unknown>, base: string, ctx: InferContext): ZodProp[] => {
  const { options } = ctx;
  const props: ZodProp[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (options.nullHandling === "strip" && value === null) continue;
    const isNull = value === null;
    props.push({
      key,
      quotedKey: formatObjectKey(key),
      expr: isNull ? "z.null()" : inferZodExpr(value, `${base}${pascalTypeName(key) || "Field"}`, ctx),
      optional: options.optionalMode === "all",
      nullable: false, // 单对象中 null 直接用 z.null()，.nullable() 仅用于合并形状的 null 联合
    });
  }
  return sortProps(props, options.propOrder);
};

const buildSchema = (obj: Record<string, unknown>, hint: string, ctx: InferContext, childBase?: string): SchemaDef => {
  return ctx.registry.acquire(hint, buildProps(obj, childBase ?? hint, ctx));
};

const inferArrayExpr = (items: unknown[], hint: string, ctx: InferContext): string => {
  if (items.length === 0) return "z.array(z.unknown())";

  const objects: Record<string, unknown>[] = [];
  const otherExprs: string[] = [];
  for (const item of items) {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      objects.push(item as Record<string, unknown>);
    } else {
      const expr = inferZodExpr(item, `${hint}Item`, ctx);
      if (!otherExprs.includes(expr)) otherExprs.push(expr);
    }
  }

  const parts: string[] = [];
  if (objects.length > 0) {
    parts.push(refName(mergeObjects(objects, `${hint}Item`, ctx).name));
  }
  for (const expr of otherExprs) parts.push(expr);

  if (parts.length === 1) return `z.array(${parts[0]})`;
  return `z.array(z.union([${parts.join(", ")}]))`;
};

// 合并数组内多个对象的形状：字段取并集，缺失字段 .optional()，null 值 .nullable()
const mergeObjects = (objects: Record<string, unknown>[], hint: string, ctx: InferContext): SchemaDef => {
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

  const props: ZodProp[] = keys.map((key) => {
    const raw = valuesByKey.get(key)!;
    const nonNull = raw.filter((v) => v !== null);
    const present = options.nullHandling === "strip" ? nonNull : raw;
    const childHint = `${hint}${pascalTypeName(key) || "Field"}`;
    const expr = nonNull.length === 0 ? "z.null()" : unionFromValues(nonNull, childHint, ctx);
    const optional =
      options.optionalMode === "all" ? true : options.optionalMode === "none" ? false : present.length < objects.length;
    const nullable = options.nullHandling === "union" && raw.length > nonNull.length;
    return { key, quotedKey: formatObjectKey(key), expr, optional, nullable };
  });

  return ctx.registry.acquire(hint, sortProps(props, options.propOrder));
};

const unionFromValues = (values: unknown[], hint: string, ctx: InferContext): string => {
  if (ctx.options.literalUnions) {
    const distinct = enumLikeStrings(values);
    if (distinct) {
      return `z.enum([${distinct.map((s) => JSON.stringify(s)).join(", ")}])`;
    }
  }
  const exprs: string[] = [];
  for (const v of values) {
    const expr = inferZodExpr(v, hint, ctx);
    if (!exprs.includes(expr)) exprs.push(expr);
  }
  if (exprs.length === 0) return "z.null()";
  if (exprs.length === 1) return exprs[0];
  return `z.union([${exprs.join(", ")}])`;
};

const renderZodProp = (p: ZodProp): string => {
  let expr = p.expr;
  if (p.nullable) expr += ".nullable()";
  if (p.optional) expr += ".optional()";
  return `  ${p.quotedKey}: ${expr},`;
};

const renderSchema = (def: SchemaDef): string[] => {
  const constName = refName(def.name);
  const body = def.props.length === 0 ? "z.object({})" : [`z.object({`, ...def.props.map(renderZodProp), `})`].join("\n");
  return [
    `export const ${constName} = ${body};`,
    "",
    `export type ${def.name} = z.infer<typeof ${constName}>;`,
  ];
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

export const jsonToZod = (data: unknown, options: Partial<JsonToZodOptions> = {}): JsonToZodResult => {
  const opts: JsonToZodOptions = { ...defaultJsonToZodOptions, ...options };
  const registry = new ZodRegistry();
  const ctx: InferContext = { registry, options: opts };
  const rootBase = sanitizeTypeName(opts.rootName);
  const target = unwrapToLevel(data, Math.max(1, Math.floor(opts.rootLevel)));

  registry.reserve(rootBase);
  const rootName = rootSchemaName(rootBase);

  const segments: string[] = [];
  if (target !== null && typeof target === "object" && !Array.isArray(target)) {
    const rootDef = registry.claimRoot(rootBase, buildProps(target as Record<string, unknown>, rootBase, ctx));
    segments.push(...renderSchema(rootDef));
    for (const def of registry.defs) {
      if (def !== rootDef) segments.push(...renderSchema(def));
    }
  } else {
    const expr = inferZodExpr(target, rootBase, ctx);
    segments.push(`export const ${rootName} = ${expr};`, "", `export type ${rootBase} = z.infer<typeof ${rootName}>;`);
    for (const def of registry.defs) {
      segments.push(...renderSchema(def));
    }
  }

  const code = [`import { z } from "zod";`, "", segments.join("\n\n")].join("\n");
  return { code, schemaCount: registry.defs.length };
};
