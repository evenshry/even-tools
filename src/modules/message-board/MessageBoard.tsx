import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Empty, Form, Input, Spin, Tag } from "antd";
import {
  ClockCircleOutlined,
  MessageOutlined,
  ReloadOutlined,
  SendOutlined,
  UserOutlined,
} from "@ant-design/icons";
import ModuleHeader from "@/components/ModuleHeader";
import { fetchMessages, submitMessage, type MessageItem } from "./api";
import "./MessageBoard.scss";

const MAX_CONTENT_LENGTH = 2000;
const MAX_CONTACT_LENGTH = 200;
const LIST_LIMIT = 100;

interface FormValues {
  content: string;
  contact?: string;
  website?: string;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const MessageBoard: React.FC = () => {
  const [form] = Form.useForm<FormValues>();
  const [items, setItems] = useState<MessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // 仅来自 addSuggest（写接口）的每日提交剩余额度，勿用 suggestions 的读限流额度覆盖
  const [remaining, setRemaining] = useState<number | undefined>(undefined);
  const [freshId, setFreshId] = useState("");

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      const result = await fetchMessages(LIST_LIMIT);
      setItems(result.items);
      setTotal(result.total);
    } catch (error) {
      setListError(error instanceof Error ? error.message : "加载留言失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const handleSubmit = async (values: FormValues) => {
    setSubmitting(true);
    setSubmitError("");
    try {
      const { item, remaining: nextRemaining } = await submitMessage({
        content: values.content.trim(),
        contact: values.contact?.trim() || "",
        website: values.website || "",
      });
      // 立即局部插入，绕过 EdgeKV 最终一致性延迟
      setItems((prev) => (prev.some((m) => m.id === item.id) ? prev : [item, ...prev]));
      setTotal((prev) => prev + 1);
      setRemaining(nextRemaining);
      setFreshId(item.id);
      form.resetFields();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "提交留言失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="message-board">
      <ModuleHeader title="留言板" />

      <main className="message-board__main">
        <div className="message-board__intro">
          <span className="message-board__badge">
            <MessageOutlined aria-hidden />
            留言板
          </span>
          <h1 className="message-board__title">给 etools 留句话</h1>
          <p className="message-board__desc">
            功能建议、使用反馈、或者单纯打个招呼都欢迎。留言公开展示，请勿填写密码等敏感信息。
          </p>
        </div>

        <div className="message-board__grid">
          <section className="message-board__panel" aria-label="发表留言">
            <div className="message-board__panel-head">
              <h2>写一条留言</h2>
              <span className="message-board__panel-hint">最长 {MAX_CONTENT_LENGTH} 字</span>
            </div>

            {submitError && (
              <Alert
                className="message-board__alert"
                type="error"
                showIcon
                message={submitError}
                closable
                onClose={() => setSubmitError("")}
              />
            )}

            <Form<FormValues>
              form={form}
              layout="vertical"
              onFinish={(values) => void handleSubmit(values)}
              initialValues={{ content: "", contact: "", website: "" }}
            >
              <Form.Item
                name="content"
                label="留言内容"
                rules={[
                  { required: true, whitespace: true, message: "请输入留言内容" },
                  {
                    max: MAX_CONTENT_LENGTH,
                    message: `留言内容不能超过 ${MAX_CONTENT_LENGTH} 字`,
                  },
                ]}
              >
                <Input.TextArea
                  rows={6}
                  maxLength={MAX_CONTENT_LENGTH}
                  showCount
                  placeholder="说说你的想法……"
                />
              </Form.Item>

              <Form.Item
                name="contact"
                label="联系方式（选填）"
                rules={[{ max: MAX_CONTACT_LENGTH, message: `不能超过 ${MAX_CONTACT_LENGTH} 字` }]}
              >
                <Input
                  maxLength={MAX_CONTACT_LENGTH}
                  placeholder="昵称 / 邮箱，方便回访（公开展示）"
                  allowClear
                />
              </Form.Item>

              {/* Honeypot：正常用户不可见也不填写，自动化脚本填写会被服务端拒绝 */}
              <Form.Item name="website" className="message-board__honeypot">
                <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              </Form.Item>

              <Button
                type="primary"
                htmlType="submit"
                icon={<SendOutlined aria-hidden />}
                loading={submitting}
                block
              >
                发送留言
              </Button>
            </Form>

            <p className="message-board__tip">
              同一网络每天最多提交 100 条；内容不支持 HTML 标签。
              {typeof remaining === "number" && ` 今日剩余提交额度：${remaining} 条。`}
            </p>
          </section>

          <section className="message-board__panel" aria-label="留言列表">
            <div className="message-board__panel-head">
              <h2>
                大家说
                {!loading && !listError && (
                  <span className="message-board__count">共 {total} 条</span>
                )}
              </h2>
              <Button
                type="text"
                size="small"
                icon={<ReloadOutlined aria-hidden />}
                loading={loading}
                onClick={() => void loadMessages()}
              >
                刷新
              </Button>
            </div>

            {listError ? (
              <Alert
                type="error"
                showIcon
                message={listError}
                action={
                  <Button size="small" type="link" onClick={() => void loadMessages()}>
                    重试
                  </Button>
                }
              />
            ) : loading ? (
              <div className="message-board__loading">
                <Spin />
                <span>加载留言中…</span>
              </div>
            ) : items.length === 0 ? (
              <Empty description="还没有留言，来抢第一条吧" />
            ) : (
              <ul className="message-board__list">
                {items.map((item, index) => (
                  <li
                    key={item.id}
                    className={`message-board__item${item.id === freshId ? " message-board__item--fresh" : ""}`}
                  >
                    <div className="message-board__item-meta">
                      <span className="message-board__item-index">#{items.length - index}</span>
                      {item.contact && (
                        <span className="message-board__item-contact">
                          <UserOutlined aria-hidden />
                          {item.contact}
                        </span>
                      )}
                      <span className="message-board__item-time">
                        <ClockCircleOutlined aria-hidden />
                        {formatTime(item.createdAt)}
                      </span>
                      {item.id === freshId && <Tag color="red">刚刚</Tag>}
                    </div>
                    <p className="message-board__item-content">{item.content}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

export default MessageBoard;
