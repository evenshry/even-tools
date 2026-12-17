// JSON → 类型生成器的共享工具（TS / Zod / JSON Schema 共用）

// 字面量联合的最大 distinct 值数量，超过则退化为基础类型
export const MAX_LITERAL_UNION = 5;

export const isValidIdentifier = (key: string): boolean => /^[A-Za-z_$][\w$]*$/.test(key);

// 对象键：合法标识符直接使用，否则 JSON.stringify 加引号（TS 属性名与 JS 对象键通用）
export const formatObjectKey = (key: string): string => (isValidIdentifier(key) ? key : JSON.stringify(key));

// PascalCase 类型名：非法字符转空格后按词首字母大写，数字开头加 Type 前缀，全非法时回退 RootObject
export const pascalTypeName = (key: string): string => {
  const cleaned = key.replace(/[^\w$]+/g, " ").trim();
  if (!cleaned) return "";
  const joined = cleaned
    .split(/\s+/)
    .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
    .join("");
  return /^\d/.test(joined) ? `Type${joined}` : joined;
};

// 枚举样字符串检测：值有重复、种类少且全为字符串时返回 distinct 列表，否则返回 null
export const enumLikeStrings = (values: unknown[]): string[] | null => {
  if (values.length <= 1 || !values.every((v) => typeof v === "string")) return null;
  const distinct = [...new Set(values as string[])];
  if (distinct.length > 1 && distinct.length <= MAX_LITERAL_UNION && distinct.length < values.length) {
    return distinct;
  }
  return null;
};

// 属性排序："original" 保持首次出现序 / "alpha" 字母序 / "requiredFirst" 必填优先（可选沉底）
export type PropOrder = "original" | "alpha" | "requiredFirst";

interface SortableProp {
  key: string;
  optional: boolean;
}

export const sortProps = <T extends SortableProp>(props: T[], order: PropOrder): T[] => {
  if (order === "original") return props;
  const sorted = [...props];
  if (order === "alpha") {
    sorted.sort((a, b) => a.key.localeCompare(b.key));
  } else {
    // requiredFirst：必填在前，组内保持原序（稳定分区）
    const required = sorted.filter((p) => !p.optional);
    const optional = sorted.filter((p) => p.optional);
    sorted.length = 0;
    sorted.push(...required, ...optional);
  }
  return sorted;
};
