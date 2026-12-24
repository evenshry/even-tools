import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FEEDBACK_ENDPOINT,
  FeedbackApiError,
  fetchMessages,
  submitMessage,
} from "../api";

function mockResponse(body: unknown, status = 200, remaining?: string) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (remaining !== undefined) headers.set("X-RateLimit-Remaining", remaining);
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers,
  });
}

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("message-board api", () => {
  it("读取留言：POST suggestions 并解析 total / data，不返回写额度", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse(
        {
          ok: true,
          total: 2,
          data: [
            { id: "2", content: "第二条", contact: "", createdAt: "2026-12-24T00:00:00.000Z", sourceIp: "203.0.113.9" },
            { id: "1", content: "第一条", contact: "Even", createdAt: "2026-12-23T00:00:00.000Z", sourceIp: "" },
          ],
        },
        200,
        "29",
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await fetchMessages(100);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(FEEDBACK_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ action: "suggestions", limit: 100 });
    expect(result.total).toBe(2);
    expect(result.items.map((i) => i.id)).toEqual(["2", "1"]);
    expect("remaining" in result).toBe(false);
    expect(result.items[0].sourceIp).toBe("203.0.113.9");
    expect(result.items[1].sourceIp).toBe("");
  });

  it("提交留言：POST addSuggest 并带回 honeypot 字段", async () => {
    const item = { id: "3", content: "你好", contact: "a@b.c", createdAt: "2026-12-24T00:00:00.000Z", sourceIp: "203.0.113.9" };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ ok: true, data: item }, 200, "2"));
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await submitMessage({ content: "你好", contact: "a@b.c", website: "" });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: "addSuggest",
      content: "你好",
      contact: "a@b.c",
      website: "",
    });
    expect(result.item).toEqual(item);
    expect(result.item.sourceIp).toBe("203.0.113.9");
    expect(result.remaining).toBe(2);
  });

  it("429 限流：抛出带状态码与剩余额度的 FeedbackApiError", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      mockResponse({ error: "请求过于频繁，请稍后再试" }, 429, "0"),
    ) as typeof fetch;

    await expect(submitMessage({ content: "测试" })).rejects.toMatchObject({
      name: "FeedbackApiError",
      status: 429,
      message: "请求过于频繁，请稍后再试",
      remaining: 0,
    });
  });

  it("ok:false 与服务端异常均按错误处理", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      mockResponse({ ok: false, error: "未授权请求" }, 401),
    ) as typeof fetch;
    await expect(fetchMessages()).rejects.toBeInstanceOf(FeedbackApiError);

    globalThis.fetch = vi.fn().mockResolvedValue(mockResponse("bad gateway", 502)) as typeof fetch;
    await expect(fetchMessages()).rejects.toMatchObject({ status: 502 });
  });

  it("超时与网络断开转为友好提示", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")) as typeof fetch;
    await expect(fetchMessages()).rejects.toMatchObject({ message: "请求超时，请稍后重试", status: 0 });

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("network down")) as typeof fetch;
    await expect(fetchMessages()).rejects.toMatchObject({ message: "网络异常，请检查连接后重试", status: 0 });
  });
});
