// 留言板接口封装：阿里云 ESA 边缘函数 even-tools（EdgeKV 命名空间 kv_etools）
export const FEEDBACK_ENDPOINT = "https://api.sloveg.store/even-tools";

const REQUEST_TIMEOUT_MS = 10000;

export interface MessageItem {
  id: string;
  content: string;
  contact?: string;
  createdAt: string;
  sourceIp?: string;
}

interface SuggestionsResponse {
  ok?: boolean;
  total?: number;
  data?: MessageItem[];
  error?: string;
}

interface AddSuggestResponse {
  ok?: boolean;
  data?: MessageItem;
  error?: string;
}

export interface SubmitMessageInput {
  content: string;
  contact?: string;
  website?: string;
}

export class FeedbackApiError extends Error {
  status: number;
  remaining?: number;

  constructor(message: string, status: number, remaining?: number) {
    super(message);
    this.name = "FeedbackApiError";
    this.status = status;
    this.remaining = remaining;
  }
}

interface CallResult<T> {
  body: T;
  /** 响应头 X-RateLimit-Remaining，属于当前调用所命中的限流桶：读接口是读窗口剩余，写接口是每日提交额度，两者不可混用 */
  remaining?: number;
}

async function callApi<T>(payload: Record<string, unknown>): Promise<CallResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(FEEDBACK_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const remainingHeader = response.headers.get("X-RateLimit-Remaining");
    const remaining =
      remainingHeader !== null && /^\d+$/.test(remainingHeader)
        ? Number(remainingHeader)
        : undefined;

    let body: (T & { ok?: boolean; error?: string }) | null = null;
    try {
      body = (await response.json()) as T & { ok?: boolean; error?: string };
    } catch {
      // 非 JSON 响应按 HTTP 状态处理
    }

    if (!response.ok || body?.ok === false) {
      const fallback =
        response.status === 429
          ? "请求过于频繁，请稍后再试"
          : `请求失败（${response.status}）`;
      throw new FeedbackApiError(body?.error || fallback, response.status, remaining);
    }

    if (!body) {
      throw new FeedbackApiError("服务端响应无效", response.status, remaining);
    }

    return { body, remaining };
  } catch (error) {
    if (error instanceof FeedbackApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new FeedbackApiError("请求超时，请稍后重试", 0);
    }
    throw new FeedbackApiError("网络异常，请检查连接后重试", 0);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMessages(limit = 100): Promise<{
  items: MessageItem[];
  total: number;
}> {
  const { body } = await callApi<SuggestionsResponse>({
    action: "suggestions",
    limit,
  });
  const items = Array.isArray(body.data) ? body.data : [];
  return {
    items,
    total: typeof body.total === "number" ? body.total : items.length,
  };
}

export async function submitMessage(input: SubmitMessageInput): Promise<{
  item: MessageItem;
  remaining?: number;
}> {
  const { body, remaining } = await callApi<AddSuggestResponse>({
    action: "addSuggest",
    content: input.content,
    contact: input.contact || "",
    website: input.website || "",
  });

  if (!body.data || typeof body.data.id !== "string") {
    throw new FeedbackApiError("服务端未返回留言数据", 500, remaining);
  }

  return { item: body.data, remaining };
}
